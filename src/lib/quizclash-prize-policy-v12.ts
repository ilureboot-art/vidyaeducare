export const QUIZCLASH_PRIZE_SHARES = Object.freeze([
  35, 25, 20, 12, 8,
] as const);
// V12.2 grade scope; HSC prize groups are separated by stream below.
export const QUIZCLASH_POOL_STANDARDS = Object.freeze([4, 5, 6, 7, 8, 9, 10, 11, 12] as const);

// Each HSC stream has its own group identity, carry balance and ranking scope.
export const QUIZCLASH_POOL_GROUPS = Object.freeze(([
  { id: "4", standard: 4, stream: undefined, label: "Standard 4" },
  { id: "5", standard: 5, stream: undefined, label: "Standard 5" },
  { id: "6", standard: 6, stream: undefined, label: "Standard 6" },
  { id: "7", standard: 7, stream: undefined, label: "Standard 7" },
  { id: "8", standard: 8, stream: undefined, label: "Standard 8" },
  { id: "9", standard: 9, stream: undefined, label: "Standard 9" },
  { id: "10", standard: 10, stream: undefined, label: "Standard 10" },
  { id: "11-arts", standard: 11, stream: "Arts", label: "11th Arts (HSC)" },
  { id: "11-commerce", standard: 11, stream: "Commerce", label: "11th Commerce (HSC)" },
  { id: "11-science", standard: 11, stream: "Science", label: "11th Science (HSC)" },
  { id: "12-arts", standard: 12, stream: "Arts", label: "12th Arts (HSC)" },
  { id: "12-commerce", standard: 12, stream: "Commerce", label: "12th Commerce (HSC)" },
  { id: "12-science", standard: 12, stream: "Science", label: "12th Science (HSC)" },
] as const).map(group => Object.freeze(group)));
export type QuizClashPoolGroup = (typeof QUIZCLASH_POOL_GROUPS)[number];
export type QuizClashStream = Exclude<QuizClashPoolGroup["stream"], undefined>;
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
export const quizNotice = `QuizClash has no entry fee or required sponsorship. Unpaid access depends on administrator approval settings. Cash rewards are disabled. Voluntary sponsorship collection is controlled separately in the Sponsorship module. Proposed Top ${QUIZCLASH_MAX_CASH_WINNERS} shares per competition are ${policy.shares.join("%, ")}%. A score of at least ${policy.minScore}/25 is required. Higher scores rank first, then faster verified times. Exact prize ties require review. Historical commitments remain unchanged.`;

// New receipts are split equally across the 13 groups. Carry stays with its
// explicit group ID. Reject legacy aggregate HSC carry rather than guessing a split.
export function cyclePreview(
  receipts: number,
  carryByGroup: Readonly<Record<string, number>>,
) {
  const count = QUIZCLASH_POOL_GROUPS.length;
  if (!carryByGroup || Array.isArray(carryByGroup) ||
      Object.keys(carryByGroup).length !== count ||
      !QUIZCLASH_POOL_GROUPS.every(group =>
        Object.prototype.hasOwnProperty.call(carryByGroup, group.id)))
    throw Error("Expected exactly 13 explicit prize group IDs");
  const fresh = sponsorshipPreview(receipts, 0);
  const perGroup = Math.floor(fresh.poolPaise / count);
  const groups = QUIZCLASH_POOL_GROUPS.map(group => {
    const carry = money(carryByGroup[group.id]);
    return { ...group, carryPaise: carry, poolPaise: money(perGroup + carry) };
  });
  const totalPoolPaise = groups.reduce(
    (sum, group) => money(sum + group.poolPaise),
    0,
  );
  return {
    groups,
    totalPoolPaise,
    platformPaise: fresh.platformPaise,
    roundingPaise: fresh.roundingPaise + (fresh.poolPaise % count),
    cashSettlementEnabled: false,
  };
}
