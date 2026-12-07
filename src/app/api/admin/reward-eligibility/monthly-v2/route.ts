import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/firebase/admin-init';
import { verifyRequester, RequestAuthError } from '@/lib/server-auth';
import { standardTopperCandidates, POLICY, type Attempt } from '@/lib/academic-policy-v2';

export async function GET(request: NextRequest) {
  try {
    await verifyRequester(request, true);
    const month = request.nextUrl.searchParams.get('month') ?? '';
    if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)) {
      return NextResponse.json({ error: 'Provide a month in YYYY-MM format.' }, { status: 400 });
    }
    const [year, m] = month.split('-').map(Number);
    const next = `${year + (m === 12 ? 1 : 0)}-${String(m % 12 + 1).padStart(2, '0')}`;
    const first = new Date(`${month}-01T00:00:00+05:30`).toISOString();
    const end = new Date(`${next}-01T00:00:00+05:30`).toISOString();
    const records = await adminDb.collection('academicResultsV2')
      .where('scheduledAt', '>=', first).where('scheduledAt', '<', end).get();
    const eligible: Attempt[] = records.docs.flatMap(doc => {
      const row = doc.data();
      return row.rankingEligible === true ? [{
        studentId: row.studentId, standard: row.standard, testId: row.testId,
        access: 'PAID', verifiedPaid: true, live: true, valid: true, score: row.score, max: row.max,
      }] : [];
    });
    return NextResponse.json({ month, automaticSettlement: false, prizePaise: POLICY.monthlyRewardPaise,
      standards: standardTopperCandidates(eligible) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return NextResponse.json({ error: 'Unable to preview monthly results.' },
      { status: error instanceof RequestAuthError ? error.status : 500 });
  }
}
