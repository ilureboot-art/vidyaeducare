import { describe, it, expect } from "vitest";
import { rankQuizResults, type QuizResult } from "./quizclash-ranking-v12";
const event = {
  id: "event",
  standard: 4,
  approvedMedia: ["MARATHI", "ENGLISH"],
  equivalenceApproved: true,
};
const row = (studentId: string, score = 25, durationMs = 1000): QuizResult => ({
  studentId,
  score,
  durationMs,
  eventId: "event",
  standard: 4,
  medium: "MARATHI",
  finalized: true,
  valid: true,
});
describe("QuizClash ranking", () => {
  it("retains academic scores below the cash threshold", () =>
    expect(
      rankQuizResults([row("a", 20), row("b", 21)], event).map(
        (r) => r.studentId,
      ),
    ).toEqual(["b", "a"]));
  it("sorts score before time", () =>
    expect(
      rankQuizResults([row("a", 24, 100), row("b", 25, 200)], event)[0]
        .studentId,
    ).toBe("b"));
  it("sorts equal scores by time", () =>
    expect(
      rankQuizResults([row("a", 25, 200), row("b", 25, 100)], event)[0]
        .studentId,
    ).toBe("b"));
  it("assigns joint competition ranks", () =>
    expect(
      rankQuizResults([row("a"), row("b"), row("c", 24)], event).map(
        (r) => r.rank,
      ),
    ).toEqual([1, 1, 3]));
  it("rejects duplicate students", () =>
    expect(() => rankQuizResults([row("a"), row("a")], event)).toThrow());
  it("rejects mixed standards", () =>
    expect(() =>
      rankQuizResults([{ ...row("a"), standard: 5 }], event),
    ).toThrow());
  it("rejects mixed events", () =>
    expect(() =>
      rankQuizResults([{ ...row("a"), eventId: "other" }], event),
    ).toThrow());
  it("requires equivalence approval", () =>
    expect(() =>
      rankQuizResults([], { ...event, equivalenceApproved: false }),
    ).toThrow());
  it("rejects unapproved medium", () =>
    expect(() =>
      rankQuizResults([{ ...row("a"), medium: "SEMI_ENGLISH" }], event),
    ).toThrow());
  it("excludes invalid and unfinished results", () =>
    expect(
      rankQuizResults(
        [
          { ...row("a"), valid: false },
          { ...row("b"), finalized: false },
        ],
        event,
      ),
    ).toEqual([]));
  it("rejects invalid scores", () =>
    expect(() => rankQuizResults([row("a", 26)], event)).toThrow());
  it("rejects invalid duration", () =>
    expect(() => rankQuizResults([row("a", 25, 900001)], event)).toThrow());
  it("keeps cash settlement disabled", () =>
    expect(rankQuizResults([row("a")], event)[0].cashSettlementEnabled).toBe(
      false,
    ));
});

it('accepts twenty minutes only for V12.2',()=>{
  const items=[row('a',25,1200000)];
  expect(()=>rankQuizResults(items,event)).toThrow();
  expect(rankQuizResults(items,{...event,version:'V12.2'})).toHaveLength(1);
  expect(()=>rankQuizResults([row('a',25,1200001)],{...event,version:'V12.2'})).toThrow();
});
