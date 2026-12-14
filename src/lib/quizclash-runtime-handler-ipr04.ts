import { canActivateQuizClashAssessment } from "./quizclash-runtime-ipr04";
function runtimeReady() { return canActivateQuizClashAssessment(process.env.ENABLE_QUIZCLASH_ASSESSMENT_V12, { unattendedWorkerVerified: false, boundedDelayVerified: false, authenticatedDeliveryVerified: false, retryAndRecoveryVerified: false }); }
import { finishAttempt } from "@/lib/quizclash-expiry";
import {
  activeParent,
  competitionStandard,
} from "@/lib/quiz-clash-access-policy";
import { accessRecord } from "@/lib/quiz-clash-access-policy";
import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import {
  MEDIA,
  prepareQuestionReview,
  type Medium,
} from "@/lib/quizclash-question-review-v12";
import { adminDb } from "@/firebase/admin-init";
import { verifyRequester, RequestAuthError } from "@/lib/server-auth";
import { quizClashCalendar } from "@/lib/quizclash-calendar-v12";
import {
  startQuiz,
  saveQuizAnswer,
  validateQuizQuestions,
  type QuizState,
} from "@/lib/quizclash-assessment-v12";
import { resolveContentLanguage } from "@/lib/unified-bilingual-academic-v1";

class Invalid extends Error {}
export async function stagedAssessmentHandler(request: NextRequest) {
  // No production readiness evidence is provisioned. Fail closed independently of environment flags.
  if (!runtimeReady()) return NextResponse.json({ error: "Competition unavailable" }, { status: 423, headers: { "Cache-Control": "private, no-store" } });
  return executeAssessment(request);
}

// Internal server function; only the fail-closed wrapper is routed in production.
export async function executeAssessment(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const { uid } = await verifyRequester(request);
    const b = await request.json();
    if (
      typeof b.studentId !== "string" ||
      !/^[A-Za-z0-9_-]{1,100}$/.test(b.studentId) ||
      typeof b.eventId !== "string" ||
      !/^QC-20\d{2}-\d{2}-\d{2}-STD[4-9]$|^QC-20\d{2}-\d{2}-\d{2}-STD10$/.test(
        b.eventId,
      ) ||
      !["register", "start", "save", "submit"].includes(b.action)
    )
      throw new Invalid("Invalid request");
    const id = createHash("sha256")
      .update(JSON.stringify([b.eventId, b.studentId]))
      .digest("hex");
    const result = await adminDb.runTransaction(async (tx) => {
      const parent = (
        await tx.get(adminDb.collection("users").doc(uid))
      ).data();
      const student = (
        await tx.get(adminDb.collection("students").doc(b.studentId))
      ).data();
      if (
        !student ||
        !activeParent(parent) ||
        student.parentId !== uid ||
        student.archived === true
      )
        throw new Invalid("Student unavailable");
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
        event.startsAt !== expected.startsAt ||
        event.endsAt !== expected.endsAt ||
        event.entryFeePaise !== 0 ||
        event.requiresPaidSubscription !== false ||
        event.questionCount !== 25 ||
        student.academic?.board !== "SSC" ||
        competitionStandard(student.academic?.standard) !== event.standard
      )
        throw new Invalid("Event unavailable");
      const ref = adminDb.collection("quizClashAttemptsV12").doc(id),
        prior = (await tx.get(ref)).data();
      const now = Date.now(),
        start = Date.parse(expected.startsAt),
        end = Date.parse(expected.endsAt);
      if (
        prior &&
        (prior.studentId !== b.studentId ||
          prior.parentId !== uid ||
          prior.eventId !== b.eventId)
      )
        throw new Invalid("Attempt unavailable");
      const medium = prior?.medium ?? student.academic?.language;
      if (
        !MEDIA.includes(medium as Medium) ||
        !Array.isArray(event.mediums) ||
        !event.mediums.includes(medium)
      )
        throw new Invalid("Approved medium unavailable");
      const mapping = event.languageMapping;
      if (
        !mapping ||
        !["MR", "EN"].includes(mapping.language) ||
        !/^[a-f0-9]{64}$/.test(mapping.revision)
      )
        throw new Invalid("Published bilingual mapping required");
      const language = resolveContentLanguage(medium, "QuizClash", b.eventId, {
        product: "QuizClash",
        scopeId: b.eventId,
        language: mapping.language,
        revision: mapping.revision,
        approved: true,
      });
      if (
        prior &&
        (prior.contentLanguage !== language ||
          prior.languageMappingRevision !== mapping.revision)
      )
        throw new Invalid("Attempt language revision mismatch");
      let snapshot = prior?.accessSnapshot;
      if (!prior || prior.status === "REGISTERED") {
        const config = (
          await tx.get(
            adminDb.collection("quizClashAccessConfig").doc("policy"),
          )
        ).data();
        const approval = (
          await tx.get(
            adminDb.collection("quizClashAccessApprovals").doc(b.studentId),
          )
        ).data();
        snapshot = accessRecord(
          b.studentId,
          student,
          config?.mode,
          approval,
          Date.now(),
        );
      }
      if (snapshot?.decision !== "ELIGIBLE")
        throw new Invalid("Student access restricted");
      if (b.action === "register") {
        if (prior) return { registered: true };
        if (now >= start) throw new Invalid("Registration closed");
        tx.create(ref, {
          studentId: b.studentId,
          parentId: uid,
          eventId: b.eventId,
          status: "REGISTERED",
          medium,
          contentLanguage: language,
          languageMappingRevision: mapping.revision,
          questionRevision: event.questionRevision,
          registeredAt: now,
        });
        return { registered: true };
      }
      if (!prior) throw new Invalid("Registration required");
      if (prior.status === "FINALIZED") {
        if (b.action === "submit") {
          const ranking = (
            await tx.get(
              adminDb.collection("quizClashRankingsV12").doc(b.eventId),
            )
          ).data();
          if (ranking?.stageId) {
            const correctedId = createHash("sha256")
              .update(JSON.stringify([ranking.stageId, b.studentId]))
              .digest("hex");
            const corrected = (
              await tx.get(
                adminDb
                  .collection("quizClashCorrectedResultsV12")
                  .doc(correctedId),
              )
            ).data();
            if (
              !corrected ||
              corrected.correctedRevision !==
                ranking.correctedQuestionRevision ||
              corrected.studentId !== b.studentId
            )
              throw new Invalid("Correction evidence unavailable");
            return {
              status: "FINALIZED",
              revision: ranking.revision,
              result: { ...prior.result, ...corrected.correctedResult },
            };
          }
          return { status: "FINALIZED", result: prior.result };
        }
        throw new Invalid("Attempt finalized");
      }
      const bank = (
        await tx.get(
          adminDb.collection("quizClashPrivateQuestionsV12").doc(b.eventId),
        )
      ).data();
      if (
        !bank ||
        bank.revision !== event.questionRevision ||
        prior.questionRevision !== bank.revision ||
        bank.eventId !== b.eventId ||
        bank.year !== event.academicStartYear ||
        !Array.isArray(bank.variants)
      )
        throw new Invalid("Question bank unavailable");
      const rebuilt = prepareQuestionReview(
        bank.year,
        b.eventId,
        bank.sourceRevision,
        bank.variants,
      );
      if (rebuilt.revision !== bank.revision)
        throw new Invalid("Question revision mismatch");
      const variant = rebuilt.variants.find((v) => v.medium === medium);
      if (!variant) throw new Invalid("Approved medium unavailable");
      const base = rebuilt.variants.find(
        (v) => v.medium === (language === "MR" ? "Marathi" : "English"),
      );
      if (
        !base ||
        bank.languageMapping?.revision !== mapping.revision ||
        bank.languageMapping?.language !== mapping.language ||
        JSON.stringify(base.questions) !== JSON.stringify(variant.questions)
      )
        throw new Invalid("Bilingual bank mismatch");
      const questions = variant.questions;
      const q = questions.map((x) => ({
        id: x.id,
        optionCount: x.options.length,
        correctIndex: x.correctIndex,
      }));
      validateQuizQuestions(q);
      if (b.action === "start") {
        if (now < start || now >= end) throw new Invalid("Event not live");
        const state =
          prior.status === "REGISTERED"
            ? startQuiz(q, now, start, end)
            : (prior.state as QuizState);
        if (prior.status === "REGISTERED")
          tx.update(ref, {
            status: "ACTIVE",
            accessSnapshot: snapshot,
            state,
            questionRevision: bank.revision,
          });
        else if (
          prior.status !== "ACTIVE" ||
          prior.questionRevision !== bank.revision
        )
          throw new Invalid("Attempt unavailable");
        return {
          status: "ACTIVE",
          state,
          medium,
          contentLanguage: language,
          questions: questions.map((x) => ({
            id: x.id,
            prompt: x.prompt,
            options: x.options,
          })),
        };
      }
      if (prior.status !== "ACTIVE" || prior.questionRevision !== bank.revision)
        throw new Invalid("Attempt unavailable");
      const state = prior.state as QuizState;
      if (b.action === "save") {
        if (
          b.revision !== state.revision ||
          now >= state.deadline ||
          !q.some(
            (question) =>
              question.id === b.questionId &&
              Number.isInteger(b.optionIndex) &&
              b.optionIndex >= 0 &&
              b.optionIndex < question.optionCount,
          )
        )
          throw new Invalid("Answer invalid, stale or closed");
        const next = saveQuizAnswer(
          q,
          state,
          now,
          b.revision,
          b.questionId,
          b.optionIndex,
        );
        tx.update(ref, { state: next });
        return { status: "ACTIVE", state: next };
      }
      return finishAttempt(
        adminDb,
        tx,
        ref,
        prior,
        event.standard,
        q,
        now,
        "submit",
      );
    });
    return NextResponse.json(result, { headers });
  } catch (e) {
    return NextResponse.json(
      {
        error:
          e instanceof RequestAuthError || e instanceof Invalid
            ? e.message
            : "Unable to process assessment",
      },
      {
        status:
          e instanceof RequestAuthError
            ? e.status
            : e instanceof Invalid
              ? 409
              : 500,
        headers,
      },
    );
  }
}
