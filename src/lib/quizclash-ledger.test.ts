import { it, expect } from "vitest";
import {
  cycleEvents,
  reconcileCycle,
  type Contribution,
} from "./quizclash-ledger";
import { policy } from "./quizclash-prize-policy-v12";
const cycle = "QC-2026-06-15";
const records: Contribution[] = [
  {
    digest: "a",
    cycle,
    kind: "SPONSOR",
    paise: 701,
    standard: 0,
    sponsor: "IBA",
    submittedAt: 0,
    submittedBy: "a",
    verifiedBy: "b",
    status: "VERIFIED",
  },
  {
    digest: "b",
    cycle,
    kind: "CARRY",
    standard: 4,
    sponsor: "",
    submittedBy: "b",
    verifiedBy: "a",
    paise: 20,
    status: "VERIFIED",
    submittedAt: 0,
  },
];
const ranked = Array.from({ length: 6 }, (_, i) => ({
  studentId: String(i),
  score: 25,
  rank: i + 1,
  durationMs: 100 + i,
}));
const finals = cycleEvents(cycle).map((e) => ({
  eventId: e.id,
  ranked,
  revision: "final",
  status: "FINAL",
  prizePreview: { policy },
}));
it("reconciles seven independent previews and preserves carry and reserves", () => {
  const r = reconcileCycle(cycle, records, finals);
  expect(r).toMatchObject({
    receiptsPaise: 701,
    inputPaise: 721,
    platformPaise: 140,
    cycleReservePaise: 1,
    canLock: true,
    cashSettlementEnabled: false,
  });
  expect(r.allocations[0].preview.awards.map((a) => a.amountPaise)).toEqual([
    35, 25, 20, 12, 8,
  ]);
  expect(r.allocatedPaise + r.unallocatedPaise).toBe(580);
});
it("holds ties and missing rankings", () => {
  const tied = [...ranked.slice(0, 5), { ...ranked[4], studentId: "tie" }];
  const r = reconcileCycle(cycle, records, [{ ...finals[0], ranked: tied }]);
  expect(r.canLock).toBe(false);
  expect(r.unallocatedPaise).toBe(580);
  expect(r.allocations[0].preview.status).toBe("TIE_REVIEW_REQUIRED");
});
it("rejects double counted evidence and self approval", () => {
  expect(() =>
    reconcileCycle(cycle, records.concat(records), finals),
  ).toThrow();
  expect(() =>
    reconcileCycle(cycle, [{ ...records[0], verifiedBy: "a" }], finals),
  ).toThrow();
});
it("excludes pending and rejected entries", () => {
  const r = reconcileCycle(
    cycle,
    [
      { ...records[0], status: "REJECTED" },
      { ...records[1], status: "PENDING" },
    ],
    finals,
  );
  expect(r.inputPaise).toBe(0);
  expect(r.canLock).toBe(false);
});
