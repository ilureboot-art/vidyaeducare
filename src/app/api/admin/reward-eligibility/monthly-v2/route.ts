import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/firebase/admin-init';
import { verifyRequester, RequestAuthError } from '@/lib/server-auth';
import { TestEngineError } from '@/lib/server-test-engine';
import { academicMonth, approvedMonthlyRanking } from '@/lib/monthly-participation-v2';

function responseError(error: unknown) {
  const known = error instanceof RequestAuthError || error instanceof TestEngineError;
  return NextResponse.json({ error: known ? error.message : 'Unable to process monthly ranking.' },
    { status: known ? error.status : 500 });
}

export async function GET(request: NextRequest) {
  try {
    await verifyRequester(request, true);
    const month = request.nextUrl.searchParams.get('month');
    const report = await adminDb.runTransaction(tx => approvedMonthlyRanking(adminDb, tx, month), { readOnly: true });
    return NextResponse.json(report, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return responseError(error); }
}

export async function POST(request: NextRequest) {
  try {
    const { uid } = await verifyRequester(request, true);
    const { month, revision } = await request.json();
    const range = academicMonth(month);
    if (typeof revision !== 'string' || !/^[a-f0-9]{64}$/.test(revision)) throw new TestEngineError('Invalid ranking revision.');
    if (Date.parse(range.end) + 900_000 > Date.now()) throw new TestEngineError('Wait for the month and its assessments to close.', 409);
    const ref = adminDb.doc(`assessmentMonthlyReviewsV2/${range.month}_${revision}`);
    const reviewed = await adminDb.runTransaction(async tx => {
      const existing = await tx.get(ref);
      if (existing.exists) return existing.data();
      const snapshot = await approvedMonthlyRanking(adminDb, tx, month);
      if (snapshot.revision !== revision) throw new TestEngineError('Refresh the ranking preview.', 409);
      const reviewedAt = new Date().toISOString();
      const review = { ...snapshot, standards: snapshot.standards.map(({ participants, rankings, leadingCandidates, ...group }) => ({
        ...group, participationCount: participants.length, rankedCount: rankings.length,
        leadingCandidates: leadingCandidates.slice(0, 2),
      })), state: 'REVIEW_ONLY', reviewedBy: uid, reviewedAt };
      tx.create(ref, review);
      tx.create(adminDb.collection('adminAuditLogs').doc(), {
        action: 'MONTHLY_RANKING_REVIEWED', actorUid: uid, month, revision, createdAt: reviewedAt,
      });
      return review;
    });
    return NextResponse.json(reviewed);
  } catch (error) { return responseError(error); }
}
