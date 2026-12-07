import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/firebase/admin-init';
import { RequestAuthError, verifyRequester } from '@/lib/server-auth';
import { freezeMonthlyRequirements } from '@/lib/monthly-participation-v2';
import { TestEngineError } from '@/lib/server-test-engine';

export async function POST(request: NextRequest) {
  try {
    const { uid } = await verifyRequester(request, true);
    const { month, standard } = await request.json();
    return NextResponse.json(await freezeMonthlyRequirements(adminDb, month, standard, uid), { status: 201 });
  } catch (error) {
    const known = error instanceof RequestAuthError || error instanceof TestEngineError;
    return NextResponse.json({ error: known ? error.message : 'Unable to freeze monthly requirements.' },
      { status: known ? error.status : 400 });
  }
}
