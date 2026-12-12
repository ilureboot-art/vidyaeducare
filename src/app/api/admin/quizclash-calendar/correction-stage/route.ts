import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { adminDb } from "@/firebase/admin-init";
import { verifyRequester, RequestAuthError } from "@/lib/server-auth";
import { batchCorrection } from "@/lib/quizclash-batch-correction-v12";
import { prepareCorrectedKey } from "@/lib/quizclash-corrected-key-v12";
export const runtime = "nodejs";
const hash = (x: unknown) =>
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
      typeof b.eventId !== "string" ||
      !/^QC-20\d{2}-\d{2}-\d{2}-STD(?:[4-9]|10)$/.test(b.eventId) ||
      typeof b.revision !== "string" ||
      !/^[a-f0-9]{64}$/.test(b.revision)
    )
      return NextResponse.json(
        { error: "Invalid correction scope" },
        { status: 400, headers },
      );
    const data = await adminDb.runTransaction(async (tx) => {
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
      const key = (
        await tx.get(
          adminDb.collection("quizClashCorrectedKeysV12").doc(b.eventId),
        )
      ).data();
      if (
        !event ||
        event.status !== "PUBLISHED" ||
        !ranking ||
        ranking.status !== "PROVISIONAL" ||
        !bank ||
        !key ||
        key.status !== "APPROVED" ||
        key.correctedRevision !== b.revision ||
        key.rankingRevision !== ranking.revision ||
        key.originalRevision !== bank.revision ||
        bank.revision !== event.questionRevision ||
        !key.requestedBy ||
        !key.approvedBy ||
        key.requestedBy === key.approvedBy ||
        key.academicAccuracyVerified !== true ||
        key.crossMediumEquivalenceVerified !== true ||
        !bank.languageMapping ||
        key.languageMappingRevision !== bank.languageMapping.revision ||
        event.languageMapping?.revision !== bank.languageMapping.revision
      )
        return null;
      const original = bank as Parameters<typeof prepareCorrectedKey>[0];
      const verified = prepareCorrectedKey(original, key.variants);
      if (verified.correctedRevision !== b.revision) return null;
      const id = hash([b.eventId, b.revision]),
        ref = adminDb.collection("quizClashCorrectionStagesV12").doc(id);
      const prior = (await tx.get(ref)).data();
      if (prior) return { status: prior.status, id, count: prior.count };
      const attempts = await tx.get(
        adminDb
          .collection("quizClashAttemptsV12")
          .where("eventId", "==", b.eventId)
          .limit(201),
      );
      const results = await tx.get(
        adminDb
          .collection("quizClashResultsV12")
          .where("eventId", "==", b.eventId)
          .limit(201),
      );
      if (attempts.size > 200 || results.size > 200) return null;
      const rows = attempts.docs.map((d) => {
        const a = d.data(),
          r = results.docs.find((x) => x.id === d.id)?.data();
        if (
          d.id !== hash([b.eventId, a.studentId]) ||
          a.languageMappingRevision !== bank.languageMapping.revision
        )
          throw Error("Attempt evidence mismatch");
        if (a.status === "FINALIZED") {
          if (
            !r ||
            r.studentId !== a.studentId ||
            r.medium !== a.medium ||
            r.questionRevision !== a.questionRevision ||
            r.score !== a.result?.score ||
            r.durationMs !== a.result?.durationMs
          )
            throw Error("Result evidence mismatch");
        } else if (r) throw Error("Unexpected result");
        return a as Parameters<typeof batchCorrection>[2][number];
      });
      if (results.size !== rows.filter((a) => a.status === "FINALIZED").length)
        return null;
      const batch = batchCorrection(original, key.variants, rows);
      const now = Date.now();
      for (const row of batch.results)
        tx.create(
          adminDb
            .collection("quizClashCorrectedResultsV12")
            .doc(hash([id, row.studentId])),
          {
            ...row,
            eventId: b.eventId,
            stageId: id,
            status: "STAGED",
            createdAtMs: now,
          },
        );
      tx.create(ref, {
        eventId: b.eventId,
        revision: b.revision,
        originalRankingRevision: ranking.revision,
        status: "STAGED",
        count: batch.finalizedCount,
        registeredCount: batch.registeredCount,
        createdAtMs: now,
        createdBy: actor.uid,
      });
      tx.create(adminDb.collection("quizClashCorrectionAuditV12").doc(id), {
        eventId: b.eventId,
        stageId: id,
        revision: b.revision,
        originalRankingRevision: ranking.revision,
        requestedBy: key.requestedBy,
        approvedBy: key.approvedBy,
        stagedBy: actor.uid,
        createdAtMs: now,
        count: batch.finalizedCount,
        action: "CORRECTION_STAGED",
      });
      return { status: "STAGED", id, count: batch.finalizedCount };
    });
    return NextResponse.json(
      data ?? {
        error: "Correction staging blocked or exceeds processing limit",
      },
      { status: data ? 200 : 409, headers },
    );
  } catch (e) {
    return NextResponse.json(
      {
        error:
          e instanceof RequestAuthError
            ? e.message
            : "Unable to stage correction",
      },
      { status: e instanceof RequestAuthError ? e.status : 500, headers },
    );
  }
}
