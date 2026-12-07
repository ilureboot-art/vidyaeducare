import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/firebase/admin-init';
import { verifyRequester, RequestAuthError } from '@/lib/server-auth';
import { validId, TestEngineError } from '@/lib/server-test-engine';
import { ACADEMIC_MEDIA } from '@/lib/academic-policy-v2';

export async function POST(request: NextRequest) {
  try {
    const { uid } = await verifyRequester(request, true);
    const { planId, sourceUrl, languageCode, chapterIds, confirmedOfficialSource } = await request.json();
    const source = new URL(sourceUrl);
    if (confirmedOfficialSource !== true || source.protocol !== 'https:' || source.username || source.password ||
        !/(^|\.)(ebalbharati|balbharati)\.in$/.test(source.hostname) ||
        !Array.isArray(chapterIds) || chapterIds.length < 1 || chapterIds.length > 40 ||
        ![null, 'mr', 'hi', 'en'].includes(languageCode)) {
      throw new TestEngineError('Provide a confirmed official source, subject language and chapter IDs.');
    }
    const chapters = chapterIds.map(validId);
    if (new Set(chapters).size !== chapters.length) throw new TestEngineError('Chapter IDs must be unique.');
    const planRef = adminDb.doc(`academicAnnualPlansV2/${validId(planId)}`);
    await adminDb.runTransaction(async tx => {
      const plan = (await tx.get(planRef)).data();
      if (plan?.status !== 'DRAFT' || plan.board !== 'SSC' || !ACADEMIC_MEDIA.includes(plan.medium) ||
          !plan.slots.every((slot: { chapterIds: string[] }) => slot.chapterIds.every(id => chapters.includes(id)))) {
        throw new TestEngineError('Curriculum does not cover the draft plan.', 409);
      }
      const verifiedAt = new Date().toISOString();
      tx.create(adminDb.doc(`academicCurriculumV2/${planRef.id}`), {
        status: 'VERIFIED', sourceUrl: source.href, languageCode, chapterIds: chapters, verifiedBy: uid, verifiedAt,
        board: plan.board, medium: plan.medium, standard: plan.standard, startYear: plan.startYear,
      });
      tx.create(adminDb.collection('adminAuditLogs').doc(), {
        action: 'ACADEMIC_CURRICULUM_VERIFIED', actorUid: uid, planId, createdAt: verifiedAt,
      });
    });
    return NextResponse.json({ status: 'VERIFIED' }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof TestEngineError || error instanceof RequestAuthError
      ? error.message : 'Unable to verify the curriculum.' }, {
      status: error instanceof TestEngineError || error instanceof RequestAuthError ? error.status : 400,
    });
  }
}
