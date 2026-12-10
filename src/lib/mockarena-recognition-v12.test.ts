import {describe,it,expect} from 'vitest';
import {academicMeritPreview,type AcademicMeritResult} from './mockarena-recognition-v12';
const base:AcademicMeritResult={studentId:'student',eventId:'event',standard:4,score:21,max:25,durationMs:1000,finalized:true,valid:true,verifiedPaid:true,access:'PAID'};
describe('academic merit preview',()=>{
 it.each([21,22,23,24,25])('qualifies score %s',score=>expect(academicMeritPreview({...base,score}).eligible).toBe(true));
 it.each([0,19,20])('excludes score %s',score=>expect(academicMeritPreview({...base,score}).eligible).toBe(false));
 it('excludes free assessments',()=>expect(academicMeritPreview({...base,access:'FREE'}).eligible).toBe(false));
 it('excludes unverified purchases',()=>expect(academicMeritPreview({...base,verifiedPaid:false}).eligible).toBe(false));
 it('excludes unfinished results',()=>expect(academicMeritPreview({...base,finalized:false}).eligible).toBe(false));
 it('excludes invalid results',()=>expect(academicMeritPreview({...base,valid:false}).eligible).toBe(false));
 it('rejects invalid score',()=>expect(()=>academicMeritPreview({...base,score:26})).toThrow());
 it('rejects invalid standard',()=>expect(()=>academicMeritPreview({...base,standard:3})).toThrow());
 it('rejects invalid duration',()=>expect(()=>academicMeritPreview({...base,durationMs:900001})).toThrow());
 it('never issues a certificate or monetary value',()=>expect(academicMeritPreview(base)).toMatchObject({percentage:84,monetaryValuePaise:0,redeemable:false,certificateIssued:false}));
});
