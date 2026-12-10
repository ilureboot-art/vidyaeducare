import {createHash,randomBytes} from 'node:crypto';
export const CERTIFICATE_TYPES=['PERFECT_SCORE','ACADEMIC_MERIT','MONTHLY_TOPPER','ANNUAL_CHAMPION','ACADEMIC_COMPLETION'] as const;
export type CertificateType=typeof CERTIFICATE_TYPES[number];
export type CertificateScope={studentId:string;type:CertificateType;standard:number;scopeId:string};
export function certificateKey(s:CertificateScope){
 if(!s.studentId.trim()||!s.scopeId.trim()||!CERTIFICATE_TYPES.includes(s.type)||!Number.isInteger(s.standard)||s.standard<4||s.standard>10)throw Error('Invalid certificate scope');
 return createHash('sha256').update(JSON.stringify(['CERTIFICATE_V12',s.studentId,s.type,s.standard,s.scopeId])).digest('hex');
}
export function recognitionEventKey(studentId:string,eventId:string){
 if(!studentId.trim()||!eventId.trim())throw Error('Invalid recognition scope');
 return createHash('sha256').update(JSON.stringify(['RECOGNITION_V12',studentId,eventId])).digest('hex');
}
export function newVerificationCode(){return randomBytes(24).toString('hex');}
export type CertificateRecord={verificationCode:string;type:CertificateType;standard:number;issuedAt:string;status:'ACTIVE'|'REVOKED'};
export function publicCertificateView(code:string,record:CertificateRecord|null){
 if(!/^[a-f0-9]{48}$/.test(code)||!record||record.verificationCode!==code||record.status!=='ACTIVE'||!CERTIFICATE_TYPES.includes(record.type)||!Number.isInteger(record.standard)||record.standard<4||record.standard>10||!Number.isFinite(Date.parse(record.issuedAt)))return {verified:false as const};
 return {verified:true as const,type:record.type,standard:record.standard,issuedAt:record.issuedAt};
}
