import type {Firestore} from 'firebase-admin/firestore';
// Internal server primitive. Caller must authenticate and authorize an administrator.
export async function revokeCertificate(db:Firestore,id:string,actorUid:string,reason:string){
 if(!/^[a-f0-9]{64}$/.test(id)||!actorUid.trim()||!reason.trim()||reason.length>1000)throw Error('Invalid revocation request');
 const ref=db.collection('academicCertificatesV12').doc(id);
 const audit=db.collection('adminAuditLogs').doc();
 return db.runTransaction(async tx=>{
 const snapshot=await tx.get(ref);
 if(!snapshot.exists)throw Error('Certificate not found');
 const record=snapshot.data()!;
 if(record.status==='REVOKED')return {status:'ALREADY_REVOKED' as const};
 if(record.status!=='ACTIVE')throw Error('Invalid certificate status');
 const revokedAt=new Date().toISOString();
 tx.update(ref,{status:'REVOKED',revokedAt,revokedBy:actorUid,revocationReason:reason.trim()});
 tx.create(audit,{action:'ACADEMIC_CERTIFICATE_REVOKED',certificateId:id,actorUid,reason:reason.trim(),createdAt:revokedAt});
 return {status:'REVOKED' as const};
 });
}
