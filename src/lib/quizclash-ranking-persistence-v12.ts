import { previewQuizClashPrizes } from "./quizclash-prize-policy-v12";
import { rankQuizResults, type QuizResult } from "./quizclash-ranking-v12";
import { createHash } from "node:crypto";
const media = {
  Marathi: "MARATHI",
  English: "ENGLISH",
  "Semi-English": "SEMI_ENGLISH",
} as const;
export function buildAcademicRanking(
  event: {
    id: string;
    standard: number;
    questionRevision: string;
    endsAt: string;
    equivalenceApproved: boolean;
  },
  attempts: readonly {
    studentId: string;
    status: string;
    medium: string;
    questionRevision: string;
    result?: { score: number; durationMs: number };
  }[],
  now: number,
) {
  if (
    !Number.isSafeInteger(now) ||
    !Number.isFinite(Date.parse(event.endsAt)) ||
    now < Date.parse(event.endsAt) ||
    !event.equivalenceApproved ||
    !/^[a-f0-9]{64}$/.test(event.questionRevision)
  )
    throw Error("Ranking evidence unavailable");
  const seen = new Set<string>();
  const rows: QuizResult[] = [];
  for (const a of attempts) {
    if (
      !a.studentId ||
      seen.has(a.studentId) ||
      a.questionRevision !== event.questionRevision ||
      !Object.prototype.hasOwnProperty.call(media, a.medium)
    )
      throw Error("Invalid attempt evidence");
    seen.add(a.studentId);
    if (a.status === "REGISTERED") continue;
    if (a.status !== "FINALIZED" || !a.result)
      throw Error("Unfinalized attempt");
    rows.push({
      studentId: a.studentId,
      eventId: event.id,
      standard: event.standard,
      medium: media[a.medium as keyof typeof media],
      score: a.result.score,
      durationMs: a.result.durationMs,
      finalized: true,
      valid: true,
    });
  }
  const ranked = rankQuizResults(rows, {
    id: event.id,
    standard: event.standard,
    approvedMedia: Object.values(media),
    equivalenceApproved: true,
  });
  const revision = createHash("sha256")
    .update(
      JSON.stringify([
        event.id,
        event.questionRevision,
        rows.sort((a, b) => a.studentId.localeCompare(b.studentId)),
      ]),
    )
    .digest("hex");
  return {
    eventId: event.id,
    standard: event.standard,
    revision,
    registeredCount: attempts.length,
    finalizedCount: rows.length,
    ranked,
    prizePreview: previewQuizClashPrizes(ranked, 0),
    cashSettlementEnabled: false as const,
  };
}
