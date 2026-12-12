import { resultLifecycle } from "@/lib/quizclash-result-lifecycle-v12";
import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { adminDb } from "@/firebase/admin-init";
import { verifyRequester, RequestAuthError } from "@/lib/server-auth";
import { buildAcademicRanking } from "@/lib/quizclash-ranking-persistence-v12";
import { buildRevisedRanking } from "@/lib/quizclash-revised-ranking-v12";
import { quizClashCalendar } from "@/lib/quizclash-calendar-v12";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
class Conflict extends Error {}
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
      !["preview", "publish", "finalize", "revise"].includes(b.action)
    )
      return NextResponse.json(
        { error: "Invalid ranking scope" },
        { status: 400, headers },
      );
    const result = await adminDb.runTransaction(async (tx) => {
      const event = (
        await tx.get(adminDb.collection("quizClashEventsV12").doc(b.eventId))
      ).data();
      const expected =
        event && Number.isInteger(event.academicStartYear)
          ? quizClashCalendar(event.academicStartYear).find(
              (e) => e.id === b.eventId,
            )
          : null;
      if (
        !event ||
        !expected ||
        event.status !== "PUBLISHED" ||
        event.standard !== expected.standard ||
        event.endsAt !== expected.endsAt ||
        event.entryFeePaise !== 0 ||
        event.requiresPaidSubscription !== false ||
        event.approvalId !== event.questionRevision ||
        !/^[a-f0-9]{64}$/.test(event.questionRevision)
      )
        throw new Conflict("Event evidence unavailable");
      const approval = (
        await tx.get(
          adminDb
            .collection("quizClashQuestionApprovalsV12")
            .doc(event.approvalId),
        )
      ).data();
      if (
        !approval ||
        approval.status !== "APPROVED" ||
        approval.eventId !== b.eventId ||
        approval.revision !== event.questionRevision ||
        approval.equivalenceApproved !== true ||
        approval.comparableDifficulty !== true ||
        approval.comparableLearningOutcomes !== true
      )
        throw new Conflict("Equivalence evidence unavailable");
      const ref = adminDb.collection("quizClashRankingsV12").doc(b.eventId);
      const prior = (await tx.get(ref)).data();
      if (prior?.status === "FINAL") {
        if (b.action === "revise") throw new Conflict("Final ranking locked");
        return prior;
      }
      const attempts = await tx.get(
        adminDb
          .collection("quizClashAttemptsV12")
          .where("eventId", "==", b.eventId)
          .limit(501),
      );
      const results = await tx.get(
        adminDb
          .collection("quizClashResultsV12")
          .where("eventId", "==", b.eventId)
          .limit(501),
      );
      if (attempts.size > 500 || results.size > 500)
        throw new Conflict("Ranking requires scalable processing");
      const rows = attempts.docs.map((d) => {
        const a = d.data();
        if (
          typeof a.studentId !== "string" ||
          d.id !==
            createHash("sha256")
              .update(JSON.stringify([b.eventId, a.studentId]))
              .digest("hex")
        )
          throw new Conflict("Attempt identity mismatch");
        const r = results.docs.find((x) => x.id === d.id)?.data();
        if (a.status === "FINALIZED") {
          if (
            a.accessSnapshot?.decision !== "ELIGIBLE" ||
            !r ||
            r.studentId !== a.studentId ||
            r.standard !== event.standard ||
            r.medium !== a.medium ||
            r.questionRevision !== a.questionRevision ||
            r.score !== a.result?.score ||
            r.durationMs !== a.result?.durationMs ||
            a.state?.status !== "FINALIZED"
          )
            throw new Conflict("Result evidence mismatch");
        } else if (r) throw new Conflict("Unexpected result");
        return {
          studentId: a.studentId,
          status: a.status,
          medium: a.medium,
          questionRevision: a.questionRevision,
          result: a.result,
        };
      });
      if (results.size !== rows.filter((a) => a.status === "FINALIZED").length)
        throw new Conflict("Orphan result");
      const now = Date.now();
      let snapshot;
      try {
        snapshot = buildAcademicRanking(
          {
            id: b.eventId,
            standard: event.standard,
            questionRevision: event.questionRevision,
            endsAt: event.endsAt,
            equivalenceApproved: true,
          },
          rows,
          now,
        );
      } catch {
        throw new Conflict("Ranking blocked by incomplete or invalid attempts");
      }
      if (b.action === "revise") {
        if (
          !prior ||
          prior.status !== "PROVISIONAL" ||
          prior.revision !== snapshot.revision ||
          b.revision !== prior.revision ||
          typeof b.correctedRevision !== "string" ||
          !/^[a-f0-9]{64}$/.test(b.correctedRevision)
        )
          throw new Conflict("Invalid revision request");
        const id = createHash("sha256")
          .update(JSON.stringify([b.eventId, b.correctedRevision]))
          .digest("hex");
        const stageRef = adminDb
          .collection("quizClashCorrectionStagesV12")
          .doc(id);
        const stage = (await tx.get(stageRef)).data();
        const key = (
          await tx.get(
            adminDb.collection("quizClashCorrectedKeysV12").doc(b.eventId),
          )
        ).data();
        const corrected = await tx.get(
          adminDb
            .collection("quizClashCorrectedResultsV12")
            .where("stageId", "==", id)
            .limit(201),
        );
        const objections = await tx.get(
          adminDb
            .collection("quizClashObjectionsV12")
            .where("eventId", "==", b.eventId)
            .limit(501),
        );
        if (
          !stage ||
          stage.status !== "STAGED" ||
          stage.eventId !== b.eventId ||
          stage.originalRankingRevision !== prior.revision ||
          stage.revision !== b.correctedRevision ||
          stage.registeredCount !== rows.length ||
          stage.count !== corrected.size ||
          corrected.size > 200 ||
          !key ||
          key.status !== "APPROVED" ||
          key.correctedRevision !== stage.revision ||
          key.rankingRevision !== prior.revision ||
          key.requestedBy === key.approvedBy ||
          key.academicAccuracyVerified !== true ||
          key.crossMediumEquivalenceVerified !== true ||
          objections.size > 500 ||
          objections.docs.some(
            (d) =>
              d.data().revision !== prior.revision ||
              !["REJECTED", "CORRECTION_REQUIRED"].includes(d.data().status),
          )
        )
          throw new Conflict(
            "Correction evidence or objection review incomplete",
          );
        const corrections = corrected.docs.map((d) => {
          const v = d.data();
          if (
            v.eventId !== b.eventId ||
            v.stageId !== id ||
            v.status !== "STAGED" ||
            d.id !==
              createHash("sha256")
                .update(JSON.stringify([id, v.studentId]))
                .digest("hex")
          )
            throw new Conflict("Invalid correction record");
          return v as Parameters<typeof buildRevisedRanking>[2][number];
        });
        const revised = buildRevisedRanking(
          {
            id: b.eventId,
            standard: event.standard,
            questionRevision: event.questionRevision,
            endsAt: event.endsAt,
            equivalenceApproved: true,
          },
          rows,
          corrections,
          b.correctedRevision,
          now,
        );
        // Archive candidate only; activation requires revision-aware student objection and finalization readers.
        tx.create(
          adminDb
            .collection("quizClashRankingRevisionsV12")
            .doc(prior.revision),
          { ...prior, archivedAtMs: now },
        );
        tx.create(
          adminDb
            .collection("quizClashRankingRevisionsV12")
            .doc(revised.revision),
          { ...revised, status: "STAGED", stageId: id, createdBy: actor.uid },
        );
        tx.update(stageRef, {
          status: "RANKING_STAGED",
          rankingRevision: revised.revision,
        });
        return { ...revised, status: "STAGED", objectionClosesAtMs: null };
      }
      if (b.action === "finalize") {
        if (
          !prior ||
          prior.revision !== snapshot.revision ||
          b.revision !== snapshot.revision
        )
          throw new Conflict("Ranking revision mismatch");
        if (
          prior.status !== "PROVISIONAL" ||
          !Number.isSafeInteger(prior.provisionalAtMs) ||
          prior.provisionalAtMs < Date.parse(event.endsAt) ||
          prior.objectionClosesAtMs !== prior.provisionalAtMs + 86400000 ||
          !resultLifecycle(
            {
              eventEndsAtMs: Date.parse(event.endsAt),
              provisionalAtMs: prior.provisionalAtMs,
              finalAtMs: null,
              openObjections: 0,
            },
            now,
          ).canFinalize
        )
          throw new Conflict("Objection window not closed");
        const objections = await tx.get(
          adminDb
            .collection("quizClashObjectionsV12")
            .where("eventId", "==", b.eventId)
            .limit(501),
        );
        if (
          objections.size > 500 ||
          objections.docs.some(
            (d) =>
              d.data().revision !== snapshot.revision ||
              d.data().status !== "REJECTED",
          )
        )
          throw new Conflict("Unresolved objections or corrections");
        if (
          !prior.prizePreview ||
          JSON.stringify(
            prior.ranked.map((x: { studentId: string; rank: number }) => [
              x.studentId,
              x.rank,
            ]),
          ) !==
            JSON.stringify(snapshot.ranked.map((x) => [x.studentId, x.rank]))
        )
          throw new Conflict(
            "Historical or changed allocation requires review",
          );
        tx.create(
          adminDb.collection("quizClashAllocationsV12").doc(b.eventId),
          {
            eventId: b.eventId,
            revision: snapshot.revision,
            ...snapshot.prizePreview,
            createdAtMs: now,
          },
        );
        tx.update(ref, {
          status: "FINAL",
          finalAtMs: now,
          finalizedBy: actor.uid,
        });
        return { status: "FINAL", ...snapshot };
      }
      if (b.action === "preview")
        return { status: prior?.status ?? "PREVIEW", ...snapshot };
      if (prior) {
        if (prior.revision !== snapshot.revision)
          throw new Conflict("Existing ranking revision conflict");
        return { status: prior.status, ...snapshot };
      }
      if (b.revision !== snapshot.revision)
        throw new Conflict("Refresh ranking preview");
      tx.create(ref, {
        ...snapshot,
        status: "PROVISIONAL",
        provisionalAtMs: now,
        objectionClosesAtMs: now + 86400000,
        publishedBy: actor.uid,
      });
      return { status: "PROVISIONAL", ...snapshot };
    });
    return NextResponse.json(result, { headers });
  } catch (e) {
    return NextResponse.json(
      {
        error:
          e instanceof RequestAuthError || e instanceof Conflict
            ? e.message
            : "Unable to process ranking",
      },
      {
        status:
          e instanceof RequestAuthError
            ? e.status
            : e instanceof Conflict
              ? 409
              : 500,
        headers,
      },
    );
  }
}
