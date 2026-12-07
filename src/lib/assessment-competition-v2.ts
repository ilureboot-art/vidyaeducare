import { createHash } from 'node:crypto';
import type { DocumentData, Firestore, Transaction } from 'firebase-admin/firestore';
import { ACADEMIC_MEDIA, APPROVED_REWARD_POLICY } from './academic-policy-v2';
import { TestEngineError, validId } from './server-test-engine';

export const rewardDigest = (data: unknown) => createHash('sha256').update(JSON.stringify(data, (_key, value) => {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]));
  }
  return value;
})).digest('hex');

export function competitionId(board: string, year: number, standard: number, subject: string, sequence: number) {
  // The annual slot identifies the event. Retain its historical payout key.
  return rewardDigest([board, year, standard, subject, sequence]);
}

export function competitionEntryId(eventId: string, studentId: string) {
  return rewardDigest([eventId, studentId]);
}

export function eventScope(test: DocumentData, plan: DocumentData, testId: string) {
  const sequence = Array.isArray(plan.testIds) ? plan.testIds.indexOf(testId) + 1 : 0;
  const start = Date.parse(test.startsAt);
  if (plan.status !== 'PUBLISHED' || plan.board !== 'SSC' || !Number.isSafeInteger(plan.startYear) ||
      !Number.isSafeInteger(plan.standard) || plan.standard < 4 || plan.standard > 10 ||
      !sequence || sequence > 20 || test.standard !== plan.standard || test.medium !== plan.medium ||
      !ACADEMIC_MEDIA.includes(test.medium) || test.parentSubjectId !== plan.parentSubjectId ||
      !Number.isFinite(start) || !Array.isArray(plan.slots) || plan.slots[sequence - 1]?.startsAt !== test.startsAt ||
      plan.slots[sequence - 1]?.durationSeconds !== APPROVED_REWARD_POLICY.testDurationSeconds ||
      !Array.isArray(test.questions) || test.questions.length !== APPROVED_REWARD_POLICY.questionsPerTest) {
    throw new TestEngineError('Assessment and annual schedule do not match the approved marking and timing policy.', 409);
  }
  return { board: plan.board as string, year: plan.startYear as number, standard: plan.standard as number,
    parentSubjectId: validId(plan.parentSubjectId), sequence, startsAt: test.startsAt as string,
    id: competitionId(plan.board, plan.startYear, plan.standard, plan.parentSubjectId, sequence) };
}

export async function loadEventVariants(db: Firestore, tx: Transaction, testIds: string[]) {
  const tests = await tx.getAll(...testIds.map(id => db.doc(`academicAssessmentsV2/${validId(id)}`)));
  const variants = await Promise.all(tests.map(async snap => {
    const test = snap.data();
    if (!test || test.status !== 'PUBLISHED') throw new TestEngineError('A variant is not published.', 409);
    const planId = validId(test.planId);
    const [plan, curriculum] = await tx.getAll(db.doc(`academicAnnualPlansV2/${planId}`), db.doc(`academicCurriculumV2/${planId}`));
    if (!plan.exists || curriculum.data()?.status !== 'VERIFIED' || curriculum.data()?.medium !== test.medium ||
        curriculum.data()?.standard !== test.standard || curriculum.data()?.startYear !== plan.data()?.startYear) {
      throw new TestEngineError('A variant lacks verified curriculum mapping.', 409);
    }
    const scope = eventScope(test, plan.data()!, snap.id);
    if (test.questions.some((row: DocumentData) => row.status !== 'VERIFIED' || row.curriculumId !== planId ||
        row.medium !== test.medium)) throw new TestEngineError('A variant contains an unverified question mapping.', 409);
    return { testId: snap.id, medium: test.medium as string, planId, scope,
      assessmentRevision: rewardDigest([test.startsAt, test.questions, plan.data()!.slots[scope.sequence - 1]]) };
  }));
  if (new Set(variants.map(row => row.medium)).size !== variants.length ||
      variants.some(row => row.scope.id !== variants[0].scope.id ||
        row.scope.startsAt !== variants[0].scope.startsAt)) {
    throw new TestEngineError('Variants must be distinct mediums with the same annual slot and live window.', 409);
  }
  const first = variants[0].scope;
  const plans = await tx.get(db.collection('academicAnnualPlansV2').where('standard', '==', first.standard));
  const mappedPlans = new Set(variants.map(row => row.planId));
  if (plans.docs.some(doc => {
    const data = doc.data();
    return data.status === 'PUBLISHED' && data.board === first.board && data.startYear === first.year &&
      data.parentSubjectId === first.parentSubjectId && !mappedPlans.has(doc.id);
  })) throw new TestEngineError('An equivalent published medium is missing from the approval.', 409);
  return variants.sort((a, b) => a.testId.localeCompare(b.testId));
}

export async function approveEvent(db: Firestore, actor: string, testIds: string[], evidence: string, now = Date.now()) {
  if (!Array.isArray(testIds) || !testIds.length || testIds.length > ACADEMIC_MEDIA.length ||
      new Set(testIds).size !== testIds.length || typeof evidence !== 'string' ||
      evidence.trim().length < 20 || evidence.length > 4000) {
    throw new TestEngineError('Provide distinct assessments and a documented equivalence review.');
  }
  return db.runTransaction(async tx => {
    const variants = await loadEventVariants(db, tx, testIds);
    const scope = variants[0].scope;
    if (now >= Date.parse(scope.startsAt)) throw new TestEngineError('Approve equivalence before the event opens.', 409);
    const ref = db.doc(`assessmentCompetitionEventsV2/${scope.id}`);
    const previous = await tx.get(ref);
    if (previous.exists) throw new TestEngineError('This event already has an immutable approval.', 409);
    const approval = { scope, variants, evidence: evidence.trim(), approvedBy: actor, approvedAt: new Date(now).toISOString(),
      policy: APPROVED_REWARD_POLICY, comparableLearningOutcomes: true, comparableDifficulty: true };
    tx.create(ref, approval);
    variants.forEach(row => tx.update(db.doc(`academicAssessmentsV2/${row.testId}`), { competitionId: scope.id }));
    tx.create(db.collection('adminAuditLogs').doc(), { actor, action: 'ASSESSMENT_EQUIVALENCE_APPROVED', eventId: scope.id, createdAt: approval.approvedAt });
    return { eventId: scope.id };
  });
}
