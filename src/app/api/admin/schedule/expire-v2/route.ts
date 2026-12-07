import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/firebase/admin-init';
import { verifyRequester, RequestAuthError } from '@/lib/server-auth';
import { sweepAssessmentExpiry } from '@/lib/assessment-finalization-v2';

export async function POST(request: NextRequest) {
  try {
    await verifyRequester(request, true);
    return NextResponse.json(await sweepAssessmentExpiry(adminDb), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return NextResponse.json({ error: 'Unable to process expiry.' }, {
      status: error instanceof RequestAuthError ? error.status : 500,
    });
  }
}
