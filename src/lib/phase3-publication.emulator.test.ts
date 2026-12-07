import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { NextRequest } from 'next/server';
import { academicSlotDates, scheduleSlots } from './academic-policy-v2';

const context = vi.hoisted(() => ({ db: null as Firestore | null, allow: false }));
vi.mock('@/firebase/admin-init', () => ({ get adminDb() { return context.db; } }));
vi.mock('@/lib/server-auth', () => {
  class RequestAuthError extends Error { constructor(message: string, public status: number) { super(message); } }
  return {
    RequestAuthError,
    verifyRequester: async (_request: NextRequest, requireAdmin: boolean) => {
      if (!context.allow && requireAdmin) throw new RequestAuthError('Fixture denies academic access.', 403);
      return { uid: 'fixture-academic-admin' };
    },
  };
});
import { POST } from '@/app/api/admin/schedule/publish-v2/route';

const enabled = process.env.RUN_PROFILE_RULES_EMULATOR === '1' && process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:9081';

describe.skipIf(!enabled)('V2 annual publication on named Firestore database', () => {
  let app: ReturnType<typeof initializeApp>;
  let db: Firestore;
  const planId = 'synthetic-annual-plan';
  const year = new Date().getUTCFullYear() + 2;
  const chapters = Array.from({ length: 20 }, (_, i) => `synthetic-chapter-${i + 1}`);
  const dates = academicSlotDates(year, scheduleSlots(year).map(slot =>
    `${slot.year}-${String(slot.month).padStart(2, '0')}-0${slot.monthlyTestNumber}T09:00`));
  const ids = chapters.map((_, slot) => Array.from({ length: 25 }, (_, i) =>
    (slot * 25 + i + 10000).toString(16).padStart(64, '0')));
  const questionRef = (id: string) => db.doc(`academicQuestionsV2/${id}`);
  const call = (questionIds: string[][]) => POST(new NextRequest('http://localhost/api/admin/schedule/publish-v2', {
    method: 'POST', body: JSON.stringify({ planId, questionIds }),
  }));

  beforeAll(async () => {
    app = initializeApp({ projectId: 'demo-vidya-profile-rules' }, 'phase3-publication-tests');
    db = getFirestore(app, 'vidyaeducaredatabase');
    context.db = db;
    const plan = { board: 'SSC', startYear: year, standard: 4, medium: 'MARATHI' };
    const batch = db.batch();
    batch.create(db.doc(`academicAnnualPlansV2/${planId}`), { ...plan, status: 'DRAFT', parentSubjectId: 'synthetic-subject',
      slots: dates.map((slot, index) => ({ ...slot, chapterIds: [chapters[index]] })) });
    batch.create(db.doc(`academicCurriculumV2/${planId}`), { ...plan, status: 'VERIFIED', sourceUrl: 'https://example.invalid/synthetic',
      chapterIds: chapters });
    await batch.commit();
    const questions = db.batch();
    ids.forEach((slot, index) => slot.forEach(id => questions.create(questionRef(id), {
      status: 'VERIFIED', verifiedBy: 'fixture', curriculumId: planId, medium: 'MARATHI', chapterId: chapters[index],
      sourceUrl: 'https://example.invalid/synthetic', options: ['A', 'B', 'C', 'D'], correctIndex: 1, text: `Synthetic question ${id}`,
    })));
    await questions.commit();
  }, 30000);

  afterAll(async () => { await db.terminate(); await deleteApp(app); });

  it('denies unauthorized and incompatible data, then publishes 500 distinct immutable question snapshots', async () => {
    expect((await call(ids)).status).toBe(403);
    context.allow = true;
    expect((await call(ids.slice(1))).status).toBe(400);
    const duplicate = ids.map(row => [...row]);
    duplicate[1][0] = duplicate[0][0];
    expect((await call(duplicate)).status).toBe(400);
    const first = questionRef(ids[0][0]);
    await first.update({ status: 'DRAFT' });
    expect((await call(ids)).status).toBe(409);
    await first.update({ status: 'VERIFIED', medium: 'ENGLISH' });
    expect((await call(ids)).status).toBe(409);
    await first.update({ medium: 'MARATHI', chapterId: chapters[1] });
    expect((await call(ids)).status).toBe(409);
    await first.update({ chapterId: chapters[0] });
    const response = await call(ids);
    expect(response.status).toBe(201);
    const { tests } = await response.json();
    expect(tests).toHaveLength(20);
    await first.update({ correctIndex: 3 });
    const published = await db.getAll(...tests.map((id: string) => db.doc(`academicAssessmentsV2/${id}`)));
    expect(published.every(test => test.data()?.questions.length === 25)).toBe(true);
    expect(new Set(published.flatMap(test => test.data()?.questions.map((q: { id: string }) => q.id))).size).toBe(500);
    expect(published[0].data()?.questions[0].correctIndex).toBe(1);
    expect((await call(ids)).status).toBe(409);
  }, 60000);
});
