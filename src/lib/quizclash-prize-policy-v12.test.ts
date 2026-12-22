import { describe, it, expect } from "vitest";
import {
  sponsorshipPreview,
  previewQuizClashPrizes,
  QUIZCLASH_PRIZE_SHARES,
  QUIZCLASH_POOL_STANDARDS,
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
import { rankQuizResults } from "./quizclash-ranking-v12";
it("splits fresh receipts across all nine standards with exact conservation", () => {
  const p = cyclePreview(101, [10, 0, 0, 0, 0, 0, 0, 25, 50]);
  expect(p.standards.map(s => s.standard)).toEqual([4,5,6,7,8,9,10,11,12]);
  expect(p.standards.map(s => s.poolPaise)).toEqual([18,8,8,8,8,8,8,33,58]);
  expect([p.roundingPaise, p.platformPaise, p.totalPoolPaise]).toEqual([9,20,157]);
  expect(p.totalPoolPaise + p.platformPaise + p.roundingPaise).toBe(101 + 85);
  expect(p.cashSettlementEnabled).toBe(false);
});
it("does not redistribute historical standard-specific carry", () => {
  const carry = [100,200,300,400,500,600,700,800,900];
  expect(cyclePreview(0,carry).standards.map(s=>s.poolPaise)).toEqual(carry);
});
it("rejects incomplete or invalid carry arrays", () => {
  expect(() => cyclePreview(100, Array(7).fill(0))).toThrow();
  expect(() => cyclePreview(100, [...Array(8).fill(0), -1])).toThrow();
});
it.each([11,12])("ranks HSC %i separately under V12.2 and previews the top five prizes", standard => {
  const cycle = cyclePreview(1125000, QUIZCLASH_POOL_STANDARDS.map(() => 0));
  const pool = cycle.standards.find(s => s.standard === standard)!;
  expect(pool.poolPaise).toBe(100000);
  const event = {id:'hsc-'+standard,standard,approvedMedia:['ENGLISH'],equivalenceApproved:false,version:'V12.2' as const};
  const results = rows.map(({studentId,score},i)=>({studentId,score,eventId:event.id,standard,
    medium:'ENGLISH',durationMs:1000000+i,finalized:true,valid:true}));
  const ranked = rankQuizResults(results,event);
  expect(previewQuizClashPrizes(ranked,pool.poolPaise,'V12.2').awards.map(a=>a.amountPaise)).toEqual([35000,25000,20000,12000,8000]);
  expect(() => rankQuizResults([{...results[0],standard:standard===11?12:11}],event)).toThrow();
  expect(previewQuizClashPrizes(ranked,pool.poolPaise,'V12.2').cashSettlementEnabled).toBe(false);
});
