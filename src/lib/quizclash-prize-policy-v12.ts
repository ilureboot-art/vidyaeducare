export const QUIZCLASH_PRIZE_SHARES = Object.freeze([
  35, 25, 20, 12, 8,
] as const);
export const QUIZCLASH_MAX_CASH_WINNERS = QUIZCLASH_PRIZE_SHARES.length;
export const policy = Object.freeze({
  version: "QC-12.1",
  shares: QUIZCLASH_PRIZE_SHARES,
  minScore: 21,
  poolPercent: 80,
  cashSettlementEnabled: false,
});
function money(n: number) {
  if (!Number.isSafeInteger(n) || n < 0) throw Error("Invalid amount");
  return n;
}
const fraction = (n: number, p: number) =>
  Number((BigInt(money(n)) * BigInt(p)) / BigInt(100));
export function sponsorshipPreview(receipts: number, carry: number) {
  const fresh = fraction(receipts, policy.poolPercent);
  return {
    poolPaise: money(fresh + money(carry)),
    platformPaise: fraction(receipts, 100 - policy.poolPercent),
    roundingPaise:
      receipts - fresh - fraction(receipts, 100 - policy.poolPercent),
  };
}
type Row = {
  studentId: string;
  score: number;
  durationMs: number;
  rank: number;
};
export function previewQuizClashPrizes(
  rows: readonly Row[],
  poolPaise: number,
  version?: 'V12.2',
) {
  money(poolPaise);
  const seen = new Set<string>();
  const awards = [];
  let tied = false;
  let rank = 0;
  for (const [i, r] of rows.entries()) {
    const prev = rows[i - 1];
    if (
      !r.studentId.trim() ||
      seen.has(r.studentId) ||
      !Number.isInteger(r.score) ||
      r.score < 0 ||
      r.score > 25 ||
      !Number.isInteger(r.durationMs) ||
      r.durationMs < 0 ||
      r.durationMs > (version==='V12.2'?1200000:900000)
    )
      throw Error("Invalid evidence");
    seen.add(r.studentId);
    if (
      prev &&
      (prev.score < r.score ||
        (prev.score === r.score && prev.durationMs > r.durationMs))
    )
      throw Error("Invalid order");
    const equal =
      prev && prev.score === r.score && prev.durationMs === r.durationMs;
    if (!equal) rank = i + 1;
    if (rank !== r.rank) throw Error("Invalid rank");
    if (rank > QUIZCLASH_MAX_CASH_WINNERS || r.score < policy.minScore)
      continue;
    if (equal) {
      tied = true;
      continue;
    }
    const share = policy.shares[rank - 1];
    awards.push({
      studentId: r.studentId,
      rank,
      share,
      amountPaise: fraction(poolPaise, share),
    });
  }
  const roundingPaise =
    poolPaise - policy.shares.reduce((a, p) => a + fraction(poolPaise, p), 0);
  const unallocatedPaise = tied
    ? poolPaise
    : poolPaise - awards.reduce((s, a) => s + a.amountPaise, 0);
  return {
    policy,
    status: tied ? "TIE_REVIEW_REQUIRED" : "PREVIEW",
    awards: tied ? [] : awards,
    poolPaise,
    unallocatedPaise,
    roundingPaise,
    heldOrUnclaimedPaise: unallocatedPaise - roundingPaise,
    cashSettlementEnabled: false,
  };
}
export const quizNotice = `QuizClash has no entry fee or required sponsorship. Unpaid access depends on administrator approval settings. Cash rewards and sponsorship collection are disabled. Proposed Top ${QUIZCLASH_MAX_CASH_WINNERS} shares per competition are ${policy.shares.join("%, ")}%. A score of at least ${policy.minScore}/25 is required. Higher scores rank first, then faster verified times. Exact prize ties require review. Historical commitments remain unchanged.`;

// Split only fresh receipts. Carry belongs to the originating standard.
export function cyclePreview(
  receipts: number,
  carryByStandard: readonly number[],
) {
  if (carryByStandard.length !== 7)
    throw Error("Expected standards 4 through 10");
  const fresh = sponsorshipPreview(receipts, 0);
  const perStandard = Math.floor(fresh.poolPaise / 7);
  const standards = Array.from(carryByStandard, (carry, i) => ({
    standard: i + 4,
    carryPaise: money(carry),
    poolPaise: money(perStandard + carry),
  }));
  const totalPoolPaise = standards.reduce(
    (sum, s) => money(sum + s.poolPaise),
    0,
  );
  return {
    standards,
    totalPoolPaise,
    platformPaise: fresh.platformPaise,
    roundingPaise: fresh.roundingPaise + (fresh.poolPaise % 7),
    cashSettlementEnabled: false,
  };
}
