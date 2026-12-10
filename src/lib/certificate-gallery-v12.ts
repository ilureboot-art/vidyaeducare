import {certificateKey,type CertificateScope,type CertificateRecord} from './recognition-certificate-v12';
export type GalleryRecord=CertificateScope&CertificateRecord&{id:string};
export function certificateGallery(studentId:string,records:readonly GalleryRecord[]){
 if(!studentId.trim())throw Error('Invalid student');
 const seen=new Set<string>();
 return records.map(r=>{
 if(r.studentId!==studentId||r.id!==certificateKey(r)||seen.has(r.id)||!['ACTIVE','REVOKED'].includes(r.status)||!Number.isFinite(Date.parse(r.issuedAt))||!/^[a-f0-9]{48}$/.test(r.verificationCode))throw Error('Invalid certificate record');
 seen.add(r.id);
 return {id:r.id,type:r.type,standard:r.standard,issuedAt:r.issuedAt,status:r.status,downloadAllowed:r.status==='ACTIVE'};
 }).sort((a,b)=>Date.parse(b.issuedAt)-Date.parse(a.issuedAt)||a.id.localeCompare(b.id));
}
