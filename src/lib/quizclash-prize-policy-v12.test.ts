import { describe, it, expect } from "vitest";
import {
  sponsorshipPreview,
  previewQuizClashPrizes,
  QUIZCLASH_PRIZE_SHARES,
} from "./quizclash-prize-policy-v12";
const rows = Array.from({ length: 10 }, (_, i) => ({
  studentId: String(i),
  rank: i + 1,
  score: 25,
  durationMs: i,
}));
describe("Top five prize policy", () => {
  it("allocates exactly five prizes with approved shares", () => {
    const p = previewQuizClashPrizes(rows, 100000);
    expect(p.awards.map((a) => a.amountPaise)).toEqual([
      35000, 25000, 20000, 12000, 8000,
    ]);
    expect(p.unallocatedPaise).toBe(0);
    expect(
      QUIZCLASH_PRIZE_SHARES.reduce((a, b) => Number(a) + b, 0 as number),
    ).toBe(100);
  });
  it("holds boundary ties", () =>
    expect(
      previewQuizClashPrizes(
        [...rows.slice(0, 5), { ...rows[4], studentId: "tie", rank: 5 }],
        100,
      ).status,
    ).toBe("TIE_REVIEW_REQUIRED"));
  it("holds joint ranks", () =>
    expect(
      previewQuizClashPrizes(
        [
          { ...rows[0], studentId: "a", rank: 1 },
          { ...rows[0], studentId: "b", rank: 1 },
        ],
        100,
      ).awards,
    ).toEqual([]));
  it("preserves unallocated shares and rounding", () =>
    expect(previewQuizClashPrizes(rows.slice(0, 1), 101).unallocatedPaise).toBe(
      66,
    ));
  it("rejects duplicate students", () =>
    expect(() => previewQuizClashPrizes([rows[0], rows[0]], 100)).toThrow());
  it("never enables settlement", () =>
    expect(previewQuizClashPrizes(rows, 100).cashSettlementEnabled).toBe(
      false,
    ));
});
it.each([-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])(
  "rejects pool %s",
  (n) => expect(() => previewQuizClashPrizes([], n)).toThrow(),
);
it.each([0, 20, 21, 25])("checks score %s", (score) =>
  expect(
    previewQuizClashPrizes([{ ...rows[0], score }], 100).awards.length,
  ).toBe(score >= 21 ? 1 : 0),
);
it("keeps carry whole", () =>
  expect(sponsorshipPreview(101, 20)).toEqual({
    poolPaise: 100,
    platformPaise: 20,
    roundingPaise: 1,
  }));
it("preserves all paise", () => {
  const p = previewQuizClashPrizes(rows.slice(0, 5), Number.MAX_SAFE_INTEGER);
  expect(p.awards.reduce((s, a) => s + a.amountPaise, p.unallocatedPaise)).toBe(
    Number.MAX_SAFE_INTEGER,
  );
});
import { cyclePreview } from "./quizclash-prize-policy-v12";
it("reserves split remainder and retains standard-specific carry", () => {
  const p = cyclePreview(101, [10, 0, 0, 0, 0, 0, 0]);
  expect(p.standards.map((s) => s.poolPaise)).toEqual([
    21, 11, 11, 11, 11, 11, 11,
  ]);
  expect([p.roundingPaise, p.platformPaise, p.totalPoolPaise]).toEqual([
    4, 20, 87,
  ]);
});
