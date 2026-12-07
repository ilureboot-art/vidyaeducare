import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/firebase/admin-init';
import { ACADEMIC_MEDIA, academicSlotDates, allocate } from '@/lib/academic-policy-v2';
import { RequestAuthError, verifyRequester } from '@/lib/server-auth';
import { TestEngineError, validId } from '@/lib/server-test-engine';

export async function POST(request: NextRequest) {
  try {
    const admin = await verifyRequester(request, true);
    const input = await request.text();
    if (Buffer.byteLength(input) > 64_000) {
      return NextResponse.json({ error: 'Plan input is too large.' }, { status: 413 });
    }
    let draft;
    try {
      const body = JSON.parse(input);
      const { startYear, standard, medium, dates } = body;
      const subjectId = validId(body.parentSubjectId);
      if (!Number.isInteger(standard) || standard < 4 || standard > 10 ||
          !ACADEMIC_MEDIA.includes(medium) || !Array.isArray(dates) ||
          !Array.isArray(body.chapterIds) || body.chapterIds.length > 40) {
        throw new Error('Invalid curriculum variant, chapter list or schedule.');
      }
      const chapterIds: string[] = body.chapterIds.map(validId);
      const allocation = allocate(chapterIds);
      const slots = academicSlotDates(startYear, dates).map((slot, index) => ({
        ...slot, chapterIds: allocation[index],
      }));
      draft = { board: 'SSC', startYear, standard, medium, parentSubjectId: subjectId, slots };
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : 'Invalid plan.' }, { status: 400 });
    }

    if (new URL(request.url).searchParams.get('preview') === '1') {
      return NextResponse.json({ draft });
    }
    const id = ['SSC', draft.startYear, draft.standard, draft.medium, draft.parentSubjectId].join('_');
    const ref = adminDb.collection('academicAnnualPlansV2').doc(id);
    const batch = adminDb.batch();
    batch.create(ref, { ...draft, schemaVersion: 2, status: 'DRAFT', createdBy: admin.uid, createdAt: FieldValue.serverTimestamp() });
    batch.create(adminDb.collection('adminAuditLogs').doc(), {
      action: 'ACADEMIC_ANNUAL_PLAN_DRAFT_CREATED', actorUid: admin.uid, planId: id,
      createdAt: FieldValue.serverTimestamp(),
    });
    await batch.commit();
    return NextResponse.json({ id, status: 'DRAFT' }, { status: 201 });
  } catch (error) {
    if (error instanceof RequestAuthError || error instanceof TestEngineError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if ((error as { code?: number })?.code === 6) {
      return NextResponse.json({ error: 'An annual plan already exists for this curriculum variant.' }, { status: 409 });
    }
    return NextResponse.json({ error: 'Unable to create annual plan.' }, { status: 500 });
  }
}
