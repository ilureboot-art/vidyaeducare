import {NextRequest,NextResponse} from 'next/server';
import {verifyRequester,RequestAuthError} from '@/lib/server-auth';
import {adminDb} from '@/firebase/admin-init';
import {assessLegacyDrain} from '@/lib/mock-legacy-cutover';

/**
 * Admin-only, read-only diagnostic. No browser-local attempt can be verified
 * from Firestore alone. Missing evidence MUST block the release.
 */
export async function GET(req:NextRequest){
 try{
  const actor=await verifyRequester(req,true);
  const [attestation,active]=await Promise.all([
   adminDb.collection('configs').doc('legacyMockCutoverV122').get(),
   adminDb.collection('mockAttemptsV122').where('status','==','ACTIVE').limit(1).get()
  ]);
  const record=attestation.data()??{};
  const outcome=assessLegacyDrain({
   freezeStartedAt:record.freezeStartedAt,
   latestLegacyDeadlineAt:record.latestLegacyDeadlineAt,
   browserLocalSubmissionDeadlineAt:record.browserLocalSubmissionDeadlineAt,
   ownerAttestedAt:record.ownerAttestedAt,
   ownerAttestedBy:record.ownerAttestedBy,
   legacyClientBuildRetired:record.legacyClientBuildRetired,
   activeServerAttempts:active.empty?0:1,
   unresolvedLegacyResultConflicts:record.unresolvedLegacyResultConflicts
  },Date.now());
  return NextResponse.json({
    releaseReadiness:outcome.safeToCutover?'READY_FOR_OWNER_REVIEW':'BLOCKED',
    blockers:outcome.blockers,
    checkedAtMs:outcome.checkedAtMs,
    checkedBy:actor.uid,
    note:'Browser-local attempts require independently verified deadline and owner attestation. This endpoint does not approve or perform a cutover.'
  },{headers:{'Cache-Control':'private, no-store'}});
 }catch(error){
  return NextResponse.json({error:'Cutover readiness unavailable'},
    {status:error instanceof RequestAuthError?error.status:503,headers:{'Cache-Control':'private, no-store'}});
 }
}
