import { describe, it, expect } from "vitest";
import {
  sponsorshipPreview,
  previewQuizClashPrizes,
  QUIZCLASH_PRIZE_SHARES,
  QUIZCLASH_POOL_GROUPS,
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
const zeroCarry = () => Object.fromEntries(QUIZCLASH_POOL_GROUPS.map(g => [g.id, 0]));
const groupIds = ['4','5','6','7','8','9','10','11-arts','11-commerce','11-science','12-arts','12-commerce','12-science'];
it("defines seven school groups and six separate HSC groups", () => {
  expect(QUIZCLASH_POOL_GROUPS.map(g => g.id)).toEqual(groupIds);
  expect(Object.isFrozen(QUIZCLASH_POOL_GROUPS)).toBe(true);
  expect(QUIZCLASH_POOL_GROUPS.every(g => Object.isFrozen(g))).toBe(true);
});
it("splits fresh receipts across all thirteen groups with exact conservation", () => {
  const carry = {...zeroCarry(), '4':10, '11-arts':25, '12-science':50};
  const p = cyclePreview(101, carry);
  expect(p.groups.map(g => g.id)).toEqual(groupIds);
  expect(p.groups.map(g => g.poolPaise)).toEqual([16,6,6,6,6,6,6,31,6,6,6,6,56]);
  expect([p.roundingPaise,p.platformPaise,p.totalPoolPaise]).toEqual([3,20,163]);
  expect(p.totalPoolPaise+p.platformPaise+p.roundingPaise).toBe(101+85);
  expect(p.cashSettlementEnabled).toBe(false);
});
it("does not redistribute group-specific carry, even across HSC streams", () => {
  const carry = Object.fromEntries(groupIds.map((id,i) => [id, (i+1)*100]));
  expect(cyclePreview(0, carry).groups.map(g => g.poolPaise)).toEqual(groupIds.map(id=>carry[id]));
  const reordered = Object.fromEntries(Object.entries(carry).reverse());
  expect(cyclePreview(0, reordered)).toEqual(cyclePreview(0, carry));
});
it("rejects incomplete, unknown, legacy aggregate or invalid carry", () => {
  const carry = zeroCarry();
  delete carry['11-arts'];
  expect(()=>cyclePreview(100,carry)).toThrow();
  expect(()=>cyclePreview(100,{...carry,'11':10})).toThrow();
  expect(()=>cyclePreview(100,{...zeroCarry(), '12':1})).toThrow();
  expect(()=>cyclePreview(100,{...zeroCarry(),'11-arts':-1})).toThrow();
  expect(()=>cyclePreview(100,{...zeroCarry(),'11-arts':0.1})).toThrow();
  expect(()=>cyclePreview(100,Array(9).fill(0) as unknown as Record<string,number>)).toThrow();
  expect(()=>cyclePreview(100,{...zeroCarry(),'11-arts':Number.MAX_SAFE_INTEGER})).toThrow();
});
it.each([0,1,2,12,13,17,101,1625000, Number.MAX_SAFE_INTEGER])("conserves all paise for receipts %s", receipts => {
  const p = cyclePreview(receipts,zeroCarry());
  expect(p.totalPoolPaise+p.platformPaise+p.roundingPaise).toBe(receipts);
  expect(new Set(p.groups.map(g=>g.poolPaise)).size).toBe(1);
});
it.each(QUIZCLASH_POOL_GROUPS.filter(g=>g.standard>=11))("ranks and previews distinct HSC group $id", group => {
  const cycle = cyclePreview(1625000,zeroCarry());
  const pool = cycle.groups.find(g=>g.id===group.id)!;
  expect(pool.poolPaise).toBe(100000);
  const event = {id:'hsc-'+group.id,standard:group.standard,stream:group.stream,approvedMedia:['ENGLISH'],equivalenceApproved:false,version:'V12.2' as const};
  const results = rows.map(({studentId,score},i)=>({studentId,score,eventId:event.id,standard:group.standard,stream:group.stream,
    medium:'ENGLISH',durationMs:1000000+i,finalized:true,valid:true}));
  const ranked = rankQuizResults(results,event);
  expect(previewQuizClashPrizes(ranked,pool.poolPaise,'V12.2').awards.map(a=>a.amountPaise)).toEqual([35000,25000,20000,12000,8000]);
  expect(()=>rankQuizResults([{...results[0],standard:group.standard===11?12:11}],event)).toThrow();
  expect(()=>rankQuizResults([{...results[0],stream:group.stream==='Arts'?'Commerce':'Arts'}],event)).toThrow();
  expect(()=>rankQuizResults([{...results[0],stream:undefined}],event)).toThrow();
  expect(()=>rankQuizResults(results,{...event,stream:undefined})).toThrow();
  expect(previewQuizClashPrizes(ranked,pool.poolPaise,'V12.2').cashSettlementEnabled).toBe(false);
});
it("rejects a stream on a school grade and unknown HSC stream values",()=>{
  const event = {id:'test',standard:4,stream:'Arts' as const,approvedMedia:['ENGLISH'],equivalenceApproved:false,version:'V12.2' as const};
  expect(()=>rankQuizResults([],event)).toThrow();
  expect(()=>rankQuizResults([],{...event,standard:11,stream:'Unknown' as unknown as 'Arts'})).toThrow();
});
