import type { DocumentData, DocumentReference, Firestore, Transaction } from 'firebase-admin/firestore';
import { competitive, perTestCash, scoreAssessment } from './assessment-v2';

export function writeAssessmentResult(
  tx: Transaction, attempt: DocumentReference, state: DocumentData, answers: number[], now: number,
) {
  const marks = scoreAssessment(state.questions, answers);
  const { studentId, testId, standard, parentId } = state;
  const access = state.policy.access;
  const verifiedPaid = state.policy.verifiedPaid === true;
  const evidence = { studentId, testId, standard, access, verifiedPaid, live: true, valid: true,
    score: marks.score, max: marks.max };
  const durationMs = Math.max(0, Math.min(now, state.deadline) - state.startedAt);
  const competitionId = state.competitionId ?? null;
  const result = {
    ...marks, testId, standard, parentId, studentId, access, verifiedPaid,
    ...(state.medium ? { medium: state.medium } : {}),
    ...(state.parentSubjectId ? { parentSubjectId: state.parentSubjectId } : {}),
    rankingEligible: competitive(evidence) && (state.rewardPolicy ? Boolean(competitionId) : true),
    cashEligible: perTestCash(evidence) && (state.rewardPolicy ? Boolean(competitionId) : true),
    competitionId, accessPolicyVersion: state.policy.policyVersion ?? null, ...(state.rewardPolicy ? { rewardPolicy: state.rewardPolicy } : {}),
    completedAt: new Date(now).toISOString(), scheduledAt: state.scheduledAt,
    seconds: Math.floor(durationMs / 1000), durationMs,
    responses: state.questions.map((question: { chapterId?: string; conceptId?: string; topicId?: string; correctIndex: number }, index: number) => ({
      chapterId: question.chapterId ?? null, topicId: question.topicId ?? null, conceptId: question.conceptId ?? null,
      outcome: answers[index] === -1 ? 'unanswered' : answers[index] === question.correctIndex ? 'correct' : 'incorrect',
    })),
  };
  const db = attempt.firestore;
  tx.update(attempt, { result, choices: answers });
  tx.create(db.doc(`academicResultsV2/${attempt.id}`), result);
  tx.delete(db.doc(`assessmentExpiryQueueV2/${attempt.id}`));
  return result;
}

export async function sweepAssessmentExpiry(db: Firestore, now = Date.now()) {
  const due = await db.collection('assessmentExpiryQueueV2').where('deadline', '<=', now)
    .orderBy('deadline').limit(50).get();
  let finalized = 0;
  const failed: string[] = [];
  for (const item of due.docs) {
    try {
      const didFinalize = await db.runTransaction(async tx => {
        const attempt = db.doc(`academicAttemptsV2/${item.id}`);
        const state = (await tx.get(attempt)).data();
        if (!state || state.result) {
          tx.delete(item.ref);
          return false;
        }
        if (state.deadline > now) return false;
        writeAssessmentResult(tx, attempt, state, state.choices, now);
        return true;
      });
      if (didFinalize) finalized++;
    } catch {
      failed.push(item.id);
    }
  }
  return { scanned: due.size, finalized, failed };
}
