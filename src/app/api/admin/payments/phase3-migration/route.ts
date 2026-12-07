import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/firebase/admin-init';
import { verifyRequester, RequestAuthError } from '@/lib/server-auth';
import { previewPhase3Migration } from '@/lib/phase3-migration-preview';

export async function GET(request: NextRequest) {
  try {
    await verifyRequester(request, true);
    return NextResponse.json(await previewPhase3Migration(adminDb), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return NextResponse.json({ error: 'Unable to preview migration.' }, {
      status: error instanceof RequestAuthError ? error.status : 500,
    });
  }
}
