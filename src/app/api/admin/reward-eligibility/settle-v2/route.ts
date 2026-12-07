import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/firebase/admin-init';
import { verifyRequester, RequestAuthError } from '@/lib/server-auth';
import { validId, TestEngineError } from '@/lib/server-test-engine';
import { previewTestSettlement, settleTestRewards } from '@/lib/assessment-settlement-v2';

function errorResponse(error: unknown) {
  const known = error instanceof TestEngineError || error instanceof RequestAuthError;
  return NextResponse.json({ error: known ? error.message : 'Unable to process settlement.' }, { status: known ? error.status : 500 });
}

export async function GET(request: NextRequest) {
  try {
    await verifyRequester(request, true);
    return NextResponse.json(await previewTestSettlement(adminDb, validId(request.nextUrl.searchParams.get('testId'))),
      { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return errorResponse(error); }
}

export async function POST(request: NextRequest) {
  try {
    const { uid } = await verifyRequester(request, true);
    if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? '') ||
        process.env.ENABLE_V2_SETTLEMENT_EMULATOR !== '1') {
      throw new TestEngineError('Wallet settlement is available only in the local release test environment.', 403);
    }
    const { testId, revision } = await request.json();
    return NextResponse.json(await settleTestRewards(adminDb, validId(testId), uid, validId(revision)));
  } catch (error) { return errorResponse(error); }
}
