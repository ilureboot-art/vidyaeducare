import { activeParent } from "@/lib/quiz-clash-access-policy";
import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { adminDb } from "@/firebase/admin-init";
import { verifyRequester, RequestAuthError } from "@/lib/server-auth";
export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const { uid } = await verifyRequester(request);
    const b = await request.json();
    if (
      typeof b.studentId !== "string" ||
      !/^[A-Za-z0-9_-]{1,100}$/.test(b.studentId) ||
      typeof b.eventId !== "string" ||
      !/^QC-20\d{2}-\d{2}-\d{2}-STD(?:[4-9]|10)$/.test(b.eventId) ||
      typeof b.revision !== "string" ||
      !/^[a-f0-9]{64}$/.test(b.revision) ||
      typeof b.reason !== "string" ||
      !b.reason.trim() ||
      b.reason.length > 2000
    )
      return NextResponse.json(
        { error: "Invalid objection" },
        { status: 400, headers },
      );
    const attemptId = createHash("sha256")
      .update(JSON.stringify([b.eventId, b.studentId]))
      .digest("hex");
    const result = await adminDb.runTransaction(async (tx) => {
      const parent = (
        await tx.get(adminDb.collection("users").doc(uid))
      ).data();
      const student = (
        await tx.get(adminDb.collection("students").doc(b.studentId))
      ).data();
      const ranking = (
        await tx.get(adminDb.collection("quizClashRankingsV12").doc(b.eventId))
      ).data();
      const attempt = (
        await tx.get(adminDb.collection("quizClashAttemptsV12").doc(attemptId))
      ).data();
      const id = createHash("sha256")
        .update(JSON.stringify([b.eventId, b.studentId, b.revision]))
        .digest("hex");
      const ref = adminDb.collection("quizClashObjectionsV12").doc(id),
        prior = await tx.get(ref);
      const legacy = await tx.get(
        adminDb.collection("quizClashObjectionsV12").doc(attemptId),
      );
      if (
        !student ||
        !activeParent(parent) ||
        student.parentId !== uid ||
        student.archived === true ||
        !attempt ||
        attempt.parentId !== uid ||
        attempt.studentId !== b.studentId ||
        attempt.eventId !== b.eventId ||
        attempt.status !== "FINALIZED" ||
        !ranking ||
        ranking.revision !== b.revision ||
        ranking.status !== "PROVISIONAL" ||
        !Number.isSafeInteger(ranking.objectionClosesAtMs) ||
        Date.now() >= ranking.objectionClosesAtMs
      )
        return null;
      if (prior.exists)
        return { id, status: prior.data()?.status, revision: b.revision };
      if (legacy.exists && legacy.data()?.revision === b.revision)
        return {
          id: attemptId,
          status: legacy.data()?.status,
          revision: b.revision,
        };
      tx.create(ref, {
        eventId: b.eventId,
        studentId: b.studentId,
        parentId: uid,
        revision: ranking.revision,
        reason: b.reason.trim(),
        status: "OPEN",
        createdAtMs: Date.now(),
      });
      return { id, status: "OPEN", revision: b.revision };
    });
    return NextResponse.json(result ?? { error: "Objection unavailable" }, {
      status: result ? 200 : 409,
      headers,
    });
  } catch (e) {
    return NextResponse.json(
      {
        error:
          e instanceof RequestAuthError
            ? e.message
            : "Unable to record objection",
      },
      { status: e instanceof RequestAuthError ? e.status : 500, headers },
    );
  }
}
