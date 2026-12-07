import { createHash } from 'node:crypto';
import { FieldPath } from 'firebase-admin/firestore';
import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/firebase/admin-init';
import { RequestAuthError, verifyRequester } from '@/lib/server-auth';
import { TestEngineError, validId } from '@/lib/server-test-engine';
import { scoreAssessment } from '@/lib/assessment-v2';

export async function POST(request: NextRequest) {
  try {
    const { uid } = await verifyRequester(request, true);
    const body = await request.json();
    const cursor = body.cursor ? validId(body.cursor) : null;
    if (!['preview', 'apply'].includes(body.action)) throw new TestEngineError('Choose preview or apply.');
    if (body.action === 'apply' && (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? '') ||
       process.env.ENABLE_V2_MIGRATIONS_EMULATOR !== '1')) throw new TestEngineError('Backfill writes are emulator-only.',403);
    const result = await adminDb.runTransaction(async tx => {
      let query = adminDb.collection('academicAttemptsV2').orderBy(FieldPath.documentId()).limit(50);
      if (cursor) query = query.startAfter(cursor);
      const page = await tx.get(query);
      const pending = page.docs.filter(doc => !doc.data().result);
      const refs = pending.map(doc => adminDb.doc(`assessmentExpiryQueueV2/${doc.id}`));
      const queued = refs.length ? await tx.getAll(...refs) : [];
      const candidates: { attemptId: string; deadline: number }[] = [];
      const blocked: string[] = [];
      pending.forEach((doc, index) => {
        const data = doc.data();
        if (queued[index].exists) return;
        const start = Date.parse(data.scheduledAt);
        try {
          if (!Number.isSafeInteger(start) || data.deadline !== start + 900_000 ||
              !Number.isSafeInteger(data.startedAt) || data.startedAt < start || data.startedAt >= data.deadline ||
              !['FREE', 'PAID'].includes(data.policy?.access) || !data.studentId || !data.parentId ||
              !Array.isArray(data.questions) || data.questions.some((q: { correctIndex: number }) =>
                !Number.isInteger(q.correctIndex) || q.correctIndex < 0 || q.correctIndex > 3)) throw new Error('invalid');
          scoreAssessment(data.questions, data.choices);
          candidates.push({ attemptId: doc.id, deadline: data.deadline });
        } catch { blocked.push(doc.id); }
      });
      const revision = createHash('sha256').update(JSON.stringify([cursor, candidates, blocked])).digest('hex');
      if (body.action === 'apply') {
        if (body.revision !== revision) throw new TestEngineError('Source changed. Refresh the preview.', 409);
        for (const row of candidates) tx.create(adminDb.doc(`assessmentExpiryQueueV2/${row.attemptId}`), {
          deadline: row.deadline, backfillRevision: revision,
        });
        if (candidates.length) tx.create(adminDb.collection('adminAuditLogs').doc(), {
          action: 'ASSESSMENT_EXPIRY_BACKFILLED', actorUid: uid, revision, candidates, createdAt: new Date().toISOString(),
        });
      }
      return { revision, candidates, blocked, nextCursor: page.size === 50 ? page.docs[49].id : null, applied: body.action === 'apply' };
    });
    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const known = error instanceof RequestAuthError || error instanceof TestEngineError;
    return NextResponse.json({ error: known ? error.message : 'Unable to review expiry backfill.' }, { status: known ? error.status : 500 });
  }
}
