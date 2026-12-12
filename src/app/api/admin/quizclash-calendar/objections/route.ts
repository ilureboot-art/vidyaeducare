import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/firebase/admin-init";
import { verifyRequester, RequestAuthError } from "@/lib/server-auth";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const actor = await verifyRequester(request, true, true);
    if (!actor.permissions.includes("academic"))
      return NextResponse.json(
        { error: "Academic permission required" },
        { status: 403, headers },
      );
    const b = await request.json();
    if (
      typeof b.eventId !== "string" ||
      !/^QC-20\d{2}-\d{2}-\d{2}-STD(?:[4-9]|10)$/.test(b.eventId) ||
      !["list", "review"].includes(b.action)
    )
      return NextResponse.json(
        { error: "Invalid scope" },
        { status: 400, headers },
      );
    const result = await adminDb.runTransaction(async (tx) => {
      const ranking = (
        await tx.get(adminDb.collection("quizClashRankingsV12").doc(b.eventId))
      ).data();
      if (!ranking) return null;
      const revision = b.revision ?? ranking.revision;
      if (typeof revision !== "string" || !/^[a-f0-9]{64}$/.test(revision))
        return null;
      if (revision !== ranking.revision) {
        const archived = (
          await tx.get(
            adminDb.collection("quizClashRankingRevisionsV12").doc(revision),
          )
        ).data();
        if (
          b.action !== "list" ||
          !archived ||
          archived.eventId !== b.eventId ||
          !archived.archivedAtMs
        )
          return null;
      }
      const collection = adminDb.collection("quizClashObjectionsV12");
      if (b.action === "list") {
        const rows = await tx.get(
          collection.where("eventId", "==", b.eventId).limit(501),
        );
        if (rows.size > 500) return null;
        return {
          objections: rows.docs
            .filter((d) => d.data().revision === revision)
            .map((d) => ({ ...d.data(), id: d.id })),
          revision,
          status: revision === ranking.revision ? ranking.status : "ARCHIVED",
        };
      }
      if (
        b.revision !== ranking.revision ||
        ranking.status !== "PROVISIONAL" ||
        typeof b.id !== "string" ||
        !/^[a-f0-9]{64}$/.test(b.id) ||
        !["REJECTED", "CORRECTION_REQUIRED"].includes(b.decision) ||
        typeof b.reason !== "string" ||
        !b.reason.trim() ||
        b.reason.length > 2000
      )
        return null;
      const ref = collection.doc(b.id),
        d = (await tx.get(ref)).data();
      if (
        !d ||
        d.eventId !== b.eventId ||
        d.revision !== ranking.revision ||
        d.status !== "OPEN"
      )
        return null;
      tx.update(ref, {
        status: b.decision,
        reviewReason: b.reason.trim(),
        reviewedBy: actor.uid,
        reviewedAtMs: Date.now(),
      });
      return { status: b.decision };
    });
    return NextResponse.json(
      result ?? { error: "Objection review unavailable" },
      { status: result ? 200 : 409, headers },
    );
  } catch (e) {
    return NextResponse.json(
      {
        error:
          e instanceof RequestAuthError
            ? e.message
            : "Unable to process objections",
      },
      { status: e instanceof RequestAuthError ? e.status : 500, headers },
    );
  }
}
