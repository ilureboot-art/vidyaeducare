import { OAuth2Client } from 'google-auth-library';
import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/firebase/admin-init';
import { sweepAssessmentExpiry } from '@/lib/assessment-finalization-v2';

export async function POST(request: NextRequest) {
  const audience = process.env.VIDYA_SCHEDULER_AUDIENCE;
  const subject = process.env.VIDYA_SCHEDULER_SUBJECT;
  if (process.env.ENABLE_VIDYA_EXPIRY_SCHEDULER !== '1' || !audience || !subject) {
    return NextResponse.json({ error: 'Scheduler endpoint is disabled.' }, { status: 404 });
  }
  const token = request.headers.get('authorization');
  if (!token?.startsWith('Bearer ')) return new NextResponse(null, { status: 401 });
  try {
    const ticket = await new OAuth2Client().verifyIdToken({ idToken: token.slice(7), audience });
    if (ticket.getPayload()?.sub !== subject) return new NextResponse(null, { status: 403 });
  } catch {
    return new NextResponse(null, { status: 401 });
  }
  try {
    const { scanned, finalized, failed } = await sweepAssessmentExpiry(adminDb);
    console.info('assessment-expiry-sweep', { scanned, finalized, failureCount: failed.length });
    return NextResponse.json({ scanned, finalized, failureCount: failed.length }, {
      status: failed.length ? 503 : 200, headers: { 'Cache-Control': 'no-store' },
    });
  } catch {
    console.error('assessment-expiry-sweep-failed');
    return NextResponse.json({ error: 'Expiry sweep failed.' }, { status: 503 });
  }
}
