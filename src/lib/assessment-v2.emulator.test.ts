import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

const { context } = vi.hoisted(() => ({ context: { db: null as Firestore | null, uid: 'assessment-parent' } }));
vi.mock('@/firebase/admin-init', () => ({ get adminDb() { return context.db; } }));
vi.mock('@/lib/server-auth', () => ({
  verifyRequester: async () => ({ uid: context.uid }),
  RequestAuthError: class extends Error { constructor(message: string, public status: number) { super(message); } },
}));
import { POST } from '@/app/api/mock-test/v2/route';

const enabled = process.env.RUN_PROFILE_RULES_EMULATOR === '1' && process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:9081';

describe.skipIf(!enabled)('V2 assessment transaction in the Firestore emulator', () => {
  let app: ReturnType<typeof initializeApp>;
  let db: Firestore;
  const invoke = (testId: string, action: string, choices?: number[]) =>
    POST(new NextRequest('http://localhost/api/mock-test/v2', {
      method: 'POST', body: JSON.stringify({ studentId: 'assessment-student', testId, action, choices }),
    }));

  beforeAll(async () => {
    app = initializeApp({ projectId: 'demo-vidya-profile-rules' }, 'assessment-v2-test');
    db = getFirestore(app, 'vidyaeducaredatabase');
    context.db = db;
    const fixture = {
      startsAt: new Date(Date.now() - 10_000).toISOString(), standard: 4, medium: 'MARATHI',
      planId: 'test-plan', parentSubjectId: 'test-subject', status: 'PUBLISHED',
      questions: Array.from({ length: 25 }, () => ({ text: 'Fixture', options: ['A', 'B', 'C', 'D'], correctIndex: 1 })),
    };
    await Promise.all([
      db.doc('students/assessment-student').set({ parentId: context.uid, academic: { board: 'SSC', standard: '4th', medium: 'MARATHI' } }),
      db.doc('users/assessment-parent').set({ status: 'Active' }),
      db.doc('academicAssessmentsV2/free-fixture').set({ ...fixture, languageCode: 'mr' }),
      db.doc('academicAssessmentsV2/paid-fixture').set({ ...fixture, languageCode: null }),
    ]);
  }, 20000);

  afterAll(async () => { await db.terminate(); await deleteApp(app); });

  it('rejects a paid start without proof, conceals keys and finalizes a free attempt once', async () => {
    expect((await invoke('paid-fixture', 'start')).status).toBe(403);
    await db.doc('transactions/assessment-order').set({
      user: context.uid, type: 'Purchase', status: 'Completed', amount: -500, finalPrice: 500,
    });
    await db.doc('studentEntitlements/assessment-student').set({
      parentId: context.uid, status: 'ACTIVE', accessType: 'PAID_SUBSCRIPTION',
      productId: 'fixture', purchaseTransactionId: 'assessment-order',
      startsAt: new Date(Date.now() - 10000).toISOString(), expiresAt: new Date(Date.now() + 900000).toISOString(),
    });
    const start = await (await invoke('free-fixture', 'start')).json();
    expect(start.questions).toHaveLength(25);
    expect(start.questions[0]).toEqual({ text: 'Fixture', options: ['A', 'B', 'C', 'D'] });
    const responses = await Promise.all([invoke('free-fixture', 'submit', Array(25).fill(1)), invoke('free-fixture', 'submit', Array(25).fill(1))]);
    for (const response of responses) {
      expect(response.status).toBe(200);
      expect((await response.json()).result).toMatchObject({ score: 25, rankingEligible: false, cashEligible: false });
    }
    expect((await db.collection('academicResultsV2').where('studentId', '==', 'assessment-student').get()).size).toBe(1);
  }, 20000);
  it('ignores a replacement answer payload received after the server deadline', async () => {
    const test = (await db.doc('academicAssessmentsV2/free-fixture').get()).data();
    await db.doc('academicAssessmentsV2/late-fixture').set({ ...test, startsAt: new Date(Date.now() - 1000).toISOString() });
    expect((await invoke('late-fixture', 'start')).status).toBe(200);
    expect((await invoke('late-fixture', 'save', [1, ...Array(24).fill(-1)])).status).toBe(200);
    const [attempt] = (await db.collection('academicAttemptsV2').where('testId', '==', 'late-fixture').get()).docs;
    await attempt.ref.update({ deadline: Date.now() - 1 });
    const result = await (await invoke('late-fixture', 'submit', Array(25).fill(1))).json();
    expect(result.result).toMatchObject({ score: 1, unanswered: 24 });
    expect(result.result).not.toHaveProperty('responses');
  }, 20000);

});
