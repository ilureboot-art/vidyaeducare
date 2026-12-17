/**
 * Admission-freeze and drain decision for the legacy browser-local Mock Test.
 * A Firestore count cannot prove that an older browser has no pending answers.
 * Fail closed until the owner attests a bounded maintenance/drain window.
 */
export type LegacyDrainEvidence = {
  freezeStartedAt?: unknown;
  latestLegacyDeadlineAt?: unknown;
  browserLocalSubmissionDeadlineAt?: unknown;
  ownerAttestedAt?: unknown;
  ownerAttestedBy?: unknown;
  legacyClientBuildRetired?: unknown;
  activeServerAttempts?: unknown;
  unresolvedLegacyResultConflicts?: unknown;
};
const millis=(value:unknown):number=>{
  if(typeof value!=='string'||!value.trim())return NaN;
  const t=Date.parse(value);
  return Number.isFinite(t)?t:NaN;
};
export function assessLegacyDrain(input:LegacyDrainEvidence,nowMs:number){
  const blockers:string[]=[];
  const freeze=millis(input.freezeStartedAt);
  const latest=millis(input.latestLegacyDeadlineAt);
  const localDeadline=millis(input.browserLocalSubmissionDeadlineAt);
  const attested=millis(input.ownerAttestedAt);
  if(!Number.isFinite(nowMs))blockers.push('INVALID_SERVER_CLOCK');
  if(!Number.isFinite(freeze))blockers.push('ADMISSION_FREEZE_NOT_ATTESTED');
  if(!Number.isFinite(latest)||!Number.isFinite(freeze)||latest<freeze)
    blockers.push('LEGACY_WINDOW_DEADLINE_NOT_VERIFIED');
  if(!Number.isFinite(localDeadline)||!Number.isFinite(latest)||localDeadline<latest)
    blockers.push('BROWSER_LOCAL_SUBMISSION_DEADLINE_UNVERIFIED');
  if(!Number.isFinite(attested)||!Number.isFinite(localDeadline)||attested<localDeadline||
     attested>nowMs)blockers.push('POST_DRAIN_OWNER_ATTESTATION_MISSING');
  if(typeof input.ownerAttestedBy!=='string'||!input.ownerAttestedBy.trim())
    blockers.push('OWNER_IDENTITY_MISSING');
  if(input.legacyClientBuildRetired!==true)blockers.push('LEGACY_CLIENT_RETIRED_NOT_VERIFIED');
  if(!Number.isSafeInteger(input.activeServerAttempts)||Number(input.activeServerAttempts)!==0)
    blockers.push('ACTIVE_SERVER_ATTEMPTS_UNRESOLVED');
  if(!Number.isSafeInteger(input.unresolvedLegacyResultConflicts)||
    Number(input.unresolvedLegacyResultConflicts)!==0)
    blockers.push('LEGACY_RESULT_CONFLICTS_UNRESOLVED');
  return {safeToCutover:blockers.length===0,blockers,checkedAtMs:nowMs};
}
