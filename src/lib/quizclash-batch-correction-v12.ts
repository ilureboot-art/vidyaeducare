import { prepareCorrectedKey } from "./quizclash-corrected-key-v12";
import { recalculateCorrection } from "./quizclash-correction-evidence-v12";
import type { Variant } from "./quizclash-question-review-v12";
import type { QuizState } from "./quizclash-assessment-v12";
export function batchCorrection(
  original: {
    year: number;
    eventId: string;
    sourceRevision: string;
    revision: string;
    variants: Variant[];
  },
  corrected: Variant[],
  attempts: readonly {
    studentId: string;
    eventId: string;
    medium: string;
    questionRevision: string;
    status: string;
    state?: QuizState;
    result?: { score: number; durationMs: number };
  }[],
) {
  const key = prepareCorrectedKey(original, corrected);
  const seen = new Set<string>();
  const results = [];
  for (const a of attempts) {
    if (
      !a.studentId ||
      seen.has(a.studentId) ||
      a.eventId !== original.eventId ||
      a.questionRevision !== original.revision
    )
      throw Error("Invalid attempt identity");
    seen.add(a.studentId);
    const before = original.variants.find((v) => v.medium === a.medium),
      after = key.variants.find((v) => v.medium === a.medium);
    if (!before || !after) throw Error("Invalid medium");
    if (a.status === "REGISTERED") continue;
    if (a.status !== "FINALIZED" || !a.state || !a.result)
      throw Error("Unfinalized attempt");
    const questions = (v: Variant) =>
      v.questions.map((q) => ({
        id: q.id,
        optionCount: q.options.length,
        correctIndex: q.correctIndex,
      }));
    const previous = recalculateCorrection(
      questions(before),
      a.state,
      a.result,
    );
    if (
      previous.score !== a.result.score ||
      previous.durationMs !== a.result.durationMs
    )
      throw Error("Original result mismatch");
    const revised = recalculateCorrection(questions(after), a.state, a.result);
    results.push({
      studentId: a.studentId,
      medium: a.medium,
      originalRevision: original.revision,
      correctedRevision: key.correctedRevision,
      originalResult: previous,
      correctedResult: revised,
    });
  }
  return {
    eventId: original.eventId,
    correctedRevision: key.correctedRevision,
    registeredCount: attempts.length,
    finalizedCount: results.length,
    results,
  };
}
