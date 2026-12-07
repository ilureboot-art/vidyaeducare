import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { APPROVED_REWARD_POLICY } from './academic-policy-v2';
import { competitionId, competitionEntryId, loadEventVariants, rewardDigest } from './assessment-competition-v2';
import { previewTestSettlement, settleTestRewards } from './assessment-settlement-v2';
import { sweepAssessmentExpiry } from './assessment-finalization-v2';
import { previewPhase3Migration } from './phase3-migration-preview';

const context = vi.hoisted(() => ({ db: null as Firestore | null }));
vi.mock('@/firebase/admin-init', () => ({ get adminDb() { return context.db; } }));
vi.mock('@/lib/server-auth', () => ({
  verifyRequester: async () => ({ uid: 'fixture-finance-admin' }),
  RequestAuthError: class extends Error {},
}));
import { GET as previewMonth, POST as reviewMonth } from '@/app/api/admin/reward-eligibility/monthly-v2/route';

const enabled = process.env.RUN_PROFILE_RULES_EMULATOR === '1' && process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:9081';

describe.skipIf(!enabled)('Phase 3 named database transactions', () => {
  let app: ReturnType<typeof initializeApp>;
  let db: Firestore;

  beforeAll(() => {
    app = initializeApp({ projectId: 'demo-vidya-profile-rules' }, 'phase3-financial-tests');
    db = getFirestore(app, 'vidyaeducaredatabase');
    context.db = db;
  });
  afterAll(async () => { await db.terminate(); await deleteApp(app); });

  it('settles the server snapshot only once, rejects 80% and free scores, and extends AI once', async () => {
    const startsAt = new Date(Date.now() - 1_000_000).toISOString();
    const existingExpiry = new Date(Date.now() + 10_000_000);
    const eventId = competitionId('SSC', 2027, 4, 'synthetic-phase3-subject', 1);
    const target = ['phase3-test', 'phase3-test-en'];
    await Promise.all(target.flatMap((testId, index) => {
      const medium = index ? 'ENGLISH' : 'MARATHI';
      const planId = `phase3-plan-${medium}`;
      const plan = { status: 'PUBLISHED', board: 'SSC', startYear: 2027, standard: 4, medium,
        parentSubjectId: 'synthetic-phase3-subject', testIds: [testId], slots: [{ startsAt, durationSeconds: 900 }] };
      return [
        db.doc(`academicAnnualPlansV2/${planId}`).set(plan),
        db.doc(`academicCurriculumV2/${planId}`).set({ ...plan, status: 'VERIFIED' }),
        db.doc(`academicAssessmentsV2/${testId}`).set({ ...plan, planId, startsAt, competitionId: eventId,
          questions: Array.from({ length: 25 }, () => ({ status: 'VERIFIED', curriculumId: planId, medium })) }),
      ];
    }));
    expect((await previewTestSettlement(db, target[0])).blockers).toContain('Academic equivalence has not been approved for this event.');
    const variants = await db.runTransaction(tx => loadEventVariants(db, tx, target));
    const event = { scope: variants[0].scope, variants, policy: APPROVED_REWARD_POLICY,
      comparableDifficulty: true, comparableLearningOutcomes: true };
    await Promise.all([
      db.doc(`assessmentCompetitionEventsV2/${eventId}`).set(event),
      db.doc('wallets/phase3-owner').set({ balance: 100, reservedBalance: 50 }),
      db.doc('aiAccess/phase3-owner').set({ doubtSolverExpiresAt: existingExpiry, notesGeneratorExpiresAt: existingExpiry }),
      ...[25, 21, 20, 25].flatMap((score, index) => {
        const studentId = `phase3-student-${index}`;
        const medium = index === 1 ? 'ENGLISH' : 'MARATHI';
        const testId = index === 1 ? target[1] : target[0];
        const entry = { studentId, parentId: 'phase3-owner', testId, medium };
        return [
          db.doc(`assessmentCompetitionEntriesV2/${competitionEntryId(eventId, studentId)}`).set({
            ...entry, eventId, approvalRevision: rewardDigest(event),
          }),
          db.doc(`academicAttemptsV2/${rewardDigest([studentId, testId])}`).set({
            ...entry, competitionId: eventId,
            policy: { access: index === 3 ? 'FREE' : 'PAID', verifiedPaid: true },
            result: { ...entry, competitionId: eventId, rankingEligible: true, score, max: 25 },
          }),
        ];
      }),
    ]);
    const load = process.env.RUN_RELEASE_LOAD === '1' ? 1000 : 0;
    for (let i = 0; i < load; i += 200) {
      const batch = db.batch();
      for (let j = i; j < Math.min(i + 200, load); j++) {
        const studentId = `rank-load-${j}`;
        const testId = target[j % 2];
        const entry = { studentId, parentId: 'phase3-owner', testId, medium: j % 2 ? 'ENGLISH' : 'MARATHI' };
        batch.create(db.doc(`assessmentCompetitionEntriesV2/${competitionEntryId(eventId, studentId)}`), {
          ...entry, eventId, approvalRevision: rewardDigest(event),
        });
        batch.create(db.doc(`academicAttemptsV2/${rewardDigest([studentId, testId])}`), {
          ...entry, competitionId: eventId, policy: { access: 'PAID', verifiedPaid: true },
          result: { ...entry, competitionId: eventId, rankingEligible: true, score: 20, max: 25 },
        });
      }
      await batch.commit();
    }
    const rankingStart = performance.now();
    const preview = await previewTestSettlement(db, target[0]);
    expect(preview.scanned).toBe(load + 4);
    console.log('RANKING_BENCH', JSON.stringify({ entries: preview.scanned, elapsedMs: Math.round(performance.now() - rankingStart),
      rssMiB: Math.round(process.memoryUsage().rss / 1048576), failures: 0 }));
    expect(preview.blockers).toEqual([]);
    expect(preview.winners.map(winner => winner.amountPaise)).toEqual([25000, 20000]);
    expect(await previewTestSettlement(db, target[1])).toMatchObject({ poolId: preview.poolId, revision: preview.revision });
    const outcomes = await Promise.all(target.map(testId =>
      settleTestRewards(db, testId, 'fixture-admin', preview.revision!)));
    expect(outcomes.map(row => row.replayed).sort()).toEqual([false, true]);
    expect((await db.doc('wallets/phase3-owner').get()).data()).toEqual({ balance: 550, reservedBalance: 50 });
    const ai = (await db.doc('aiAccess/phase3-owner').get()).data();
    expect(ai?.doubtSolverExpiresAt.toMillis()).toBe(existingExpiry.getTime() + 60 * 86_400_000);
    expect(ai?.notesGeneratorExpiresAt.toMillis()).toBe(existingExpiry.getTime() + 60 * 86_400_000);
    expect((await db.collection('assessmentRewardGrantsV2').where('settlementId', '==', preview.poolId).get()).size).toBe(2);
  }, 60000);

  it('finalizes only saved answers without a browser and safely retries', async () => {
    const now = Date.now();
    await Promise.all([
      db.doc('academicAttemptsV2/phase3-due').set({
        studentId: 'phase3-due-student', testId: 'phase3-due-test', parentId: 'phase3-due-owner', standard: 4,
        startedAt: now - 900001, deadline: now - 1, scheduledAt: new Date(now - 900001).toISOString(),
        policy: { access: 'FREE', verifiedPaid: true },
        questions: Array.from({ length: 25 }, () => ({ correctIndex: 1 })),
        choices: [1, ...Array(24).fill(-1)],
      }),
      db.doc('assessmentExpiryQueueV2/phase3-due').set({ deadline: now - 1 }),
    ]);
    const results = await Promise.all([sweepAssessmentExpiry(db, now), sweepAssessmentExpiry(db, now)]);
    expect(results.reduce((count, row) => count + row.finalized, 0)).toBe(1);
    expect((await db.doc('academicResultsV2/phase3-due').get()).data()).toMatchObject({ score: 1, unanswered: 24, cashEligible: false });
    expect((await db.doc('assessmentExpiryQueueV2/phase3-due').get()).exists).toBe(false);
  }, 20000);

  it('previews legacy queue and duplicate UTR conflicts with zero writes', async () => {
    await Promise.all([
      db.doc('academicAttemptsV2/000-phase3-legacy').set({ deadline: 1 }),
      db.doc('transactions/phase3-utra').set({ type: 'deposit', referenceId: 'UTR-DEMO1' }),
      db.doc('transactions/phase3-utrb').set({ type: 'deposit', referenceId: ' utr-demo1 ' }),
    ]);
    const preview = await previewPhase3Migration(db);
    expect(preview.expiryQueue.proposed.length).toBeGreaterThanOrEqual(1);
    expect(preview.utr.duplicateGroups).toBe(1);
    expect((await db.doc('assessmentExpiryQueueV2/000-phase3-legacy').get()).exists).toBe(false);
    expect((await db.doc('paymentUtrClaims/UTR-DEMO1').get()).exists).toBe(false);
  }, 20000);
  it('records a monthly review revision once without crediting wallets', async () => {
    await db.doc('academicResultsV2/phase3-monthly').set({
      studentId: 'phase3-monthly-student', testId: 'phase3-monthly-test', standard: 4,
      scheduledAt: '2024-06-01T05:00:00.000Z', score: 21, max: 25, rank: 1,
      rankingEligible: true, access: 'PAID', verifiedPaid: true,
    });
    const url = 'http://localhost/api/admin/reward-eligibility/monthly-v2';
    const preview = await (await previewMonth(new NextRequest(`${url}?month=2024-06`))).json();
    expect(preview.standards[0].leadingCandidates).toEqual([]);
    const submit = () => reviewMonth(new NextRequest(url, {
      method: 'POST', body: JSON.stringify({ month: '2024-06', revision: preview.revision }),
    }));
    const results = await Promise.all([submit(), submit()]);
    for (const result of results) {
      expect(result.status).toBe(200);
      expect(await result.json()).toMatchObject({ state: 'REVIEW_ONLY', automaticSettlement: false });
    }
    expect((await db.collection('assessmentMonthlyReviewsV2').get()).size).toBe(1);
    expect((await db.doc('wallets/phase3-monthly-student').get()).exists).toBe(false);
  }, 20000);

});
