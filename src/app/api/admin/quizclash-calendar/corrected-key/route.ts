import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/firebase/admin-init";
import { verifyRequester, RequestAuthError } from "@/lib/server-auth";
import { prepareCorrectedKey } from "@/lib/quizclash-corrected-key-v12";
import { prepareBilingualQuizReview } from "@/lib/quizclash-bilingual-adapter-v1";
export const runtime = "nodejs";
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
      !["request", "approve"].includes(b.action) ||
      typeof b.reason !== "string" ||
      !b.reason.trim() ||
      b.reason.length > 2000
    )
      return NextResponse.json(
        { error: "Invalid correction request" },
        { status: 400, headers },
      );
    const result = await adminDb.runTransaction(async (tx) => {
      const event = (
        await tx.get(adminDb.collection("quizClashEventsV12").doc(b.eventId))
      ).data();
      const ranking = (
        await tx.get(adminDb.collection("quizClashRankingsV12").doc(b.eventId))
      ).data();
      const bank = (
        await tx.get(
          adminDb.collection("quizClashPrivateQuestionsV12").doc(b.eventId),
        )
      ).data();
      if (
        !event ||
        event.status !== "PUBLISHED" ||
        !ranking ||
        ranking.status !== "PROVISIONAL" ||
        !bank ||
        bank.eventId !== b.eventId ||
        bank.revision !== event.questionRevision
      )
        return null;
      const mapping = bank.languageMapping;
      if (
        !mapping ||
        !["MR", "EN"].includes(mapping.language) ||
        !/^[a-f0-9]{64}$/.test(mapping.revision) ||
        event.languageMapping?.revision !== mapping.revision ||
        event.languageMapping?.language !== mapping.language
      )
        return null;
      const original = bank as Parameters<typeof prepareCorrectedKey>[0];
      const ref = adminDb
          .collection("quizClashCorrectedKeysV12")
          .doc(b.eventId),
        prior = (await tx.get(ref)).data();
      if (b.action === "request") {
        if (prior || !Array.isArray(b.banks) || b.variants !== undefined)
          return null;
        const bilingual = prepareBilingualQuizReview(
          bank.year,
          b.eventId,
          bank.sourceRevision,
          b.banks,
          {
            product: "QuizClash",
            scopeId: b.eventId,
            language: mapping.language,
            revision: mapping.revision,
            approved: true,
          },
        );
        const key = prepareCorrectedKey(original, bilingual.review.variants);
        tx.create(ref, {
          ...key,
          languageMappingRevision: mapping.revision,
          rankingRevision: ranking.revision,
          status: "PENDING",
          requestedBy: actor.uid,
          requestReason: b.reason.trim(),
          requestedAtMs: Date.now(),
        });
        return { status: "PENDING", revision: key.correctedRevision };
      }
      if (
        !prior ||
        prior.status !== "PENDING" ||
        prior.requestedBy === actor.uid ||
        prior.rankingRevision !== ranking.revision ||
        prior.originalRevision !== bank.revision ||
        prior.languageMappingRevision !== mapping.revision ||
        b.revision !== prior.correctedRevision ||
        b.academicAccuracyVerified !== true ||
        b.crossMediumEquivalenceVerified !== true
      )
        return null;
      const key = prepareCorrectedKey(original, prior.variants);
      if (key.correctedRevision !== prior.correctedRevision) return null;
      tx.update(ref, {
        status: "APPROVED",
        approvedBy: actor.uid,
        approvalReason: b.reason.trim(),
        approvedAtMs: Date.now(),
        academicAccuracyVerified: true,
        crossMediumEquivalenceVerified: true,
      });
      return { status: "APPROVED", revision: key.correctedRevision };
    });
    return NextResponse.json(
      result ?? { error: "Correction approval unavailable" },
      { status: result ? 200 : 409, headers },
    );
  } catch (e) {
    return NextResponse.json(
      {
        error:
          e instanceof RequestAuthError
            ? e.message
            : "Unable to process corrected key",
      },
      { status: e instanceof RequestAuthError ? e.status : 500, headers },
    );
  }
}
