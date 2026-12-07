import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/firebase/admin-init';
import { verifyRequester, RequestAuthError } from '@/lib/server-auth';
import { TestEngineError } from '@/lib/server-test-engine';
import { settleMonthlyReview } from '@/lib/monthly-settlement-v2';

export async function POST(request: NextRequest) {
  try {
    const { uid } = await verifyRequester(request, true);
    if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? '') ||
        process.env.ENABLE_V2_SETTLEMENT_EMULATOR !== '1') {
      throw new TestEngineError('Monthly settlement is emulator-only.', 403);
    }
    const { month, revision, standard } = await request.json();
    if (typeof month !== 'string' || !/^20\d{2}-(0[1-9]|1[0-2])$/.test(month) ||
        typeof revision !== 'string' || !/^[a-f0-9]{64}$/.test(revision) ||
        !Number.isInteger(standard) || standard < 4 || standard > 10) throw new TestEngineError('Invalid review identifier.');
    return NextResponse.json(await settleMonthlyReview(adminDb, month, standard, revision, uid));
  } catch (error) {
    const known = error instanceof TestEngineError || error instanceof RequestAuthError;
    return NextResponse.json({ error: known ? error.message : 'Unable to settle the monthly reward.' }, { status: known ? error.status : 500 });
  }
}
