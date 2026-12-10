import {describe,it,expect} from 'vitest';
import type {Firestore} from 'firebase-admin/firestore';
import {registerVerifiedCertificate,verifyRegisteredCertificate} from './certificate-persistence-v12';
import {certificateKey} from './recognition-certificate-v12';
const scope={studentId:'student-a',type:'PERFECT_SCORE' as const,standard:4,scopeId:'event-a'};
function fixture(){
 const records=new Map<string,any>();
 let queue=Promise.resolve();
 const db={collection:(name:string)=>({doc:(id:string)=>name+'/'+id}),runTransaction:(work:(tx:any)=>Promise<any>)=>{
 const result=queue.then(async()=>{
 const pending=new Map<string,any>();
 const value=await work({get:async(key:string)=>({exists:records.has(key),data:()=>records.get(key)}),create:(key:string,data:any)=>{if(records.has(key)||pending.has(key))throw Error('Duplicate');pending.set(key,data);}});
 pending.forEach((v,k)=>records.set(k,v));return value;
 });
 queue=result.then(()=>undefined,()=>undefined);return result;
 }};
 return {db:db as unknown as Firestore,records};
}
describe('certificate registry serialized transaction model',()=>{
 it('registers one certificate and lookup for repeated requests',async()=>{
 const {db,records}=fixture();const a=await registerVerifiedCertificate(db,scope);const b=await registerVerifiedCertificate(db,scope);
 expect(a.status).toBe('REGISTERED');expect(b.status).toBe('ALREADY_REGISTERED');expect(a.id).toBe(b.id);expect(records.size).toBe(2);
 });
 it('deduplicates 50 concurrent callers in serialized model',async()=>{
 const {db,records}=fixture();const results=await Promise.all(Array.from({length:50},()=>registerVerifiedCertificate(db,scope)));
 expect(results.filter(r=>r.status==='REGISTERED')).toHaveLength(1);expect(new Set(results.map(r=>r.id)).size).toBe(1);expect(records.size).toBe(2);
 });
 it('rejects revoked certificates',async()=>{
 const {db,records}=fixture();const a=await registerVerifiedCertificate(db,scope);if(a.status!=='REGISTERED')throw Error('Expected registration');
 expect((await verifyRegisteredCertificate(db,a.verificationCode)).verified).toBe(true);
 const key='academicCertificatesV12/'+certificateKey(scope);records.set(key,{...records.get(key),status:'REVOKED'});
 expect((await verifyRegisteredCertificate(db,a.verificationCode)).verified).toBe(false);
 });
 it('rejects unknown codes',async()=>{const {db}=fixture();expect((await verifyRegisteredCertificate(db,'a'.repeat(48))).verified).toBe(false);});
});
