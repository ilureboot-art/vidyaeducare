import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/firebase/admin-init";
import { verifyRequester, RequestAuthError } from "@/lib/server-auth";
import { prepareQuestionReview } from "@/lib/quizclash-question-review-v12";
import { recalculateCorrection } from "@/lib/quizclash-correction-evidence-v12";
import { createHash } from "node:crypto";
export const runtime = "nodejs";
const digest = (x: unknown) =>
  createHash("sha256").update(JSON.stringify(x)).digest("hex");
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
      typeof b.id !== "string" ||
      !/^[a-f0-9]{64}$/.test(b.id) ||
      !["request", "approve"].includes(b.action) ||
      typeof b.reason !== "string" ||
      !b.reason.trim() ||
      b.reason.length > 2000
    )
      return NextResponse.json(
        { error: "Invalid correction request" },
        { status: 400, headers },
      );
    const data = await adminDb.runTransaction(async (tx) => {
      const o = (
        await tx.get(adminDb.collection("quizClashObjectionsV12").doc(b.id))
      ).data();
      if (
        !o ||
        o.status !== "CORRECTION_REQUIRED" ||
        typeof o.eventId !== "string" ||
        !/^QC-20\d{2}-\d{2}-\d{2}-STD(?:[4-9]|10)$/.test(o.eventId) ||
        digest([o.eventId, o.studentId]) !== b.id
      )
        return null;
      const ranking = (
        await tx.get(adminDb.collection("quizClashRankingsV12").doc(o.eventId))
      ).data();
      const event = (
        await tx.get(adminDb.collection("quizClashEventsV12").doc(o.eventId))
      ).data();
      const a = (
        await tx.get(adminDb.collection("quizClashAttemptsV12").doc(b.id))
      ).data();
      const r = (
        await tx.get(adminDb.collection("quizClashResultsV12").doc(b.id))
      ).data();
      const bank = (
        await tx.get(
          adminDb.collection("quizClashPrivateQuestionsV12").doc(o.eventId),
        )
      ).data();
      const ref = adminDb.collection("quizClashCorrectionReviewsV12").doc(b.id),
        prior = (await tx.get(ref)).data();
      if (
        !ranking ||
        ranking.status !== "PROVISIONAL" ||
        ranking.revision !== o.revision ||
        !event ||
        event.status !== "PUBLISHED" ||
        !a ||
        a.status !== "FINALIZED" ||
        !r ||
        !bank ||
        bank.eventId !== o.eventId ||
        bank.revision !== event.questionRevision ||
        a.questionRevision !== bank.revision ||
        r.questionRevision !== bank.revision ||
        a.studentId !== o.studentId ||
        r.studentId !== o.studentId ||
        a.eventId !== o.eventId ||
        r.eventId !== o.eventId ||
        a.medium !== r.medium ||
        a.result?.score !== r.score ||
        a.result?.durationMs !== r.durationMs
      )
        return null;
      const rebuilt = prepareQuestionReview(
        bank.year,
        o.eventId,
        bank.sourceRevision,
        bank.variants,
      );
      if (rebuilt.revision !== bank.revision) return null;
      const variant = rebuilt.variants.find((v) => v.medium === a.medium);
      if (!variant) return null;
      const proposed = recalculateCorrection(
        variant.questions.map((q) => ({
          id: q.id,
          optionCount: q.options.length,
          correctIndex: q.correctIndex,
        })),
        a.state,
        r as { durationMs: number },
      );
      const evidence = digest([
        ranking.revision,
        bank.revision,
        a.state,
        a.result,
        r,
      ]);
      if (b.action === "request") {
        if (prior) return { status: prior.status };
        tx.create(ref, {
          eventId: o.eventId,
          studentId: o.studentId,
          rankingRevision: ranking.revision,
          evidence,
          originalResult: a.result,
          proposedResult: proposed,
          requestedBy: actor.uid,
          requestReason: b.reason.trim(),
          requestedAtMs: Date.now(),
          status: "PENDING",
        });
        return { status: "PENDING", proposed };
      }
      if (
        !prior ||
        prior.status !== "PENDING" ||
        prior.requestedBy === actor.uid ||
        prior.evidence !== evidence
      )
        return null;
      tx.update(ref, {
        status: "APPROVED_PREVIEW",
        approvedBy: actor.uid,
        approvalReason: b.reason.trim(),
        approvedAtMs: Date.now(),
      });
      return { status: "APPROVED_PREVIEW", proposed };
    });
    return NextResponse.json(
      data ?? { error: "Correction evidence or approval unavailable" },
      { status: data ? 200 : 409, headers },
    );
  } catch (e) {
    return NextResponse.json(
      {
        error:
          e instanceof RequestAuthError
            ? e.message
            : "Unable to process correction",
      },
      { status: e instanceof RequestAuthError ? e.status : 500, headers },
    );
  }
}
