import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/firebase/admin-init';
import { verifyRequester, RequestAuthError } from '@/lib/server-auth';
import { validId, TestEngineError } from '@/lib/server-test-engine';
import type { AcademicPolicyVersion } from '@/lib/academic-policy-v2';

export async function POST(request: NextRequest) {
  try {
    const { uid } = await verifyRequester(request, true);
    const { planId, access, effectiveFrom } = await request.json();
    const id = validId(planId);
    const effective = Date.parse(effectiveFrom);
    if (typeof effectiveFrom !== 'string' || !/(?:Z|[+-]\d{2}:\d{2})$/.test(effectiveFrom) ||
        !Number.isFinite(effective) || !['FREE', 'PAID'].includes(access)) {
      throw new TestEngineError('Specify a valid access mode and timestamp with time zone.');
    }
    const ref = adminDb.doc(`academicSubjectPoliciesV2/${id}`);
    const version = await adminDb.runTransaction(async tx => {
      const [existing, curriculum] = await tx.getAll(ref, adminDb.doc(`academicCurriculumV2/${id}`));
      if (effective <= Date.now() || curriculum.data()?.status !== 'VERIFIED') {
        throw new TestEngineError('A future effective date and verified curriculum are required.', 409);
      }
      const versions: AcademicPolicyVersion[] = existing.data()?.versions ?? [];
      const next = (versions[versions.length - 1]?.version ?? 0) + 1;
      tx.set(ref, { versions: [...versions, { version: next, access, effectiveFrom: new Date(effective).toISOString() }] });
      tx.create(adminDb.collection('adminAuditLogs').doc(), {
        action: 'SUBJECT_ACCESS_VERSION_CREATED', actorUid: uid, planId: id, version: next, createdAt: new Date().toISOString(),
      });
      return next;
    });
    return NextResponse.json({ version }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof TestEngineError || error instanceof RequestAuthError
      ? error.message : 'Unable to save policy.' }, {
      status: error instanceof TestEngineError || error instanceof RequestAuthError ? error.status : 400,
    });
  }
}
