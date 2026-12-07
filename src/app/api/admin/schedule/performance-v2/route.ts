import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/firebase/admin-init';
import { verifyRequester, RequestAuthError } from '@/lib/server-auth';
import { assessmentPerformance } from '@/lib/assessment-performance-v2';
import { validId, TestEngineError } from '@/lib/server-test-engine';

const cell = (value: unknown) => {
  const text = String(value ?? '');
  const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
};

export async function GET(request: NextRequest) {
  try {
    await verifyRequester(request, true);
    const { searchParams } = request.nextUrl;
    const student = searchParams.get('studentId');
    const collection = adminDb.collection('academicResultsV2');
    const query = student ? collection.where('studentId', '==', validId(student)) : collection;
    const docs = await query.orderBy('scheduledAt', 'desc').limit(501).get();
    const records = docs.docs.slice(0, 500).map(doc => doc.data());
    const performance = assessmentPerformance(records);
    if (searchParams.get('format') === 'csv') {
      const csv = [['scope', 'id', 'correct', 'incorrect', 'unanswered', 'accuracy'],
        ...Object.entries(performance).flatMap(([scope, rows]) => rows.map(row =>
          [scope, row.id, row.correct, row.incorrect, row.unanswered, row.accuracy]))]
        .map(row => row.map(cell).join(',')).join('\r\n');
      return new NextResponse(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="academic-performance.csv"', 'Cache-Control': 'no-store',
        'X-Report-Page-Truncated': String(docs.size > 500) } });
    }
    return NextResponse.json({ scanned: records.length, truncated: docs.size > 500, performance }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return NextResponse.json({ error: 'Unable to load the performance report.' }, {
      status: error instanceof RequestAuthError || error instanceof TestEngineError ? error.status : 500,
    });
  }
}
