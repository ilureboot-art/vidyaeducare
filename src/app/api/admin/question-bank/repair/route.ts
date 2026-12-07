import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/firebase/admin-init';
import { verifyRequester, RequestAuthError } from '@/lib/server-auth';
import { validId, TestEngineError } from '@/lib/server-test-engine';
import { proposeQuestionRepair } from '@/lib/question-repair';
const digest = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
export async function POST(request: NextRequest) {
 try {
  const actor = await verifyRequester(request, true);
  const body = await request.json(); const id = validId(body.setId);
  if (!['preview', 'apply', 'rollback'].includes(body.action)) throw new TestEngineError('Choose preview or apply.');
  const ref = adminDb.collection('testSets').doc(id);
  const result = await adminDb.runTransaction(async tx => {
   const snap = await tx.get(ref);
   if (!snap.exists) throw new TestEngineError('Question set not found.', 404);
   const data = snap.data()!; const proposal = proposeQuestionRepair(data.questions);
   const version = snap.updateTime!.toDate().toISOString();
   const previewHash = digest({ id, version, source: data.questions, proposed: proposal.questions });
   if (body.action === 'rollback') {
    const archived = adminDb.doc(`questionRepairVersions/${validId(body.versionId)}`);
    const versionData = (await tx.get(archived)).data();
    if (!versionData || versionData.setId !== id) throw new TestEngineError('Repair version not found.', 404);
    if (versionData.status === 'APPROVED') {
     tx.update(archived, { status: 'ARCHIVED', archivedBy: actor.uid, archivedAt: FieldValue.serverTimestamp() });
     tx.create(adminDb.collection('adminAuditLogs').doc(), { action: 'QUESTION_REPAIR_ARCHIVED', actorId: actor.uid, entityId: id, versionId: archived.id, timestamp: FieldValue.serverTimestamp() });
    }
    return { setId: id, versionId: archived.id, archived: true };
   }
   let versionId: string | null = null;
   if (body.action === 'apply') {
    if (body.previewHash !== previewHash) throw new TestEngineError('The source changed. Preview it again.', 409);
    if (!proposal.ready || !proposal.changed) throw new TestEngineError('Only a complete, valid formatting repair can be applied.', 409);
    const revision = adminDb.collection('questionRepairVersions').doc(previewHash);
    versionId = revision.id;
    if (!(await tx.get(revision)).exists) {
     tx.create(revision, { setId: id, sourceVersion: version, medium: data.medium ?? null, board: data.board ?? null,
      standard: data.standard ?? null, questions: proposal.questions, status: 'APPROVED', actorId: actor.uid,
      createdAt: FieldValue.serverTimestamp(), previewHash });
     tx.create(adminDb.collection('adminAuditLogs').doc(), { action: 'QUESTION_REPAIR_APPROVED', actorId: actor.uid,
      entityId: id, versionId, changedQuestions: proposal.changed, previewHash, timestamp: FieldValue.serverTimestamp() });
    }
   }
   // Never return keys, source questions or translated options in this report.
   return { setId: id, version, previewHash, changedQuestions: proposal.changed, ready: proposal.ready, versionId, issues: proposal.issues, applied: body.action === 'apply' };
  });
  return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
 } catch (e) {
  if (e instanceof TestEngineError || e instanceof RequestAuthError) return NextResponse.json({ error: e.message }, { status: e.status });
  return NextResponse.json({ error: 'Unable to review or repair this question set.' }, { status: 500 });
 }
}
