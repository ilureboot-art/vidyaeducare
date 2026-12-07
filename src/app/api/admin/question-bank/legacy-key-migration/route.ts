import { createHash } from 'node:crypto';
import type { NextRequest } from "next/server";
import { FieldPath } from 'firebase-admin/firestore';
import { NextResponse } from 'next/server';
import { adminDb, adminProjectId } from '@/firebase/admin-init';
import { RequestAuthError, verifyRequester } from '@/lib/server-auth';
import { legacyQuestionVersion } from '@/lib/legacy-question-version';
import { TestEngineError, validId } from '@/lib/server-test-engine';

const pageSize = 30;

export async function POST(request: NextRequest) {
  try {
    const { uid } = await verifyRequester(request, true);
    if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? '') ||
        !adminProjectId?.startsWith('demo-')) throw new TestEngineError('Use an isolated demo emulator.', 403);
    const { action, cursor, revision } = await request.json();
    if (!['preview', 'apply'].includes(action)) throw new TestEngineError('Invalid migration action.');
    if (action === 'apply' && process.env.ENABLE_V2_MIGRATIONS_EMULATOR !== '1') throw new TestEngineError('Migration writes are disabled.', 403);

    let query = adminDb.collection('testSets').orderBy(FieldPath.documentId()).limit(pageSize + 1);
    if (cursor !== undefined) query = query.startAfter(validId(cursor));
    const result = await adminDb.runTransaction(async tx => {
      const page = await tx.get(query);
      const rows = page.docs.slice(0, pageSize);
      const conflicts: { sourceId: string; reason: string }[] = [];
      const versions = rows.flatMap(doc => {
        try {
          return [legacyQuestionVersion(doc.id, doc.data().questions)];
        } catch (error) {
          if (!(error instanceof TestEngineError)) throw error;
          conflicts.push({ sourceId: doc.id, reason: error.message });
          return [];
        }
      });
      const nextCursor = page.size > pageSize ? rows[rows.length - 1]?.id ?? null : null;
      const manifest = { cursor: cursor ?? null, nextCursor, scanned: rows.length, conflicts,
        proposed: versions.map(version => ({ sourceId: version.record.sourceId, versionId: version.digest })) };
      const hash = createHash('sha256').update(JSON.stringify([manifest, rows.map(doc => doc.updateTime.toMillis())])).digest('hex');
      if (action === 'preview') return { ...manifest, revision: hash };
      if (hash !== revision) throw new TestEngineError('Preview changed. Review a fresh page.', 409);
      const checkpoint = adminDb.doc(`legacyKeyMigrationPages/${hash}`);
      const existing = await tx.get(checkpoint);
      if (existing.exists) return { ...manifest, revision: hash, ...existing.data(), replayed: true };
      const refs = versions.map(version => adminDb.doc(`legacyMockQuestionVersions/${version.digest}`));
      const snapshots = refs.length ? await tx.getAll(...refs) : [];
      const createdVersionIds = versions.flatMap((version, index) => {
        if (snapshots[index].exists) return [];
        tx.create(refs[index], version.record);
        return [version.digest];
      });
      const checkpointData = { actorUid: uid, appliedAt: new Date().toISOString(), createdVersionIds, nextCursor };
      tx.create(checkpoint, checkpointData);
      return { ...manifest, revision: hash, ...checkpointData, replayed: false };
    });
    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const known = error instanceof RequestAuthError || error instanceof TestEngineError;
    return NextResponse.json({ error: known ? error.message : 'Unable to process migration page.' }, { status: known ? error.status : 500 });
  }
}
