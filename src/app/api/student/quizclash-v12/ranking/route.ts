import { activeParent } from "@/lib/quiz-clash-access-policy";
import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { adminDb } from "@/firebase/admin-init";
import { verifyRequester, RequestAuthError } from "@/lib/server-auth";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const { uid } = await verifyRequester(request);
    const studentId = request.nextUrl.searchParams.get("studentId") ?? "",
      eventId = request.nextUrl.searchParams.get("eventId") ?? "";
    if (
      !/^[A-Za-z0-9_-]{1,100}$/.test(studentId) ||
      !/^QC-20\d{2}-\d{2}-\d{2}-STD(?:[4-9]|10)$/.test(eventId)
    )
      return NextResponse.json(
        { error: "Invalid scope" },
        { status: 400, headers },
      );
    const id = createHash("sha256")
      .update(JSON.stringify([eventId, studentId]))
      .digest("hex");
    const data = await adminDb.runTransaction(
      async (tx) => {
        const parent = (
          await tx.get(adminDb.collection("users").doc(uid))
        ).data();
        const s = (
          await tx.get(adminDb.collection("students").doc(studentId))
        ).data();
        const a = (
          await tx.get(adminDb.collection("quizClashAttemptsV12").doc(id))
        ).data();
        if (
          !s ||
          !activeParent(parent) ||
          s.parentId !== uid ||
          s.archived === true ||
          !a ||
          a.parentId !== uid ||
          a.studentId !== studentId ||
          a.eventId !== eventId ||
          a.status !== "FINALIZED"
        )
          return null;
        const r = (
          await tx.get(adminDb.collection("quizClashRankingsV12").doc(eventId))
        ).data();
        if (
          !r ||
          !["PROVISIONAL", "FINAL"].includes(r.status) ||
          !Array.isArray(r.ranked)
        )
          return null;
        if (
          typeof r.revision !== "string" ||
          !/^[a-f0-9]{64}$/.test(r.revision)
        )
          return null;
        const revisionId = createHash("sha256")
          .update(JSON.stringify([eventId, studentId, r.revision]))
          .digest("hex");
        const current = (
          await tx.get(
            adminDb.collection("quizClashObjectionsV12").doc(revisionId),
          )
        ).data();
        const legacy = (
          await tx.get(adminDb.collection("quizClashObjectionsV12").doc(id))
        ).data();
        const o =
          current ?? (legacy?.revision === r.revision ? legacy : undefined);
        const rows = r.ranked.map((x) => ({
          rank: x.rank,
          medium: x.medium,
          score: x.score,
          durationMs: x.durationMs,
          isSelf: x.studentId === studentId,
        }));
        return {
          eventId,
          revision: r.revision,
          serverNow: Date.now(),
          objectionClosesAtMs: r.objectionClosesAtMs ?? null,
          status: r.status,
          rows,
          ownScore:
            rows.find((row) => row.isSelf)?.score ?? a.result?.score ?? null,
          canObject:
            r.status === "PROVISIONAL" &&
            Date.now() < r.objectionClosesAtMs &&
            !o,
          objection: o
            ? {
                status: o.status,
                reason: o.reason,
                reviewReason: o.reviewReason ?? null,
              }
            : null,
        };
      },
      { readOnly: true },
    );
    return NextResponse.json(data ?? { error: "Ranking unavailable" }, {
      status: data ? 200 : 404,
      headers,
    });
  } catch (e) {
    return NextResponse.json(
      {
        error:
          e instanceof RequestAuthError ? e.message : "Unable to load ranking",
      },
      { status: e instanceof RequestAuthError ? e.status : 500, headers },
    );
  }
}
