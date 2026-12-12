import {
  cyclePreview,
  policy,
  previewQuizClashPrizes,
} from "./quizclash-prize-policy-v12";
import { quizClashCalendar } from "./quizclash-calendar-v12";
export class LedgerError extends Error {}
export function cycleEvents(cycle: string) {
  if (typeof cycle !== "string" || !/^QC-20\d\d-\d\d-\d\d$/.test(cycle))
    throw new LedgerError("Invalid cycle");
  const year =
    Number(cycle.slice(3, 7)) - (Number(cycle.slice(8, 10)) < 6 ? 1 : 0);
  const events = quizClashCalendar(year).filter((e) => e.cycleId === cycle);
  if (events.length !== 7) throw new LedgerError("Use a scheduled cycle");
  return events;
}
export type Contribution = {
  cycle: string;
  digest: string;
  sponsor: string;
  standard: number;
  paise: number;
  kind: "SPONSOR" | "CARRY";
  status: "PENDING" | "VERIFIED" | "REJECTED";
  submittedBy: string;
  verifiedBy?: string;
  submittedAt: number;
};
type Ranking = {
  status: string;
  eventId: string;
  revision: string;
  ranked: Parameters<typeof previewQuizClashPrizes>[0];
  prizePreview?: { policy?: { version: string } };
};
function sum(values: number[]) {
  const value = values.reduce((n, a) => n + a, 0);
  if (!Number.isSafeInteger(value) || value < 0)
    throw new LedgerError("Invalid total");
  return value;
}
export function reconcileCycle(
  cycle: string,
  records: Contribution[],
  rankings: (Ranking | undefined)[],
) {
  const events = cycleEvents(cycle),
    seen = new Set<string>();
  const verified = records.filter((r) => r.status === "VERIFIED");
  const sponsors = new Map<string, number>(),
    carry = Array<number>(7).fill(0);
  for (const r of verified) {
    if (
      !r.verifiedBy ||
      r.verifiedBy === r.submittedBy ||
      r.cycle !== cycle ||
      seen.has(r.digest) ||
      !Number.isSafeInteger(r.paise) ||
      r.paise <= 0
    )
      throw new LedgerError("Invalid contribution evidence");
    seen.add(r.digest);
    if (r.kind === "SPONSOR")
      sponsors.set(r.sponsor, sum([sponsors.get(r.sponsor) ?? 0, r.paise]));
    else if (
      r.kind === "CARRY" &&
      Number.isInteger(r.standard) &&
      r.standard >= 4 &&
      r.standard <= 10
    )
      carry[r.standard - 4] = sum([carry[r.standard - 4], r.paise]);
    else throw new LedgerError("Invalid carry evidence");
  }
  const receiptsPaise = sum([...sponsors.values()]),
    carryPaise = sum(carry),
    inputPaise = sum([receiptsPaise, carryPaise]);
  const split = cyclePreview(receiptsPaise, carry);
  const allocations = events.map((event, i) => {
    const r = rankings[i];
    const ready =
      r?.status === "FINAL" &&
      r.eventId === event.id &&
      r.prizePreview?.policy?.version === policy.version;
    const pool = split.standards[i];
    const preview = previewQuizClashPrizes(
      ready ? r.ranked : [],
      pool.poolPaise,
    );
    return {
      ...pool,
      eventId: event.id,
      revision: ready ? r.revision : null,
      preview,
      allocatedPaise: sum(preview.awards.map((a) => a.amountPaise)),
    };
  });
  const allocatedPaise = sum(allocations.map((r) => r.allocatedPaise)),
    unallocatedPaise = sum(allocations.map((r) => r.preview.unallocatedPaise));
  if (
    inputPaise !==
    sum([
      allocatedPaise,
      unallocatedPaise,
      split.roundingPaise,
      split.platformPaise,
    ])
  )
    throw new LedgerError("Reconciliation failed");
  return {
    cycle,
    policy,
    mode: "REPORT_ONLY",
    cashSettlementEnabled: false,
    receiptsPaise,
    carryPaise,
    inputPaise,
    platformPaise: split.platformPaise,
    cycleReservePaise: split.roundingPaise,
    allocatedPaise,
    unallocatedPaise,
    allocations,
    sponsors: Array.from(sponsors, ([sponsor, paise]) => ({ sponsor, paise })),
    evidence: Array.from(seen).sort(),
    canLock:
      records.every((r) => r.status !== "PENDING") &&
      allocations.every((a) => a.revision && a.preview.status === "PREVIEW"),
  };
}
