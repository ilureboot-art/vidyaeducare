import {describe,it,expect,vi} from 'vitest';
import type {Firestore} from 'firebase-admin/firestore';
import {academicMeritRanking} from './academic-merit-ranking-v12';
import {certificateKey,publicCertificateView} from './recognition-certificate-v12';
import {certificateGallery} from './certificate-gallery-v12';
import {revokeCertificate} from './certificate-revocation-v12';
import {monthlyTopperPreview} from './mockarena-monthly-recognition-v12';
import {annualRecognitionPreview} from './mockarena-annual-recognition-v12';
const merit={studentId:'a',score:21,durationMs:100,verifiedPaid:true,finalized:true,valid:true};
const row={studentId:'a',score:21,max:25,durationMs:100,requiredCount:1,completedCount:1,eligible:true};
const monthly={month:'2026-06',standard:4,revision:'r',rosterVerified:true,monthClosed:true,blockers:[],participants:[row]};
const annual={startYear:2026,standard:4,revision:'r',yearClosed:true,requirementsVerified:true,blockers:[],participants:[row]};
const scope={studentId:'a',type:'ACADEMIC_MERIT' as const,standard:4,scopeId:'event'};
const cert={...scope,id:certificateKey(scope),verificationCode:'a'.repeat(48),issuedAt:'2026-06-30T00:00:00Z',status:'ACTIVE' as const};
describe('merit ranking',()=>{
 it('excludes 80 percent',()=>expect(academicMeritRanking([{...merit,score:20}]).winners).toEqual([]));
 it('excludes unpaid and unfinished',()=>expect(academicMeritRanking([{...merit,verifiedPaid:false},{...merit,studentId:'b',finalized:false}]).winners).toEqual([]));
 it('uses duration for equal scores',()=>expect(academicMeritRanking([merit,{...merit,studentId:'b',durationMs:50}]).winners[0].studentId).toBe('b'));
 it('blocks fifth-place exact tie',()=>expect(academicMeritRanking(Array.from({length:6},(_,i)=>({...merit,studentId:String(i),durationMs:Math.min(i,4)}))).status).toBe('REVIEW_REQUIRED'));
 it('rejects duplicate student',()=>expect(()=>academicMeritRanking([merit,merit])).toThrow());
 it('limits winners to five',()=>expect(academicMeritRanking(Array.from({length:6},(_,i)=>({...merit,studentId:String(i),durationMs:i}))).winners).toHaveLength(5));
});
describe('gallery',()=>{
 it('allows active download',()=>expect(certificateGallery('a',[cert])[0].downloadAllowed).toBe(true));
 it('blocks revoked download',()=>expect(certificateGallery('a',[{...cert,status:'REVOKED'}])[0].downloadAllowed).toBe(false));
 it('rejects other owner',()=>expect(()=>certificateGallery('b',[cert])).toThrow());
 it('rejects duplicate',()=>expect(()=>certificateGallery('a',[cert,cert])).toThrow());
 it('omits private verification code',()=>expect(certificateGallery('a',[cert])[0]).not.toHaveProperty('verificationCode'));
});
describe('public verification',()=>{
 it('returns only public fields',()=>expect(publicCertificateView(cert.verificationCode,cert)).toEqual({verified:true,type:cert.type,standard:4,issuedAt:cert.issuedAt}));
 it('hides revoked records',()=>expect(publicCertificateView(cert.verificationCode,{...cert,status:'REVOKED'})).toEqual({verified:false}));
 it('hides wrong code records',()=>expect(publicCertificateView('b'.repeat(48),cert)).toEqual({verified:false}));
});
describe('monthly eligibility',()=>{
 it('selects eligible winner',()=>expect(monthlyTopperPreview(monthly).winner?.studentId).toBe('a'));
 it('rejects exactly 80 percent',()=>expect(monthlyTopperPreview({...monthly,participants:[{...row,score:20}]}).winner).toBeNull());
 it('rejects missed required test',()=>expect(monthlyTopperPreview({...monthly,participants:[{...row,requiredCount:2}]}).winner).toBeNull());
 it('blocks unverified roster',()=>expect(monthlyTopperPreview({...monthly,rosterVerified:false}).winner).toBeNull());
 it('blocks open month',()=>expect(monthlyTopperPreview({...monthly,monthClosed:false}).winner).toBeNull());
 it('blocks exact tie',()=>expect(monthlyTopperPreview({...monthly,participants:[row,{...row,studentId:'b'}]}).winner).toBeNull());
});
describe('annual eligibility',()=>{
 it('selects eligible champion',()=>expect(annualRecognitionPreview(annual).proposedChampion?.studentId).toBe('a'));
 it('rejects exactly 80 percent',()=>expect(annualRecognitionPreview({...annual,participants:[{...row,score:20}]}).proposedChampion).toBeNull());
 it('rejects incomplete participation',()=>expect(annualRecognitionPreview({...annual,participants:[{...row,requiredCount:2}]}).proposedChampion).toBeNull());
 it('blocks open year',()=>expect(annualRecognitionPreview({...annual,yearClosed:false}).proposedChampion).toBeNull());
 it('blocks unverified requirements',()=>expect(annualRecognitionPreview({...annual,requirementsVerified:false}).proposedChampion).toBeNull());
 it('blocks exact tie',()=>expect(annualRecognitionPreview({...annual,participants:[row,{...row,studentId:'b'}]}).proposedChampion).toBeNull());
});
describe('revocation transaction mock',()=>{
 function fixture(status:string){const update=vi.fn(),create=vi.fn();const db={collection:()=>({doc:()=>({})}),runTransaction:async(fn:any)=>fn({get:async()=>({exists:true,data:()=>({status})}),update,create})} as unknown as Firestore;return {db,update,create};}
 it('writes revocation and audit',async()=>{const f=fixture('ACTIVE');expect(await revokeCertificate(f.db,cert.id,'admin','reason')).toEqual({status:'REVOKED'});expect(f.update).toHaveBeenCalledOnce();expect(f.create).toHaveBeenCalledOnce();});
 it('does not duplicate audit on replay',async()=>{const f=fixture('REVOKED');expect(await revokeCertificate(f.db,cert.id,'admin','reason')).toEqual({status:'ALREADY_REVOKED'});expect(f.create).not.toHaveBeenCalled();});
 it('rejects invalid reason',async()=>{const f=fixture('ACTIVE');await expect(revokeCertificate(f.db,cert.id,'admin',' ')).rejects.toThrow();expect(f.update).not.toHaveBeenCalled();});
});
