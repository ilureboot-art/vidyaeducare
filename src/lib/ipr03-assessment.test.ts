import { it, expect } from "vitest";
import {
  startQuiz,
  saveQuizAnswer,
  finalizeQuiz,
} from "./quizclash-assessment-v12";
const questions = Array.from({ length: 25 }, (_, i) => ({
  id: String(i),
  correctIndex: i % 4,
  optionCount: 4,
}));
it.each([20, 21, 25])(
  "scores %i saved answers against the server key with settlement off",
  (n) => {
    let state = startQuiz(questions, 0, 0, 900000);
    for (let i = 0; i < n; i++)
      state = saveQuizAnswer(questions, state, i + 1, i, String(i), i % 4);
    expect(() => saveQuizAnswer(questions, state, 900000, n, "0", 2)).toThrow();
    expect(() => saveQuizAnswer(questions, state, 100, 0, "0", 2)).toThrow();
    const final = finalizeQuiz(questions, state, 900001);
    expect(final.result).toMatchObject({
      score: n,
      eligible: n >= 21,
      unanswered: 25 - n,
      redeemable: false,
      cashSettlementEnabled: false,
      durationMs: 900000,
    });
    expect(() => finalizeQuiz(questions, final.state, 900002)).toThrow();
  },
);
