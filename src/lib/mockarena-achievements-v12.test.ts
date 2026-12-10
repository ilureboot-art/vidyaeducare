import {describe,it,expect} from 'vitest';
import {achievementPreview,testMeritCertificateCandidate} from './mockarena-achievements-v12';
import type {AcademicMeritResult} from './mockarena-recognition-v12';
const base:AcademicMeritResult={studentId:'s',eventId:'e',standard:4,score:25,max:25,durationMs:1000,finalized:true,valid:true,verifiedPaid:true,access:'PAID'};
describe('academic achievements',()=>{
 it.each([[20,0,null],[21,10,'BRONZE'],[22,20,'BRONZE'],[23,30,'SILVER'],[24,40,'GOLD'],[25,50,'PLATINUM']] as const)('score %s',(score,xp,badge)=>expect(achievementPreview({...base,score})).toMatchObject({xp,badge}));
 it('excludes free tests',()=>expect(achievementPreview({...base,access:'FREE'}).xp).toBe(0));
 it('excludes unfinished tests',()=>expect(achievementPreview({...base,finalized:false}).xp).toBe(0));
 it('perfect score',()=>expect(achievementPreview(base).perfectScoreCertificateCandidate).toBe(true));
 it('not perfect',()=>expect(achievementPreview({...base,score:24}).perfectScoreCertificateCandidate).toBe(false));
 it.each([1,2,3,4,5])('merit rank %s',rank=>expect(testMeritCertificateCandidate(base,rank)).toBe(true));
 it('excludes rank six',()=>expect(testMeritCertificateCandidate(base,6)).toBe(false));
 it('rejects rank zero',()=>expect(()=>testMeritCertificateCandidate(base,0)).toThrow());
 it('stable key',()=>expect(achievementPreview(base).recognitionKey).toBe(achievementPreview({...base,score:21}).recognitionKey));
 it('noncash only',()=>expect(achievementPreview(base)).toMatchObject({monetaryValuePaise:0,redeemable:false,certificateIssued:false}));
});
