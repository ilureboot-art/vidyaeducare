import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/firebase/admin-init';
import { verifyRequester, RequestAuthError } from '@/lib/server-auth';
import { TestEngineError, validId } from '@/lib/server-test-engine';
import { assertActivationEvidence, StudentActionError } from '@/lib/student-entitlement';
import { APPROVED_REWARD_POLICY } from '@/lib/academic-policy-v2';
import { competitionEntryId, rewardDigest } from '@/lib/assessment-competition-v2';
import { assessmentDeadline, assessmentPolicy, scoreAssessment } from '@/lib/assessment-v2';
import { assessmentPerformance, publicAssessmentResult } from '@/lib/assessment-performance-v2';
import { writeAssessmentResult } from '@/lib/assessment-finalization-v2';
import type { DraftQuestion } from '@/lib/question-import-v2';

export async function POST(request: NextRequest) {
  try {
    const { uid } = await verifyRequester(request);
    const json = await request.text();
    if (json.length > 8000) throw new TestEngineError('Request too large.', 413);
    const { studentId, testId, action, choices } = JSON.parse(json);
    validId(studentId);
    validId(testId);
    if (!['start', 'save', 'submit'].includes(action)) throw new TestEngineError('Invalid action.');
    const id = createHash('sha256').update(JSON.stringify([studentId, testId])).digest('hex');
    const attempt = adminDb.collection('academicAttemptsV2').doc(id);
    const result = await adminDb.runTransaction(async tx => {
      const now = Date.now();
      const [student, account, saved] = await Promise.all([
        tx.get(adminDb.doc(`students/${studentId}`)), tx.get(adminDb.doc(`users/${uid}`)), tx.get(attempt),
      ]);
      const profile = student.data();
      if (profile?.parentId !== uid || profile.archived || !account.exists ||
          ['Inactive', 'Banned'].includes(account.data()?.status)) throw new TestEngineError('Student unavailable.', 403);
      let state = saved.data();
      if (state && state.parentId !== uid) throw new TestEngineError('Attempt unavailable.', 403);
      if (state?.result) return { result: publicAssessmentResult(state.result) };
      if (!state) {
        if (action !== 'start') throw new TestEngineError('Start the assessment first.');
        const test = (await tx.get(adminDb.doc(`academicAssessmentsV2/${testId}`))).data();
        if (!test || test.status !== 'PUBLISHED' || profile.academic?.board !== 'SSC' ||
            profile.academic?.standard !== `${test.standard}th` ||
            profile.academic?.medium !== test.medium) throw new TestEngineError('Assessment unavailable for this student.', 403);
        let deadline: number;
        try { deadline = assessmentDeadline(test.startsAt, now); }
        catch { throw new TestEngineError('Assessment session is closed.', 409); }
        const entitlement = (await tx.get(adminDb.doc(`studentEntitlements/${studentId}`))).data();
        const order = entitlement?.purchaseTransactionId
          ? (await tx.get(adminDb.doc(`transactions/${validId(entitlement.purchaseTransactionId)}`))).data() : null;
        let paid = false;
        if (entitlement?.status === 'ACTIVE') {
          try { paid = assertActivationEvidence(entitlement, order, uid, new Date(now)).verifiedPaid; }
          catch (error) { if (!(error instanceof StudentActionError)) throw error; }
        }
        const overrides = (await tx.get(adminDb.doc(`academicSubjectPoliciesV2/${test.planId}`))).data()?.versions ?? [];
        const policy = assessmentPolicy(test.languageCode, overrides, test.startsAt, paid);
        const reward = (await tx.get(adminDb.doc(`assessmentMonthlyAccessV2/${studentId}`))).data();
        const complimentary = reward?.parentId === uid && Date.parse(reward.startsAt) <= now && Date.parse(reward.expiresAt) > now;
        if (!policy.allowed && !complimentary) throw new TestEngineError('An active verified paid subscription is required.', 403);
        let eventId: string | null = null;
        const paidCompetitive = policy.access === 'PAID' && policy.verifiedPaid && !complimentary && test.competitive !== false;
        if (paidCompetitive && test.competitionId) {
          const event = (await tx.get(adminDb.doc(`assessmentCompetitionEventsV2/${validId(test.competitionId)}`))).data();
          if (event?.policy?.policyVersion === APPROVED_REWARD_POLICY.policyVersion && event.scope?.startsAt === test.startsAt &&
              event.variants?.some((row: { testId: string; medium: string }) => row.testId === testId && row.medium === test.medium)) {
            const entry = adminDb.doc(`assessmentCompetitionEntriesV2/${competitionEntryId(test.competitionId, studentId)}`);
            if ((await tx.get(entry)).exists) throw new TestEngineError('You already entered this competition.', 409);
            eventId = test.competitionId;
            tx.create(entry, { eventId, studentId, testId, medium: test.medium, parentId: uid, startedAt: now,
              approvalRevision: rewardDigest(event) });
          }
        }
        state = {
          studentId, testId, parentId: uid, deadline, startedAt: now, policy: { ...policy, verifiedPaid: policy.verifiedPaid && !complimentary }, scheduledAt: test.startsAt,
          standard: test.standard, competitionId: eventId, rewardPolicy: test.rewardPolicy ?? APPROVED_REWARD_POLICY, parentSubjectId: test.parentSubjectId, medium: test.medium, questions: test.questions,
          choices: Array(25).fill(-1),
        };
        tx.create(attempt, state);
        tx.create(adminDb.doc(`assessmentExpiryQueueV2/${id}`), { deadline });
      }
      const questions: DraftQuestion[] = state.questions;
      if (!Array.isArray(questions) || questions.length !== 25) throw new TestEngineError('Invalid assessment question count.', 409);
      const expired = now >= state.deadline;
      if (action === 'submit' || expired) {
        const answers = expired ? state.choices : choices;
        return { result: publicAssessmentResult(writeAssessmentResult(tx, attempt, state, answers, now)) };
      }
      if (action === 'save') {
        scoreAssessment(questions, choices);
        tx.update(attempt, { choices });
        return { saved: true };
      }
      return { deadline: state.deadline, serverNow: now, choices: state.choices,
        questions: questions.map(({ text, options }) => {
          if (typeof text !== 'string' || !text.trim() || !Array.isArray(options) || options.length !== 4 ||
              !options.every(option => typeof option === 'string')) throw new TestEngineError('Invalid assessment question.', 409);
          return { text, options: [...options] };
        }) };
    });
    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const status = error instanceof RequestAuthError || error instanceof TestEngineError ? error.status : 400;
    return NextResponse.json({ error: error instanceof RequestAuthError || error instanceof TestEngineError
      ? error.message : 'Unable to process assessment.' }, { status });
  }
}

export async function GET(request: NextRequest) {
  try {
    const { uid } = await verifyRequester(request);
    const profiles = await adminDb.collection('students').where('parentId', '==', uid).get();
    const students = profiles.docs.filter(doc => !doc.data().archived && doc.data().academic?.board === 'SSC');
    const studentId = request.nextUrl.searchParams.get('studentId');
    if (!studentId) return NextResponse.json({ students: students.map(doc => ({ id: doc.id, name: doc.data().name })) });
    const profile = students.find(doc => doc.id === studentId);
    if (!profile) throw new TestEngineError('Student unavailable.', 403);
    const academic = profile.data().academic;
    const results = await adminDb.collection('academicResultsV2').where('studentId', '==', studentId).get();
    const assessments = academic.medium ? await adminDb.collection('academicAssessmentsV2')
      .where('standard', '==', Number.parseInt(academic.standard, 10)).get() : null;
    const attempts = await adminDb.collection('academicAttemptsV2').where('studentId', '==', studentId).get();
    const unfinished = new Set(attempts.docs.flatMap(doc => {
      const attempt = doc.data();
      return attempt.parentId === uid && !attempt.result ? [attempt.testId] : [];
    }));
    const tests = (assessments?.docs ?? []).flatMap(doc => {
      const test = doc.data();
      return test.status === 'PUBLISHED' && test.medium === academic.medium &&
        (Date.parse(test.startsAt) + 900_000 > Date.now() || unfinished.has(doc.id))
        ? [{ id: doc.id, startsAt: test.startsAt, subjectId: test.parentSubjectId }] : [];
    }).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    const ownedResults = results.docs.filter(doc => doc.data().parentId === uid)
      .map(doc => doc.data()).sort((a, b) => b.completedAt.localeCompare(a.completedAt));
    return NextResponse.json({ tests, results: ownedResults.map(publicAssessmentResult), performance: assessmentPerformance(ownedResults) },
    { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return NextResponse.json({ error: 'Unable to load assessments.' }, {
      status: error instanceof RequestAuthError || error instanceof TestEngineError ? error.status : 500,
    });
  }
}
