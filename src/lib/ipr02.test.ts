import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
const page = (route: string) =>
  readFileSync("src/app/" + route + "page.tsx", "utf8");

it("limits legacy history to the signed-in family and removes client settlements", () => {
  const history = page("quiz-clash/");
  expect(history).toContain('where("parentId", "==", uid)');
  expect(history).toContain("/api/student/quizclash-v12/history");
  expect(history).not.toContain('collection(db, "quizClashResults")');
  for (const route of [
    "quiz-clash/",
    "quiz-clash/results/",
    "quiz-clash/play/",
    "admin/quiz-clash/",
    "admin/leaderboard/",
  ]) {
    expect(page(route)).not.toMatch(
      /runTransaction|setDoc|addDoc|updateDoc|deleteDoc|writeBatch|wallets/,
    );
  }
});
it("uses authenticated server results without client settlement", () => {
  const mock = page("mock-test/");
  expect(mock).toContain("/api/student/mock-attempt");
  expect(mock).toContain("user.getIdToken()");
  expect(mock).toContain("session.result?.score");
  expect(mock).not.toMatch(/setDoc|addDoc|updateDoc|deleteDoc|writeBatch|runTransaction|correctAnswer|scoreMock|leaderboard|wallets/);
  expect(page("")).not.toMatch(/Active Prize Pool|instant cash prizes/);
});
