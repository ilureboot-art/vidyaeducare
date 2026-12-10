import type {Firestore} from 'firebase-admin/firestore';
import {approvedMonthlyRanking} from './monthly-participation-v2';
import {rewardDigest} from './assessment-competition-v2';
import {annualCertificateEvidence} from './annual-certificate-evidence-v12';
import {certificateKey,newVerificationCode,type CertificateScope} from './recognition-certificate-v12';
// Internal server operation; caller must authorize academic administrator.
export async function issueAnnualCertificate(db:Firestore,input:{startYear:number;standard:number;type:'ANNUAL_CHAMPION'|'ACADEMIC_COMPLETION';studentId?:string;actorUid:string}){
 const {startYear,standard,type,studentId,actorUid}=input;
 if(!Number.isInteger(startYear)||startYear<2000||startYear>2098||!Number.isInteger(standard)||standard<4||standard>10||!actorUid.trim()||!['ANNUAL_CHAMPION','ACADEMIC_COMPLETION'].includes(type))throw Error('Invalid annual scope');
 if(Date.now()<Date.parse(String(startYear+1)+'-04-01T00:15:00+05:30'))throw Error('Academic year remains open');
 return db.runTransaction(async tx=>{
 const months=[];
 for(let i=0;i<10;i++){
 const month=String(startYear+Math.floor((i+5)/12))+'-'+String((i+5)%12+1).padStart(2,'0');
 const ranking=await approvedMonthlyRanking(db,tx,month,undefined,standard);
 const group=ranking.standards.find(r=>r.standard===standard);
 if(!group)throw Error('Missing monthly evidence');
 months.push({month,revision:ranking.revision,blockers:group.blockers,participants:group.participants});
 }
 const revision=rewardDigest(months.map(m=>[m.month,m.revision]));
 const evidence=annualCertificateEvidence(startYear,standard,months,revision);
 const candidate=type==='ANNUAL_CHAMPION'?evidence.proposedChampion:evidence.completionCandidates.find(r=>r.studentId===studentId);
 if(!candidate||evidence.blockers.length)throw Error('Annual evidence not eligible');
 const scope:CertificateScope={studentId:candidate.studentId,type,standard,scopeId:String(startYear)};
 const id=certificateKey(scope),ref=db.collection('academicCertificatesV12').doc(id);
 const lock=db.collection('academicCertificatesV12').doc(rewardDigest(['ANNUAL_CHAMPION_LOCK',startYear,standard]));
 const code=newVerificationCode(),lookup=db.collection('academicCertificateVerificationV12').doc(code);
 const existing=await tx.get(ref);
 const prior=type==='ANNUAL_CHAMPION'?await tx.get(lock):null;
 if(prior?.exists&&prior.data()?.certificateId!==id)throw Error('Champion already registered; review required');
 if(existing.exists)return {id,status:'ALREADY_REGISTERED' as const};
 if((await tx.get(lookup)).exists)throw Error('Verification code collision');
 const issuedAt=new Date().toISOString();
 tx.create(ref,{...scope,verificationCode:code,issuedAt,status:'ACTIVE',revision,issuedBy:actorUid});
 tx.create(lookup,{certificateId:id});
 if(type==='ANNUAL_CHAMPION'&&!prior?.exists)tx.create(lock,{certificateId:id,recordKind:'CHAMPION_LOCK'});
 return {id,status:'REGISTERED' as const};
 });
}
