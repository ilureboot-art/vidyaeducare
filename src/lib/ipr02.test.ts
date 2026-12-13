import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
const page = (route: string) =>
  readFileSync("src/app/" + route + "page.tsx", "utf8");

it("limits legacy history to the signed-in family and removes client settlements", () => {
  const history = page("quiz-clash/");
  expect(history).toContain('where("parentId", "==", uid)');
  expect(history).toContain('where("userId", "==", uid)');
  expect(history).toContain('where("studentId", "==", child.id)');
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
it("keeps practice scores without publishing new rankings", () => {
  expect(page("mock-test/")).toContain('doc(db, "testResults", resultId)');
  expect(page("mock-test/")).not.toContain('doc(db, "leaderboard"');
  expect(page("")).not.toMatch(/Active Prize Pool|instant cash prizes/);
});
