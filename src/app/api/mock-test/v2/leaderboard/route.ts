import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/firebase/admin-init';
import { RequestAuthError, verifyRequester } from '@/lib/server-auth';
import { previewTestSettlement } from '@/lib/assessment-settlement-v2';
import { TestEngineError, validId } from '@/lib/server-test-engine';

export async function GET(request: NextRequest) {
  try {
    const { uid } = await verifyRequester(request);
    const testId = validId(request.nextUrl.searchParams.get('testId'));
    const result = await previewTestSettlement(adminDb, testId);
    const rows = result.existing?.winners ?? result.winners;
    const ranked = result.blockers.length ? [] : rows.map((row: { rank: number; score: number; medium?: string; parentId: string }) =>
      ({ rank: row.rank, score: row.score, medium: row.medium ?? null, own: row.parentId === uid }));
    return NextResponse.json({ ranked, blockers: result.blockers, settled: Boolean(result.existing) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const known = error instanceof RequestAuthError || error instanceof TestEngineError;
    return NextResponse.json({ error: known ? error.message : 'Unable to load the leaderboard.' },
      { status: known ? error.status : 500 });
  }
}
