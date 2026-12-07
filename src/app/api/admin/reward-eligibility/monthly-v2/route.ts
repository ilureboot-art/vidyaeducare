import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import type { QuerySnapshot } from 'firebase-admin/firestore';
import { adminDb } from '@/firebase/admin-init';
import { verifyRequester, RequestAuthError } from '@/lib/server-auth';
import { TestEngineError } from '@/lib/server-test-engine';
import { standardTopperCandidates, POLICY, type Attempt } from '@/lib/academic-policy-v2';

function monthQuery(month: string) {
  if (typeof month !== 'string' || !/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)) {
    throw new TestEngineError('Provide a month in YYYY-MM format.');
  }
  const [year, m] = month.split('-').map(Number);
  const next = `${year + (m === 12 ? 1 : 0)}-${String(m % 12 + 1).padStart(2, '0')}`;
  const first = new Date(`${month}-01T00:00:00+05:30`).toISOString();
  const end = new Date(`${next}-01T00:00:00+05:30`).toISOString();
  return { first, end, results: adminDb.collection('academicResultsV2').where('scheduledAt', '>=', first).where('scheduledAt', '<', end) };
}

function ranking(month: string, records: QuerySnapshot) {
  const eligible: Attempt[] = records.docs.flatMap(doc => {
    const row = doc.data();
    return row.rankingEligible === true && (row.access ?? 'PAID') === 'PAID' && row.verifiedPaid !== false ? [{
      studentId: row.studentId, standard: row.standard, testId: row.testId,
      access: 'PAID', verifiedPaid: true, live: true, valid: true, score: row.score, max: row.max,
    }] : [];
  });
  const source = eligible.sort((a, b) => a.standard - b.standard || a.studentId.localeCompare(b.studentId) || a.testId.localeCompare(b.testId));
  const revision = createHash('sha256').update(JSON.stringify(source)).digest('hex');
  return { month, revision, automaticSettlement: false, prizePaise: POLICY.monthlyRewardPaise,
    standards: standardTopperCandidates(source) };
}

function responseError(error: unknown) {
  const known = error instanceof RequestAuthError || error instanceof TestEngineError;
  return NextResponse.json({ error: known ? error.message : 'Unable to process monthly ranking.' },
    { status: known ? error.status : 500 });
}

export async function GET(request: NextRequest) {
  try {
    await verifyRequester(request, true);
    const month = request.nextUrl.searchParams.get('month') ?? '';
    return NextResponse.json(ranking(month, await monthQuery(month).results.get()), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return responseError(error); }
}

export async function POST(request: NextRequest) {
  try {
    const { uid } = await verifyRequester(request, true);
    const { month, revision } = await request.json();
    const range = monthQuery(month);
    if (typeof revision !== 'string' || !/^[a-f0-9]{64}$/.test(revision)) throw new TestEngineError('Invalid ranking revision.');
    if (Date.parse(range.end) + 900_000 > Date.now()) throw new TestEngineError('Wait for the month and its assessments to close.', 409);
    const ref = adminDb.doc(`assessmentMonthlyReviewsV2/${month}_${revision}`);
    const reviewed = await adminDb.runTransaction(async tx => {
      const [existing, results, attempts] = await Promise.all([
        tx.get(ref), tx.get(range.results),
        tx.get(adminDb.collection('academicAttemptsV2').where('scheduledAt', '>=', range.first).where('scheduledAt', '<', range.end)),
      ]);
      if (existing.exists) return existing.data();
      if (attempts.docs.some(doc => !doc.data().result)) throw new TestEngineError('Some attempts are awaiting finalization.', 409);
      const snapshot = ranking(month, results);
      if (snapshot.revision !== revision) throw new TestEngineError('Refresh the ranking preview.', 409);
      const reviewedAt = new Date().toISOString();
      const review = { ...snapshot, state: 'REVIEW_ONLY', reviewedBy: uid, reviewedAt };
      tx.create(ref, review);
      tx.create(adminDb.collection('adminAuditLogs').doc(), {
        action: 'MONTHLY_RANKING_REVIEWED', actorUid: uid, month, revision, createdAt: reviewedAt,
      });
      return review;
    });
    return NextResponse.json(reviewed);
  } catch (error) { return responseError(error); }
}
