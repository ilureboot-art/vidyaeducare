import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/firebase/admin-init';
import { RequestAuthError, verifyRequester } from '@/lib/server-auth';
import { approveEvent } from '@/lib/assessment-competition-v2';
import { TestEngineError } from '@/lib/server-test-engine';

export async function POST(request: NextRequest) {
  try {
    const { uid } = await verifyRequester(request, true);
    const { testIds, evidence, comparableLearningOutcomes, comparableDifficulty } = await request.json();
    if (comparableLearningOutcomes !== true || comparableDifficulty !== true) {
      throw new TestEngineError('Confirm curriculum learning outcomes and difficulty comparability.');
    }
    return NextResponse.json(await approveEvent(adminDb, uid, testIds, evidence), { status: 201 });
  } catch (error) {
    const known = error instanceof RequestAuthError || error instanceof TestEngineError;
    return NextResponse.json({ error: known ? error.message : 'Unable to approve assessment equivalence.' },
      { status: known ? error.status : 400 });
  }
}
