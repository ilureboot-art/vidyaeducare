import { createHash } from "node:crypto";
import {
  FieldPath,
  type Firestore,
  type Transaction,
  type DocumentReference,
  type DocumentData,
} from "firebase-admin/firestore";
import { finalizeQuiz, type QuizQuestion } from "./quizclash-assessment-v12";
import { prepareQuestionReview } from "./quizclash-question-review-v12";
import { quizClashCalendar } from "./quizclash-calendar-v12";

// SDK terminal error classification; callback retries are counted separately.
export function classifyExpiryFailure(error: unknown): { reason: string; retryable: boolean } {
  const code = String((error as { code?: unknown } | null)?.code ?? "").toLowerCase().replace(/_/g, "-");
  const reasons: Record<string, string> = {"10":"transaction-conflict","aborted":"transaction-conflict","14":"unavailable","unavailable":"unavailable","4":"deadline-exceeded","deadline-exceeded":"deadline-exceeded","8":"resource-exhausted","resource-exhausted":"resource-exhausted","7":"permission-denied","permission-denied":"permission-denied"};
  const reason = reasons[code] ?? "unclassified";
  return { reason, retryable: ["transaction-conflict","unavailable","deadline-exceeded","resource-exhausted"].includes(reason) };
}

export async function retryExpiry<T>(operation: () => Promise<T>, maxAttempts = 3, sleep: (ms: number) => Promise<void> = ms => new Promise(resolve => setTimeout(resolve, ms))): Promise<T> {
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 5) throw new Error("Invalid retry limit");
  for (let attempt = 1; ; attempt++) {
    try { return await operation(); }
    catch (error) {
      if (attempt >= maxAttempts || !classifyExpiryFailure(error).retryable) throw error;
      await sleep(100 * 2 ** (attempt - 1));
    }
  }
}

export function finishAttempt(
  db: Firestore,
  tx: Transaction,
  ref: DocumentReference,
  a: DocumentData,
  standard: number,
  q: QuizQuestion[],
  now: number,
  source: "submit" | "expiry",
) {
  const final = finalizeQuiz(q, a.state, now);
  tx.update(ref, { status: "FINALIZED", ...final, finalizedAtMs: now, source });
  const {
    studentId,
    eventId,
    medium,
    contentLanguage,
    languageMappingRevision,
    questionRevision,
  } = a;
  tx.create(db.collection("quizClashResultsV12").doc(ref.id), {
    studentId,
    eventId,
    standard,
    medium,
    contentLanguage,
    languageMappingRevision,
    questionRevision,
    ...final.result,
  });
  return { status: "FINALIZED", result: final.result };
}

// The single-field status scan also covers attempts created before this worker existed.
export async function sweepQuizExpiry(db: Firestore, options: { afterChunk?: () => Promise<void>; maxAttempts?: number } = {}) {
  const startedAt = Date.now();
  let transactionAttempts = 0;
  let transactionsStarted = 0;
  const audit = db.collection("quizClashExpiryRunsV12").doc();
  const control = db.collection("quizClashExpiryControlV12").doc("cursor");
  const checkpoint = await control.get();
  const cursor = checkpoint.get("last");
  let query = db
    .collection("quizClashAttemptsV12")
    .where("status", "==", "ACTIVE")
    .orderBy(FieldPath.documentId())
    .limit(100);
  if (cursor) query = query.startAfter(cursor);
  const page = await query.get();
  const failed: string[] = [];
  let finalized = 0;
  for (let i = 0; i < page.size; i += 8) {
    await Promise.all(
      page.docs.slice(i, i + 8).map(async (d) => {
        if (d.get("state.deadline") > Date.now()) return;
        try {
          const changed = await retryExpiry(() => {
            transactionsStarted++;
            return db.runTransaction(async (tx) => {
            transactionAttempts++;
            const a = (await tx.get(d.ref)).data();
            const now = Date.now();
            if (a?.status !== "ACTIVE" || a.state?.deadline > now) return false;
            if (
              a.accessSnapshot?.decision !== "ELIGIBLE" ||
              d.id !==
                createHash("sha256")
                  .update(JSON.stringify([a.eventId, a.studentId]))
                  .digest("hex")
            )
              throw Error("Invalid attempt");
            const event = (
              await tx.get(db.collection("quizClashEventsV12").doc(a.eventId))
            ).data();
            const bank = (
              await tx.get(
                db.collection("quizClashPrivateQuestionsV12").doc(a.eventId),
              )
            ).data();
            const slot =
              event &&
              quizClashCalendar(event.academicStartYear).find(
                (s) => s.id === a.eventId,
              );
            if (
              !slot ||
              !event ||
              !bank ||
              event.status !== "PUBLISHED" ||
              event.standard !== slot.standard ||
              event.endsAt !== slot.endsAt ||
              a.state.deadline !== Date.parse(slot.endsAt) ||
              a.state.startedAt < Date.parse(slot.startsAt) ||
              a.state.startedAt >= a.state.deadline ||
              bank.eventId !== a.eventId ||
              event.questionRevision !== a.questionRevision ||
              bank.revision !== a.questionRevision ||
              bank.languageMapping?.revision !== a.languageMappingRevision
            )
              throw Error("Invalid expiry evidence");
            const reviewed = prepareQuestionReview(
              bank.year,
              a.eventId,
              bank.sourceRevision,
              bank.variants,
            );
            const variant = reviewed.variants.find(
              (v) => v.medium === a.medium,
            );
            if (!variant || reviewed.revision !== bank.revision)
              throw Error("Invalid questions");
            finishAttempt(
              db,
              tx,
              d.ref,
              a,
              slot.standard,
              variant.questions.map((x) => ({
                id: x.id,
                optionCount: x.options.length,
                correctIndex: x.correctIndex,
              })),
              now,
              "expiry",
            );
            return true;
            });
          }, options.maxAttempts ?? 3);
          if (changed) finalized++;
        } catch {
          failed.push(d.id);
        }
      }),
    );
    await options.afterChunk?.();
  }
  const metrics = { transactionAttempts, transactionsStarted, retries: transactionAttempts - transactionsStarted, durationMs: Date.now() - startedAt };
  const checkpointAdvanced = await db.runTransaction(async tx => {
    const current = await tx.get(control);
    const unchanged = current.exists === checkpoint.exists && (!current.exists || current.updateTime?.isEqual(checkpoint.updateTime!) === true);
    if (unchanged && failed.length === 0) tx.set(control, { last: page.size === 100 ? page.docs[99].id : null });
    tx.create(audit, {
    completedAtMs: Date.now(),
    scanned: page.size,
    finalized,
    failureCount: failed.length,
    ...metrics,
    checkpointAdvanced: unchanged && failed.length === 0,
    });
    return unchanged && failed.length === 0;
  });
  return { scanned: page.size, finalized, failed, checkpointAdvanced, ...metrics };
}
