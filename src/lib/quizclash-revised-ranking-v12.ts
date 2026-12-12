import { buildAcademicRanking } from "./quizclash-ranking-persistence-v12";
type Event = Parameters<typeof buildAcademicRanking>[0];
type Attempt = Parameters<typeof buildAcademicRanking>[1][number];
type Corrected = {
  studentId: string;
  medium: string;
  originalRevision: string;
  correctedRevision: string;
  originalResult: { score: number; durationMs: number };
  correctedResult: { score: number; durationMs: number };
};
export function buildRevisedRanking(
  event: Event,
  attempts: readonly Attempt[],
  corrected: readonly Corrected[],
  revision: string,
  now: number,
) {
  if (!/^[a-f0-9]{64}$/.test(revision) || revision === event.questionRevision)
    throw Error("Invalid corrected revision");
  const byStudent = new Map(corrected.map((r) => [r.studentId, r]));
  if (byStudent.size !== corrected.length) throw Error("Duplicate correction");
  const rows = attempts.map((a) => {
    if (a.questionRevision !== event.questionRevision)
      throw Error("Original revision mismatch");
    if (a.status === "REGISTERED") {
      if (byStudent.has(a.studentId)) throw Error("Unexpected correction");
      return { ...a, questionRevision: revision };
    }
    const r = byStudent.get(a.studentId);
    if (
      a.status !== "FINALIZED" ||
      !a.result ||
      !r ||
      r.medium !== a.medium ||
      r.originalRevision !== event.questionRevision ||
      r.correctedRevision !== revision ||
      r.originalResult.score !== a.result.score ||
      r.originalResult.durationMs !== a.result.durationMs ||
      r.correctedResult.durationMs !== a.result.durationMs
    )
      throw Error("Correction evidence mismatch");
    byStudent.delete(a.studentId);
    return { ...a, questionRevision: revision, result: r.correctedResult };
  });
  if (byStudent.size) throw Error("Orphan correction");
  const snapshot = buildAcademicRanking(
    { ...event, questionRevision: revision },
    rows,
    now,
  );
  return {
    ...snapshot,
    originalQuestionRevision: event.questionRevision,
    correctedQuestionRevision: revision,
    status: "PROVISIONAL" as const,
    provisionalAtMs: now,
    objectionClosesAtMs: now + 86400000,
  };
}
