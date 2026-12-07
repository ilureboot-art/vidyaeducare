import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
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
    const plan = { status: 'PUBLISHED', board: 'SSC', startYear: 2027, standard: 4,
      medium: 'MARATHI', parentSubjectId: 'synthetic-phase3-subject', testIds: ['phase3-test'] };
    await Promise.all([
      db.doc('academicAnnualPlansV2/phase3-plan').set(plan),
      db.doc('academicAssessmentsV2/phase3-test').set({ ...plan, planId: 'phase3-plan', startsAt }),
      db.doc('wallets/phase3-owner').set({ balance: 100, reservedBalance: 50 }),
      db.doc('aiAccess/phase3-owner').set({ doubtSolverExpiresAt: existingExpiry, notesGeneratorExpiresAt: existingExpiry }),
      ...[25, 21, 20, 25].map((score, index) => {
        const studentId = `phase3-student-${index}`;
        return db.doc(`academicAttemptsV2/${studentId}`).set({
          studentId, parentId: 'phase3-owner', testId: 'phase3-test',
          policy: { access: index === 3 ? 'FREE' : 'PAID', verifiedPaid: true },
          result: { studentId, parentId: 'phase3-owner', testId: 'phase3-test',
            rankingEligible: true, score, max: 25 },
        });
      }),
    ]);
    const preview = await previewTestSettlement(db, 'phase3-test');
    expect(preview.blockers).toEqual([]);
    expect(preview.winners.map(winner => winner.amountPaise)).toEqual([25000, 20000]);
    await db.doc('academicAnnualPlansV2/phase3-other-medium').set({ ...plan, medium: 'ENGLISH', parentSubjectId: 'different-catalogue-id' });
    expect((await previewTestSettlement(db, 'phase3-test')).blockers).toContain(
      'Another medium or matching subject plan exists for this standard and year. Review is required.',
    );
    await db.doc('academicAnnualPlansV2/phase3-other-medium').delete();
    const outcomes = await Promise.all(Array.from({ length: 2 }, () =>
      settleTestRewards(db, 'phase3-test', 'fixture-admin', preview.revision!)));
    expect(outcomes.map(row => row.replayed).sort()).toEqual([false, true]);
    expect((await db.doc('wallets/phase3-owner').get()).data()).toEqual({ balance: 550, reservedBalance: 50 });
    const ai = (await db.doc('aiAccess/phase3-owner').get()).data();
    expect(ai?.doubtSolverExpiresAt.toMillis()).toBe(existingExpiry.getTime() + 60 * 86_400_000);
    expect(ai?.notesGeneratorExpiresAt.toMillis()).toBe(existingExpiry.getTime() + 60 * 86_400_000);
    expect((await db.collection('assessmentRewardGrantsV2').where('testId', '==', 'phase3-test').get()).size).toBe(2);
  }, 20000);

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
      db.doc('academicAttemptsV2/phase3-legacy').set({ deadline: 1 }),
      db.doc('transactions/phase3-utra').set({ type: 'deposit', referenceId: 'UTR-DEMO1' }),
      db.doc('transactions/phase3-utrb').set({ type: 'deposit', referenceId: ' utr-demo1 ' }),
    ]);
    const preview = await previewPhase3Migration(db);
    expect(preview.expiryQueue.proposed.length).toBeGreaterThanOrEqual(1);
    expect(preview.utr.duplicateGroups).toBe(1);
    expect((await db.doc('assessmentExpiryQueueV2/phase3-legacy').get()).exists).toBe(false);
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
