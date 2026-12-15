import { policy } from "./quizclash-prize-policy-v12";
export type QuizQuestion = {
  id: string;
  optionCount: number;
  correctIndex: number;
};
export type QuizState = {
  startedAt: number;
  deadline: number;
  revision: number;
  answers: Record<string, number>;
  status: "ACTIVE" | "FINALIZED";
};
export function validateQuizQuestions(q: readonly QuizQuestion[]) {
  if (
    q.length !== 25 ||
    new Set(q.map((x) => x.id)).size !== 25 ||
    q.some(
      (x) =>
        !x.id.trim() ||
        !Number.isInteger(x.optionCount) ||
        x.optionCount < 2 ||
        x.optionCount > 6 ||
        !Number.isInteger(x.correctIndex) ||
        x.correctIndex < 0 ||
        x.correctIndex >= x.optionCount,
    )
  )
    throw Error("Invalid question set");
}
export function startQuiz(
  q: readonly QuizQuestion[],
  now: number,
  start: number,
  end: number,
  durationMs = end - start === 900000 ? 900000 : 1200000,
): QuizState {
  validateQuizQuestions(q);
  if (
    ![now, start, end].every(Number.isSafeInteger) ||
    !Number.isSafeInteger(durationMs) || durationMs <= 0 ||
    now + durationMs > end ||
    now < start ||
    now >= end
  )
    throw Error("Event not live");
  return {
    startedAt: now,
    deadline: now + durationMs,
    revision: 0,
    answers: {},
    status: "ACTIVE",
  };
}
export function saveQuizAnswer(
  q: readonly QuizQuestion[],
  s: QuizState,
  now: number,
  revision: number,
  id: string,
  index: number,
): QuizState {
  validateQuizQuestions(q);
  if (
    s.status !== "ACTIVE" ||
    !Number.isSafeInteger(now) ||
    now < s.startedAt ||
    now >= s.deadline ||
    revision !== s.revision
  )
    throw Error("Attempt closed or stale");
  const question = q.find((x) => x.id === id);
  if (
    !question ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= question.optionCount
  )
    throw Error("Invalid answer");
  return {
    ...s,
    revision: s.revision + 1,
    answers: { ...s.answers, [id]: index },
  };
}
export function finalizeQuiz(
  q: readonly QuizQuestion[],
  s: QuizState,
  now: number,
) {
  validateQuizQuestions(q);
  if (!Number.isSafeInteger(now) || now < s.startedAt || s.status !== "ACTIVE")
    throw Error("Invalid finalization");
  let score = 0,
    incorrect = 0,
    unanswered = 0;
  for (const x of q) {
    if (!Object.prototype.hasOwnProperty.call(s.answers, x.id)) unanswered++;
    else if (s.answers[x.id] === x.correctIndex) score++;
    else incorrect++;
  }
  return {
    state: { ...s, status: "FINALIZED" as const, revision: s.revision + 1 },
    result: {
      score,
      max: 25,
      incorrect,
      unanswered,
      durationMs: Math.min(now, s.deadline) - s.startedAt,
      eligible: score >= policy.minScore,
      redeemable: false,
      cashSettlementEnabled: false,
    },
  };
}
