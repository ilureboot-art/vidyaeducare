import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/firebase/admin-init';
import { verifyRequester, RequestAuthError } from '@/lib/server-auth';
import { validId, TestEngineError } from '@/lib/server-test-engine';
import { APPROVED_REWARD_POLICY } from '@/lib/academic-policy-v2';
import { competitionId } from '@/lib/assessment-competition-v2';
import { validateAnnualQuestionIds } from '@/lib/assessment-v2';

export async function POST(request: NextRequest) {
  try {
    const { uid } = await verifyRequester(request, true);
    const input = await request.text();
    if (input.length > 45000) throw new TestEngineError('Request too large.', 413);
    const body = JSON.parse(input);
    const planId = validId(body.planId);
    const ids = validateAnnualQuestionIds(body.questionIds);
    const tests = await adminDb.runTransaction(async tx => {
      const planRef = adminDb.doc(`academicAnnualPlansV2/${planId}`);
      const plan = (await tx.get(planRef)).data();
      if (!plan || plan.status !== 'DRAFT' || plan.slots?.length !== 20 ||
          plan.slots.some((slot: { startsAt: string; durationSeconds: number }) =>
            slot.durationSeconds !== 900 || !(Date.parse(slot.startsAt) > Date.now()))) {
        throw new TestEngineError('A future 20-slot draft is required.', 409);
      }
      const subject = (await tx.get(adminDb.doc(`academicCurriculumV2/${planId}`))).data();
      if (!subject || subject.status !== 'VERIFIED' || subject.board !== plan.board ||
          subject.standard !== plan.standard || subject.medium !== plan.medium ||
          subject.startYear !== plan.startYear || !subject.sourceUrl || !Array.isArray(subject.chapterIds)) {
        throw new TestEngineError('Verified official curriculum is required.', 409);
      }
      const rows = await tx.getAll(...ids.flat().map(id => adminDb.doc(`academicQuestionsV2/${id}`)));
      const testIds = ids.map((slot, index) => {
        const allocation = plan.slots[index];
        const questions = slot.map((id, offset) => {
          const row = rows[index * 25 + offset].data();
          if (!row || row.status !== 'VERIFIED' || !row.verifiedBy || row.curriculumId !== planId || row.medium !== plan.medium ||
              !allocation.chapterIds.includes(row.chapterId) || !subject.chapterIds.includes(row.chapterId) ||
              !row.sourceUrl || !Number.isInteger(row.correctIndex) || row.correctIndex < 0 || row.correctIndex > 3 ||
              !Array.isArray(row.options) || row.options.length !== 4) {
            throw new TestEngineError(`Slot ${index + 1} contains an unverified or incompatible question.`, 409);
          }
          return { ...row, id };
        });
        const id = createHash('sha256').update(JSON.stringify([planId, index + 1])).digest('hex');
        tx.create(adminDb.doc(`academicAssessmentsV2/${id}`), {
          status: 'PUBLISHED', planId, startsAt: allocation.startsAt,
          competitionId: competitionId(plan.board, plan.startYear, plan.standard, plan.parentSubjectId, index + 1),
          rewardPolicy: APPROVED_REWARD_POLICY,
          standard: plan.standard, medium: plan.medium, parentSubjectId: plan.parentSubjectId,
          languageCode: subject.languageCode ?? null, questions, publishedBy: uid,
        });
        return id;
      });
      tx.update(planRef, { status: 'PUBLISHED', testIds: testIds, publishedBy: uid });
      tx.create(adminDb.collection('adminAuditLogs').doc(), {
        action: 'ACADEMIC_ASSESSMENTS_PUBLISHED', actorUid: uid, planId, createdAt: new Date().toISOString(),
      });
      return testIds;
    });
    return NextResponse.json({ tests }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Publication failed.' }, {
      status: error instanceof RequestAuthError || error instanceof TestEngineError ? error.status : 400,
    });
  }
}
