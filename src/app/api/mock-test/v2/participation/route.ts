import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/firebase/admin-init';
import { RequestAuthError, verifyRequester } from '@/lib/server-auth';
import { approvedMonthlyRanking } from '@/lib/monthly-participation-v2';
import { TestEngineError, validId } from '@/lib/server-test-engine';

export async function GET(request: NextRequest) {
  try {
    const { uid } = await verifyRequester(request);
    const id = validId(request.nextUrl.searchParams.get('studentId'));
    const month = request.nextUrl.searchParams.get('month');
    const report = await adminDb.runTransaction(async tx => {
      const student = (await tx.get(adminDb.doc(`students/${id}`))).data();
      if (student?.parentId !== uid || student.archived) throw new TestEngineError('Student unavailable.', 403);
      const grade = Number.parseInt(student.academic?.standard, 10);
      const report = await approvedMonthlyRanking(adminDb, tx, month, id, grade);
      const standard = report.standards[0];
      return { month, participation: standard?.participants[0] ?? null,
        blockers: standard?.blockers ?? ['No applicable academic standard.'] };
    }, { readOnly: true });
    return NextResponse.json(report, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const known = error instanceof RequestAuthError || error instanceof TestEngineError;
    return NextResponse.json({ error: known ? error.message : 'Unable to load monthly participation.' },
      { status: known ? error.status : 500 });
  }
}
