import { QUIZCLASH_POOL_GROUPS, type QuizClashStream } from "./quizclash-prize-policy-v12";
export type QuizResult = {
  studentId: string;
  eventId: string;
  standard: number;
  stream?: QuizClashStream;
  medium: string;
  score: number;
  durationMs: number;
  finalized: boolean;
  valid: boolean;
};
export function rankQuizResults(
  rows: readonly QuizResult[],
  event: {
    id: string;
    standard: number;
    stream?: QuizClashStream;
    approvedMedia: readonly string[];
    equivalenceApproved: boolean;
    version?: 'V12.2';
  },
) {
  if (
    !event.id.trim() ||
    !Number.isInteger(event.standard) ||
    event.standard < 4 ||
    event.standard > (event.version==="V12.2"?12:10)
  )
    throw Error("Invalid event");
  if (!QUIZCLASH_POOL_GROUPS.some(group =>
    group.standard === event.standard && group.stream === event.stream))
    throw Error("Invalid standard or stream scope");
  if (
    !event.approvedMedia.length ||
    event.approvedMedia.some(
      (m) => !["MARATHI", "ENGLISH", "SEMI_ENGLISH"].includes(m),
    ) ||
    new Set(event.approvedMedia).size !== event.approvedMedia.length
  )
    throw Error("Invalid media");
  if (event.approvedMedia.length > 1 && !event.equivalenceApproved)
    throw Error("Equivalence approval required");
  const seen = new Set<string>();
  for (const r of rows) {
    if (
      !r.studentId.trim() ||
      seen.has(r.studentId) ||
      r.eventId !== event.id ||
      r.standard !== event.standard ||
      r.stream !== event.stream ||
      !event.approvedMedia.includes(r.medium)
    )
      throw Error("Invalid or duplicate result scope");
    if (
      !Number.isInteger(r.score) ||
      r.score < 0 ||
      r.score > 25 ||
      !Number.isInteger(r.durationMs) ||
      r.durationMs < 0 ||
      r.durationMs > (event.version==='V12.2'?1200000:900000)
    )
      throw Error("Invalid result values");
    seen.add(r.studentId);
  }
  const eligible = rows
    .filter((r) => r.finalized === true && r.valid === true)
    .sort((a, b) => b.score - a.score || a.durationMs - b.durationMs);
  let rank = 0;
  return eligible.map((r, i) => {
    if (
      i === 0 ||
      r.score !== eligible[i - 1].score ||
      r.durationMs !== eligible[i - 1].durationMs
    )
      rank = i + 1;
    return { ...r, rank, cashSettlementEnabled: false as const };
  });
}
