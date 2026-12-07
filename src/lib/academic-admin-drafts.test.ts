import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { scheduleSlots } from './academic-policy-v2';

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  commit: vi.fn(),
  batch: vi.fn(),
  verify: vi.fn(),
}));

vi.mock('@/firebase/admin-init', () => ({
  adminDb: {
    batch: mocks.batch,
    collection: (collection: string) => ({ doc: (id = 'audit') => `${collection}/${id}` }),
  },
}));
vi.mock('@/lib/server-auth', () => ({
  verifyRequester: mocks.verify,
  RequestAuthError: class extends Error {},
}));

import { POST as annualPlan } from '@/app/api/admin/schedule/annual-plan/route';
import { POST as importQuestions } from '@/app/api/admin/question-bank/import-v2/route';

const request = (path: string, input: unknown) => new NextRequest(`http://localhost/api/admin/${path}`, {
  method: 'POST', body: JSON.stringify(input),
});
const plan = {
  startYear: 2027, standard: 4, medium: 'MARATHI', parentSubjectId: 'subject',
  chapterIds: Array.from({ length: 10 }, (_, i) => `fixture-${i + 1}`),
  dates: scheduleSlots(2027).map(s => `${s.year}-${String(s.month).padStart(2, '0')}-0${s.monthlyTestNumber}T09:00`),
};
const questions = [{
  medium: 'MARATHI', chapterId: 'fixture-1', conceptId: 'fixture-concept',
  text: 'Question fixture', options: ['A', 'B', 'C', 'D'], correctIndex: 2,
  explanation: 'Fixture explanation', difficulty: 'EASY',
  sourceUrl: 'https://ebooks.ebalbharati.in/', sourcePage: 1,
}];

describe('academic admin drafts', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.verify.mockResolvedValue({ uid: 'academic-admin' });
    mocks.batch.mockReturnValue({ create: mocks.create, commit: mocks.commit });
  });

  it('previews an annual plan without writes and atomically saves the draft and audit', async () => {
    const preview = await annualPlan(request('schedule/annual-plan?preview=1', plan));
    expect((await preview.json()).draft.slots).toHaveLength(20);
    expect(mocks.batch).not.toHaveBeenCalled();
    expect((await annualPlan(request('schedule/annual-plan', plan))).status).toBe(201);
    expect(mocks.verify).toHaveBeenLastCalledWith(expect.any(NextRequest), true);
    expect(mocks.create).toHaveBeenCalledWith('academicAnnualPlansV2/SSC_2027_4_MARATHI_subject',
      expect.objectContaining({ status: 'DRAFT' }));
    expect(mocks.create).toHaveBeenCalledWith('adminAuditLogs/audit', expect.objectContaining({ actorUid: 'academic-admin' }));
    expect(mocks.commit).toHaveBeenCalledOnce();
  });

  it('previews questions without writes and reports a conflicting draft batch', async () => {
    const preview = await importQuestions(request('question-bank/import-v2', questions));
    expect((await preview.json()).count).toBe(1);
    expect(mocks.batch).not.toHaveBeenCalled();
    mocks.commit.mockRejectedValue({ code: 6 });
    expect((await importQuestions(request('question-bank/import-v2?commit=1', questions))).status).toBe(409);
    expect(mocks.create).toHaveBeenCalledWith(expect.stringMatching(/^academicQuestionsV2\//),
      expect.objectContaining({ status: 'DRAFT', correctIndex: 2 }));
    expect(mocks.commit).toHaveBeenCalledOnce();
  });
});
