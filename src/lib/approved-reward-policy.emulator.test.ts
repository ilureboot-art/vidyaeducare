import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { NextRequest } from 'next/server';
import { academicSlotDates, scheduleSlots, APPROVED_REWARD_POLICY } from './academic-policy-v2';
import { approveEvent, rewardDigest } from './assessment-competition-v2';
import { approvedMonthlyRanking, freezeMonthlyRequirements } from './monthly-participation-v2';
import { settleMonthlyReview } from './monthly-settlement-v2';

const context = vi.hoisted(() => ({ db: null as Firestore | null, uid: 'policy-owner-a' }));
vi.mock('@/firebase/admin-init', () => ({ get adminDb() { return context.db; } }));
vi.mock('@/lib/server-auth', () => ({
  verifyRequester: async () => ({ uid: context.uid }),
  RequestAuthError: class extends Error {},
}));
import { POST as attempt } from '@/app/api/mock-test/v2/route';

const enabled = process.env.RUN_PROFILE_RULES_EMULATOR === '1' &&
  process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:9081';

describe.skipIf(!enabled)('approved rewards in named Firestore', () => {
  let app: ReturnType<typeof initializeApp>;
  let db: Firestore;
  const year = 2024;
  const slots = academicSlotDates(year, scheduleSlots(year).map(slot =>
    `${slot.year}-${String(slot.month).padStart(2, '0')}-0${slot.monthlyTestNumber}T09:00`));
  beforeAll(() => {
    app = initializeApp({ projectId: 'demo-vidya-approved-reward' }, 'approved-reward-tests');
    db = getFirestore(app, 'vidyaeducaredatabase');
    context.db = db;
  });
  afterAll(async () => { await db.terminate(); await deleteApp(app); });

  const addPlan = async (medium: string, standard: number, subject: string, schedule = slots) => {
    const planId = `${subject}-${medium}`;
    const testIds = schedule.map((_, i) => `${planId}-${i + 1}`);
    const scope = { status: 'PUBLISHED', board: 'SSC', startYear: year, standard, medium, parentSubjectId: subject };
    const batch = db.batch();
    batch.set(db.doc(`academicAnnualPlansV2/${planId}`), { ...scope, testIds, slots: schedule });
    batch.set(db.doc(`academicCurriculumV2/${planId}`), { ...scope, status: 'VERIFIED' });
    schedule.forEach((slot, i) => batch.set(db.doc(`academicAssessmentsV2/${testIds[i]}`), {
      ...scope, planId, startsAt: slot.startsAt, languageCode: null,
      questions: Array.from({ length: 25 }, () => ({ status: 'VERIFIED', medium, curriculumId: planId,
        text: 'Synthetic question', options: ['A', 'B', 'C', 'D'], correctIndex: 0 })),
    }));
    await batch.commit();
    return testIds;
  };

  const addStudent = async (student: string, medium: string, standard: number) => {
    const parentId = `policy-owner-${student}`;
    const purchase = `payment-${student}`;
    await Promise.all([
      db.doc(`students/${student}`).set({ parentId, academic: { board: 'SSC', standard: `${standard}th`, medium }, createdAt: '2024-04-01T00:00:00.000Z' }),
      db.doc(`users/${parentId}`).set({ status: 'Active' }),
      db.doc(`wallets/${parentId}`).set({ balance: 100, reservedBalance: 50 }),
      db.doc(`transactions/${purchase}`).set({ user: parentId, type: 'Purchase', status: 'Completed', amount: -500, finalPrice: 500 }),
      db.doc(`studentEntitlements/${student}`).set({ parentId, productId: 'fixture', purchaseTransactionId: purchase, status: 'ACTIVE',
        accessType: 'PAID_SUBSCRIPTION', startsAt: '2024-04-01T00:00:00.000Z', expiresAt: '2099-01-01T00:00:00.000Z' }),
    ]);
    return parentId;
  };

  it('requires all published tests, ranks by total duration and settles one student across mediums', async () => {
    const [marathi, english] = await Promise.all([addPlan('MARATHI', 4, 'science'), addPlan('ENGLISH', 4, 'science')]);
    const approvalClock = Date.parse('2024-05-20T00:00:00Z');
    await expect(approveEvent(db, 'admin', [marathi[0]], 'Reviewed two comparable language versions.', approvalClock))
      .rejects.toThrow('missing');
    const events: { eventId: string }[] = [];
    for (let i = 0; i < 2; i++) events.push(await approveEvent(db, 'admin', [marathi[i], english[i]],
      'Synthetic equivalence evidence for paired variants.', approvalClock));
    const [parentA, parentB, parentC] = await Promise.all([
      addStudent('a', 'MARATHI', 4), addStudent('b', 'ENGLISH', 4), addStudent('c', 'MARATHI', 4),
    ]);
    await freezeMonthlyRequirements(db, '2024-06', 4, 'admin', approvalClock);
    const record = (student: string, parentId: string, medium: string, testId: string, i: number, score: number, durationMs: number) =>
      db.doc(`academicResultsV2/${rewardDigest([student, testId])}`).set({
        testId, parentId, studentId: student, medium, access: 'PAID', verifiedPaid: true, rankingEligible: true,
        score, max: 25, durationMs, rewardPolicy: APPROVED_REWARD_POLICY, accessPolicyVersion: 0,
        competitionId: events[i].eventId, scheduledAt: slots[i].startsAt,
      });
    await Promise.all([
      record('a', parentA, 'MARATHI', marathi[0], 0, 25, 400_000),
      record('a', parentA, 'MARATHI', marathi[1], 1, 17, 300_000),
      record('b', parentB, 'ENGLISH', english[0], 0, 24, 300_000),
      record('b', parentB, 'ENGLISH', english[1], 1, 18, 300_000),
      record('c', parentC, 'MARATHI', marathi[0], 0, 25, 100_000),
    ]);
    const preview = await db.runTransaction(tx => approvedMonthlyRanking(db, tx, '2024-06'));
    const group = preview.standards[0];
    expect(group.blockers).toEqual([]);
    expect(group.leadingCandidates).toEqual([{ studentId: 'b', score: 42, max: 50, durationMs: 600_000 }]);
    expect(group.participants.find(row => row.studentId === 'c')).toMatchObject({
      requiredCount: 2, completedCount: 1, reason: 'MISSED_REQUIRED_TESTS', missingTestIds: [marathi[1]],
    });
    await db.doc(`assessmentMonthlyReviewsV2/2024-06_${preview.revision}`).set({ ...preview, state: 'REVIEW_ONLY' });
    const payouts = await Promise.all([1, 2].map(() => settleMonthlyReview(db, '2024-06', 4, preview.revision, 'finance')));
    expect(payouts.map(row => row.replayed).sort()).toEqual([false, true]);
    expect((await db.doc(`wallets/${parentB}`).get()).data()).toEqual({ balance: 2100, reservedBalance: 50 });
    const access = (await db.doc('assessmentMonthlyAccessV2/b').get()).data();
    expect(access?.verifiedPaid).toBe(false);
    expect(Date.parse(access?.expiresAt) - Date.parse(access?.startsAt)).toBe(30 * 86_400_000);
  }, 40000);

  it('locks a student to one variant even if their current medium changes', async () => {
    const past = new Date(Date.now() - 15_000).toISOString();
    const live = [{ ...slots[0], startsAt: past }, ...slots.slice(1)];
    const [marathi, english] = await Promise.all([addPlan('MARATHI', 5, 'maths-live', live), addPlan('ENGLISH', 5, 'maths-live', live)]);
    await approveEvent(db, 'admin', [marathi[0], english[0]], 'Reviewed synthetic equivalent variants.', Date.parse(past) - 2000);
    context.uid = await addStudent('live', 'MARATHI', 5);
    const open = (testId: string) => attempt(new NextRequest('http://localhost/api/mock-test/v2', {
      method: 'POST', body: JSON.stringify({ action: 'start', studentId: 'live', testId }),
    }));
    expect((await open(marathi[0])).status).toBe(200);
    await db.doc('students/live').update({ 'academic.medium': 'ENGLISH' });
    expect((await open(english[0])).status).toBe(409);
  }, 30000);
});
