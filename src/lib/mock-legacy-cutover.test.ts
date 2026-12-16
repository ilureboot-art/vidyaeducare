import {describe,it,expect} from 'vitest';
import {assessLegacyDrain} from './mock-legacy-cutover';
const now=Date.parse('2026-12-16T12:00:00Z');
const approved={
 freezeStartedAt:'2026-12-16T08:00:00Z',
 latestLegacyDeadlineAt:'2026-12-16T09:00:00Z',
 browserLocalSubmissionDeadlineAt:'2026-12-16T09:30:00Z',
 ownerAttestedAt:'2026-12-16T10:00:00Z',
 ownerAttestedBy:'verified-owner',
 legacyClientBuildRetired:true,
 activeServerAttempts:0,
 unresolvedLegacyResultConflicts:0
};
describe('Legacy browser-local Mock Test drain release gate',()=>{
 it('rejects missing production evidence',()=>{
  const result=assessLegacyDrain({},now);
  expect(result.safeToCutover).toBe(false);
  expect(result.blockers).toContain('BROWSER_LOCAL_SUBMISSION_DEADLINE_UNVERIFIED');
  expect(result.blockers).toContain('POST_DRAIN_OWNER_ATTESTATION_MISSING');
 });
 it('rejects server-only empty inventory without owner/browser attestation',()=>{
  const result=assessLegacyDrain({activeServerAttempts:0,unresolvedLegacyResultConflicts:0},now);
  expect(result.safeToCutover).toBe(false);
 });
 it('rejects unresolved active attempts and historical result conflicts',()=>{
  const result=assessLegacyDrain({...approved,activeServerAttempts:1,unresolvedLegacyResultConflicts:1},now);
  expect(result.blockers).toContain('ACTIVE_SERVER_ATTEMPTS_UNRESOLVED');
  expect(result.blockers).toContain('LEGACY_RESULT_CONFLICTS_UNRESOLVED');
 });
 it('rejects negative or imprecise counts and retired client uncertainty',()=>{
  expect(assessLegacyDrain({...approved,activeServerAttempts:-1},now).safeToCutover).toBe(false);
  expect(assessLegacyDrain({...approved,unresolvedLegacyResultConflicts:0.5},now).safeToCutover).toBe(false);
  expect(assessLegacyDrain({...approved,legacyClientBuildRetired:false},now).safeToCutover).toBe(false);
 });
 it('rejects backdated owner attestation and impossible deadlines',()=>{
  expect(assessLegacyDrain({...approved,ownerAttestedAt:'2026-12-16T09:10:00Z'},now).safeToCutover).toBe(false);
  expect(assessLegacyDrain({...approved,browserLocalSubmissionDeadlineAt:'2026-12-16T08:20:00Z'},now).safeToCutover).toBe(false);
  expect(assessLegacyDrain({...approved,ownerAttestedAt:'2026-12-16T13:00:00Z'},now).safeToCutover).toBe(false);
 });
 it('accepts explicit post-drain attestation only after all checks pass',()=>{
  const result=assessLegacyDrain(approved,now);
  expect(result.safeToCutover).toBe(true);
  expect(result.blockers).toEqual([]);
 });
});