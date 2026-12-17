import {describe,it,expect} from 'vitest';
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
const script=resolve(process.cwd(),'scripts/m01-legacy-operator.cjs');
const exec=(phase:string,env:Record<string,string>={})=>spawnSync(process.execPath,[script,phase],{
 encoding:'utf8',env:{...process.env,M01_PROJECT:'vidyaeducare',M01_DATABASE:'vidyaeducaredatabase',...env},
 timeout:5000
});
describe('M01 operator refuses unsafe execution before Firestore initialization',()=>{
 it('requires explicit phase',()=>{
  const r=exec('unknown');
  expect(r.status).not.toBe(0);
  expect(r.stderr).toContain('plan|notify|freeze|verify');
 });
 it('requires exact project and named database',()=>{
  const r=exec('freeze',{M01_DATABASE:'(default)',M01_FREEZE_AT:'2027-01-01T12:00:00Z',M01_SUBMISSION_DEADLINE:'2027-01-01T14:00:00Z'});
  expect(r.status).not.toBe(0);
  expect(r.stderr).toContain('environment mismatch');
 });
 it('rejects missing or malformed UTC deadlines',()=>{
  const r=exec('plan',{M01_FREEZE_AT:'tomorrow',M01_SUBMISSION_DEADLINE:'2027-01-01T14:00:00Z'});
  expect(r.status).not.toBe(0);
  expect(r.stderr).toContain('Exact UTC');
 });
 it('rejects inverted or zero-length drain windows',()=>{
  const r=exec('notify',{M01_FREEZE_AT:'2027-01-01T14:00:00Z',M01_SUBMISSION_DEADLINE:'2027-01-01T12:00:00Z'});
  expect(r.status).not.toBe(0);
  expect(r.stderr).toContain('Invalid freeze/drain');
 });
 it('refuses emergency backdated freeze without verified notice time',()=>{
  const r=exec('freeze',{M01_FREEZE_AT:'2020-01-01T12:00:00Z',M01_SUBMISSION_DEADLINE:'2020-01-01T14:00:00Z'});
  expect(r.status).not.toBe(0);
  expect(r.stderr).toContain('at least five minutes');
 });
});
