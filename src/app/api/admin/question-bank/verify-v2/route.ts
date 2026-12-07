import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/firebase/admin-init';
import { verifyRequester, RequestAuthError } from '@/lib/server-auth';
import { validId, TestEngineError } from '@/lib/server-test-engine';

export async function POST(request: NextRequest) {
  try {
    const { uid } = await verifyRequester(request, true);
    const { questionId, curriculumId } = await request.json();
    if (!/^[a-f0-9]{64}$/.test(validId(questionId))) throw new TestEngineError('Invalid question ID.');
    const curriculum = adminDb.doc(`academicCurriculumV2/${validId(curriculumId)}`);
    const question = adminDb.doc(`academicQuestionsV2/${questionId}`);
    await adminDb.runTransaction(async tx => {
      const [source, draft] = await tx.getAll(curriculum, question);
      const parent = source.data();
      const row = draft.data();
      if (!row || row.status !== 'DRAFT' || parent?.status !== 'VERIFIED' ||
          row.medium !== parent.medium || !parent.chapterIds?.includes(row.chapterId)) {
        throw new TestEngineError('A draft question and matching verified curriculum are required.', 409);
      }
      const verifiedAt = new Date().toISOString();
      tx.update(question, { status: 'VERIFIED', verifiedBy: uid, verifiedAt, curriculumId });
      tx.create(adminDb.collection('adminAuditLogs').doc(), {
        action: 'ACADEMIC_QUESTION_VERIFIED', actorUid: uid, questionId, curriculumId, createdAt: verifiedAt,
      });
    });
    return NextResponse.json({ status: 'VERIFIED' });
  } catch (error) {
    return NextResponse.json({ error: error instanceof TestEngineError || error instanceof RequestAuthError
      ? error.message : 'Unable to verify question.' }, {
      status: error instanceof TestEngineError || error instanceof RequestAuthError ? error.status : 400,
    });
  }
}
