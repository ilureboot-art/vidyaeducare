import type {Firestore} from 'firebase-admin/firestore';
import {certificateKey,newVerificationCode,publicCertificateView,type CertificateScope,type CertificateRecord} from './recognition-certificate-v12';
// Internal only. Caller must authorize issuance and verify authoritative eligibility.
export async function registerVerifiedCertificate(db:Firestore,scope:CertificateScope){
 const id=certificateKey(scope);
 const ref=db.collection('academicCertificatesV12').doc(id);
 const code=newVerificationCode();
 const lookup=db.collection('academicCertificateVerificationV12').doc(code);
 return db.runTransaction(async tx=>{
 const existing=await tx.get(ref);
 if(existing.exists)return {id,status:'ALREADY_REGISTERED' as const};
 const collision=await tx.get(lookup);
 if(collision.exists)throw Error('Verification code collision; retry');
 const record:CertificateRecord={verificationCode:code,type:scope.type,standard:scope.standard,issuedAt:new Date().toISOString(),status:'ACTIVE'};
 tx.create(ref,{...scope,...record});
 tx.create(lookup,{certificateId:id});
 return {id,status:'REGISTERED' as const,verificationCode:code};
 });
}
export async function verifyRegisteredCertificate(db:Firestore,code:string){
 if(!/^[a-f0-9]{48}$/.test(code))return {verified:false as const};
 return db.runTransaction(async tx=>{
 const lookup=(await tx.get(db.collection('academicCertificateVerificationV12').doc(code))).data();
 if(typeof lookup?.certificateId!=='string'||!/^[a-f0-9]{64}$/.test(lookup.certificateId))return {verified:false as const};
 const record=(await tx.get(db.collection('academicCertificatesV12').doc(lookup.certificateId))).data();
 return publicCertificateView(code,record?record as CertificateRecord:null);
 },{readOnly:true});
}
