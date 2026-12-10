import type {Firestore} from 'firebase-admin/firestore';
import {academicMonth,approvedMonthlyRanking} from './monthly-participation-v2';
import {monthlyTopperPreview} from './mockarena-monthly-recognition-v12';
import {certificateKey,newVerificationCode,type CertificateScope} from './recognition-certificate-v12';
import {rewardDigest} from './assessment-competition-v2';
// Internal server operation: caller must authorize academic administrator.
export async function issueMonthlyTopperCertificate(db:Firestore,month:string,standard:number,expectedRevision:string){
 const scope=academicMonth(month);
 if(!Number.isInteger(standard)||standard<4||standard>10||!/^[a-f0-9]{64}$/.test(expectedRevision))throw Error('Invalid issuance scope');
 if(Date.now()<Date.parse(scope.end)+900000)throw Error('Academic month remains open');
 return db.runTransaction(async tx=>{
 const ranking=await approvedMonthlyRanking(db,tx,month,undefined,standard);
 if(ranking.revision!==expectedRevision)throw Error('Ranking changed; refresh review');
 const group=ranking.standards.find(r=>r.standard===standard);
 if(!group||group.blockers.length||group.unresolvedTie||group.leadingCandidates.length!==1)throw Error('Ranking not ready');
 const preview=monthlyTopperPreview({month,standard,revision:ranking.revision,rosterVerified:true,monthClosed:true,blockers:group.blockers,participants:group.participants});
 if(!preview.winner||preview.winner.studentId!==group.leadingCandidates[0].studentId)throw Error('Recognition evidence mismatch');
 const certificateScope:CertificateScope={studentId:preview.winner.studentId,type:'MONTHLY_TOPPER',standard,scopeId:month};
 const id=certificateKey(certificateScope),ref=db.collection('academicCertificatesV12').doc(id);
 const lock=db.collection('academicCertificatesV12').doc(rewardDigest(['MONTHLY_TOPPER_LOCK',month,standard]));
 const existing=await tx.get(ref),prior=await tx.get(lock);
 if(prior.exists&&prior.data()?.certificateId!==id)throw Error('Monthly topper already registered; review required');
 if(existing.exists){if(!prior.exists)tx.create(lock,{certificateId:id,recordKind:'CHAMPION_LOCK'});return {id,status:'ALREADY_REGISTERED' as const};}
 const code=newVerificationCode(),lookup=db.collection('academicCertificateVerificationV12').doc(code);
 if((await tx.get(lookup)).exists)throw Error('Verification code collision');
 tx.create(ref,{...certificateScope,verificationCode:code,issuedAt:new Date().toISOString(),status:'ACTIVE',revision:ranking.revision});
 tx.create(lookup,{certificateId:id});
 if(!prior.exists)tx.create(lock,{certificateId:id,recordKind:'CHAMPION_LOCK'});
 return {id,status:'REGISTERED' as const};
 });
}
