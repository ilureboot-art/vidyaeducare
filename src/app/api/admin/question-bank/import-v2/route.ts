import { createHash } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/firebase/admin-init';
import { parseQuestionImport, questionFingerprint } from '@/lib/question-import-v2';
import { RequestAuthError, verifyRequester } from '@/lib/server-auth';

export async function POST(request: NextRequest) {
  try {
    const admin = await verifyRequester(request, true);
    const input = await request.text();
    if (Buffer.byteLength(input) > 500_000) {
      return NextResponse.json({ error: 'Import exceeds 500 KB.' }, { status: 413 });
    }
    const { searchParams } = new URL(request.url);
    const format = searchParams.get('format') ?? 'json';
    if (format !== 'csv' && format !== 'json') {
      return NextResponse.json({ error: 'Choose csv or json.' }, { status: 400 });
    }
    let questions;
    try { questions = parseQuestionImport(input, format); }
    catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : 'Invalid import.' }, { status: 400 });
    }
    const rows = questions.map(question => ({
      question,
      id: createHash('sha256').update(questionFingerprint(question)).digest('hex'),
    }));
    if (searchParams.get('commit') !== '1') {
      return NextResponse.json({ count: rows.length, rows }, { headers: { 'Cache-Control': 'no-store' } });
    }
    const batch = adminDb.batch();
    for (const { id, question } of rows) {
      batch.create(adminDb.collection('academicQuestionsV2').doc(id), {
        ...question, schemaVersion: 2, version: 1, status: 'DRAFT',
        createdAt: FieldValue.serverTimestamp(), createdBy: admin.uid,
      });
    }
    batch.create(adminDb.collection('adminAuditLogs').doc(), {
      action: 'ACADEMIC_QUESTION_DRAFT_IMPORT', actorUid: admin.uid, count: rows.length,
      createdAt: FieldValue.serverTimestamp(),
    });
    await batch.commit();
    return NextResponse.json({ count: rows.length, status: 'DRAFT' }, { status: 201 });
  } catch (error) {
    if (error instanceof RequestAuthError) return NextResponse.json({ error: error.message }, { status: error.status });
    if ((error as { code?: number })?.code === 6) {
      return NextResponse.json({ error: 'A matching question already exists. No rows were saved.' }, { status: 409 });
    }
    return NextResponse.json({ error: 'Unable to import questions.' }, { status: 500 });
  }
}
