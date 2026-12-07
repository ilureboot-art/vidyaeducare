import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { NextRequest } from 'next/server';
const context = vi.hoisted(() => ({ db: null as Firestore | null, uid: 'p4-admin', allow: true }));
vi.mock('@/firebase/admin-init', () => ({ get adminDb() { return context.db; } }));
vi.mock('@/lib/server-auth', () => {
  class RequestAuthError extends Error { constructor(message: string, public status: number) { super(message); } }
  return { RequestAuthError, verifyRequester: async (_request: NextRequest, admin?: boolean) => {
    if (admin && !context.allow) throw new RequestAuthError('Forbidden', 403);
    return { uid: context.uid };
  } };
});
import { POST as quiz } from '@/app/api/quiz-clash/route';
import { POST as expiry } from '@/app/api/admin/schedule/expiry-backfill/route';
import { POST as utr } from '@/app/api/admin/payments/utr-migration/route';
import { GET as performance } from '@/app/api/admin/schedule/performance-v2/route';
import { POST as monthly } from '@/app/api/admin/reward-eligibility/monthly-settle-v2/route';
import { POST as scheduler } from '@/app/api/internal/assessment-expiry/route';
import { settleMonthlyReview } from './monthly-settlement-v2';

const enabled = process.env.RUN_PROFILE_RULES_EMULATOR === '1' && process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:9081';
const request = (body: object) => new NextRequest('http://localhost/api', { method: 'POST', body: JSON.stringify(body) });

describe.skipIf(!enabled)('phase 4 isolated release gates', () => {
  let app: ReturnType<typeof initializeApp>;
  let db: Firestore;
  beforeAll(() => {
    app = initializeApp({ projectId: 'demo-vidya-phase4' }, 'phase4-tests');
    db = getFirestore(app, 'vidyaeducaredatabase');
    context.db = db;
  });
  afterAll(async () => { await db.terminate(); await deleteApp(app); });

  it('scores only server choices, rejects the wrong owner and deduplicates submissions', async () => {
    context.uid = 'p4-student-owner';
    const call = (body: object) => quiz(request({ tournamentId: 'p4-quiz', studentId: 'p4-student', ...body }));
    await Promise.all([
      db.doc('users/p4-student-owner').set({ status: 'Active' }),
      db.doc('students/p4-student').set({ parentId: context.uid, academic: { board: 'SSC', standard: '4th' } }),
      db.doc('quizClashTournaments/p4-quiz').set({
        scoringVersion: 2, title: 'Synthetic quiz', startTime: new Date(Date.now() - 1000).toISOString(),
        endTime: new Date(Date.now() + 90000).toISOString(), type: 'Practice',
        board: 'SSC', standard: '4th', questionCount: 1, status: 'live', registeredUsers: [],
      }),
      db.doc('quizClashPrivateSets/p4-quiz').set({ board: 'SSC', standard: '4th', questions: [{
        id: 'q1', text: { en: 'Fixture', mr: 'चाचणी' }, options: { en: ['A', 'B'], mr: ['अ', 'ब'] },
        correctAnswer: { en: 'B', mr: 'ब' },
      }] }),
    ]);
    expect((await call({ action: 'join' })).status).toBe(200);
    const start = await (await call({ action: 'start' })).json();
    expect(start.question.id).toBe('q1');
    expect(start.question).not.toHaveProperty('correctAnswer');
    const responses = await Promise.all([0, 0].map(optionIndex => call({
      action: 'answer', questionId: 'q1', revision: start.revision, optionIndex, score: 50,
    })));
    for (const response of responses) expect(await response.json()).toMatchObject({ status: 'FINISHED', score: 0 });
    expect((await db.collection('quizClashResults').where('tournamentId', '==', 'p4-quiz').get()).size).toBe(1);
    context.uid = 'p4-other';
    expect((await call({ action: 'start' })).status).toBe(403);
    context.uid = 'p4-admin';
  }, 20000);

  it('detects missing expiry entries and keeps indexed backfills emulator-gated', async () => {
    const start = Date.now() - 900_010;
    await db.doc('academicAttemptsV2/p4-legacy').set({
      studentId: 'p4-legacy-student', parentId: 'p4-owner', scheduledAt: new Date(start).toISOString(),
      startedAt: start, deadline: start + 900_000, policy: { access: 'FREE' },
      questions: Array.from({ length: 25 }, () => ({ correctIndex: 0 })), choices: Array(25).fill(-1),
    });
    await db.doc('transactions/p4-deposit1').set({ type: 'deposit', amount: 50, user: 'owner', referenceId: 'P4-DEMO1' });
    await db.doc('transactions/p4-deposit2').set({ type: 'deposit', amount: 50, user: 'owner', referenceId: ' p4-demo1 ' });
    const preview = await (await expiry(request({ action: 'preview' }))).json();
    expect(preview.candidates[0].attemptId).toBe('p4-legacy');
    expect((await expiry(request({ action: 'apply', revision: preview.revision }))).status).toBe(403);
    expect((await monthly(request({}))).status).toBe(403);
    expect((await scheduler(request({}))).status).toBe(404);
    const report = await (await utr(request({ action: 'preview' }))).json();
    expect(report.blockers).toEqual(expect.arrayContaining([expect.objectContaining({ reason: 'DUPLICATE_LEGACY_REFERENCE' })]));
    vi.stubEnv('ENABLE_V2_MIGRATIONS_EMULATOR', '1');
    try {
      expect((await utr(request({ action: 'apply', previewHash: report.previewHash }))).status).toBe(409);
      expect((await expiry(request({ action: 'apply', revision: preview.revision }))).status).toBe(200);
      expect((await expiry(request({ action: 'apply', revision: preview.revision }))).status).toBe(409);
    } finally { vi.unstubAllEnvs(); }
    expect((await db.doc('assessmentExpiryQueueV2/p4-legacy').get()).data()?.deadline).toBe(start + 900_000);
    expect((await db.collection('paymentUtrClaims').get()).empty).toBe(true);
    await db.doc('transactions/p4-deposit2').delete();
    vi.stubEnv('ENABLE_V2_MIGRATIONS_EMULATOR', '1');
    try {
      const clean = await (await utr(request({ action: 'preview' }))).json();
      expect(clean.blockers).toEqual([]);
      expect((await utr(request({ action: 'apply', previewHash: clean.previewHash }))).status).toBe(200);
      expect((await utr(request({ action: 'apply', previewHash: clean.previewHash }))).status).toBe(200);
    } finally { vi.unstubAllEnvs(); }
    expect((await db.collection('paymentUtrClaims').get()).size).toBe(1);
    context.allow = false;
    expect((await performance(new NextRequest('http://localhost/api?format=csv'))).status).toBe(403);
    context.allow = true;
  }, 20000);

  it('credits a reviewed monthly winner once and issues non-paid MockArena access', async () => {
    const revision = 'a'.repeat(64);
    await Promise.all([
      db.doc('students/p4-winner').set({ parentId: 'p4-winner-owner' }),
      db.doc('wallets/p4-winner-owner').set({ balance: 100, reservedBalance: 25 }),
      db.doc(`assessmentMonthlyReviewsV2/2025-11_${revision}`).set({
        month: '2025-11', revision, state: 'REVIEW_ONLY',
        standards: [{ standard: 4, leadingCandidates: [{ studentId: 'p4-winner', score: 21, max: 25 }] }],
      }),
    ]);
    const rows = await Promise.all([1, 2].map(() => settleMonthlyReview(db, '2025-11', 4, revision, 'p4-admin')));
    expect(rows.map(row => row.replayed).sort()).toEqual([false, true]);
    expect((await db.doc('wallets/p4-winner-owner').get()).data()).toEqual({ balance: 2100, reservedBalance: 25 });
    expect((await db.doc('assessmentMonthlyAccessV2/p4-winner').get()).data()?.verifiedPaid).toBe(false);
  }, 20000);
});
