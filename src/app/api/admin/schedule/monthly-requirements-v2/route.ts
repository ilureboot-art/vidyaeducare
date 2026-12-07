import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/firebase/admin-init';
import { RequestAuthError, verifyRequester } from '@/lib/server-auth';
import { restartRosterFreeze, rosterProgress, startRosterFreeze, stepRosterFreeze } from '@/lib/monthly-participation-v2';
import { TestEngineError } from '@/lib/server-test-engine';

function failure(error: unknown) {
  const known = error instanceof RequestAuthError || error instanceof TestEngineError;
  return NextResponse.json({ error: known ? error.message : 'Unable to process the roster. Retry from the committed checkpoint.' },
    { status: known ? error.status : 500 });
}

export async function GET(request: NextRequest) {
  try {
    await verifyRequester(request, true);
    return NextResponse.json(await rosterProgress(adminDb, request.nextUrl.searchParams.get('month'),
      Number(request.nextUrl.searchParams.get('standard'))), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return failure(error); }
}

export async function POST(request: NextRequest) {
  try {
    const { uid } = await verifyRequester(request, true);
    const { month, standard, action = 'start', batchSize = 200 } = await request.json();
    if (action === 'step') return NextResponse.json(await stepRosterFreeze(adminDb, month, standard));
    if (action === 'restart') return NextResponse.json(await restartRosterFreeze(adminDb, month, standard, uid, batchSize));
    if (action !== 'start') throw new TestEngineError('Choose start, step or restart.');
    return NextResponse.json(await startRosterFreeze(adminDb, month, standard, uid, Date.now(), batchSize), { status: 201 });
  } catch (error) { return failure(error); }
}
