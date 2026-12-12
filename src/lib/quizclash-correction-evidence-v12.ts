import {
  finalizeQuiz,
  validateQuizQuestions,
  type QuizQuestion,
  type QuizState,
} from "./quizclash-assessment-v12";
export function recalculateCorrection(
  questions: readonly QuizQuestion[],
  state: QuizState,
  original: { durationMs: number },
) {
  validateQuizQuestions(questions);
  if (
    state.status !== "FINALIZED" ||
    !Number.isSafeInteger(state.startedAt) ||
    !Number.isSafeInteger(state.deadline) ||
    state.deadline <= state.startedAt ||
    state.deadline - state.startedAt > 900000 ||
    !Number.isSafeInteger(state.revision) ||
    state.revision < 1 ||
    !Number.isSafeInteger(original.durationMs) ||
    original.durationMs < 0 ||
    original.durationMs > state.deadline - state.startedAt
  )
    throw Error("Invalid original evidence");
  if (
    !state.answers ||
    typeof state.answers !== "object" ||
    Array.isArray(state.answers)
  )
    throw Error("Invalid saved answers");
  for (const [id, index] of Object.entries(state.answers)) {
    const q = questions.find((x) => x.id === id);
    if (!q || !Number.isInteger(index) || index < 0 || index >= q.optionCount)
      throw Error("Invalid saved answer");
  }
  return finalizeQuiz(
    questions,
    { ...state, status: "ACTIVE", revision: state.revision - 1 },
    state.startedAt + original.durationMs,
  ).result;
}
