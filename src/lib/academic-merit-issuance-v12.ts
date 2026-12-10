import {createHash} from 'node:crypto';
import type {Firestore} from 'firebase-admin/firestore';
import {academicMeritRanking,type MeritRow} from './academic-merit-ranking-v12';
import {competitionEntryId,loadEventVariants,rewardDigest} from './assessment-competition-v2';
import {certificateKey,newVerificationCode} from './recognition-certificate-v12';
export class MeritEvidenceError extends Error {}
function requireEvidence(ok:unknown):asserts ok {if(!ok)throw new MeritEvidenceError('Merit evidence incomplete or ineligible');}
export async function issueAcademicMerit(db:Firestore,resultId:string,actorUid:string){
 return db.runTransaction(async tx=>{
 const result=(await tx.get(db.doc('academicResultsV2/'+resultId))).data();
 requireEvidence(result&&typeof result.competitionId==='string'&&/^[a-f0-9]{64}$/.test(result.competitionId));
 const eventId=result.competitionId;
 const event=(await tx.get(db.doc('assessmentCompetitionEventsV2/'+eventId))).data();
 requireEvidence(event&&event.scope?.id===eventId&&event.scope.standard===result.standard&&event.comparableLearningOutcomes===true&&event.comparableDifficulty===true&&Array.isArray(event.variants)&&event.variants.length>0&&event.variants.length<=3&&Date.parse(event.scope.startsAt)+900000<=Date.now());
 const variants=await loadEventVariants(db,tx,event.variants.map((v:{testId:string})=>v.testId));
 requireEvidence(rewardDigest(variants)===rewardDigest(event.variants));
 const entries=await tx.get(db.collection('assessmentCompetitionEntriesV2').where('eventId','==',eventId).limit(1001));
 requireEvidence(entries.size>0&&entries.size<=1000);
 const rows:MeritRow[]=[];
 let targetFound=false;
 for(const doc of entries.docs){
 const e=doc.data();
 requireEvidence(typeof e.studentId==='string'&&typeof e.testId==='string'&&doc.id===competitionEntryId(eventId,e.studentId)&&e.approvalRevision===rewardDigest(event)&&variants.some(v=>v.testId===e.testId&&v.medium===e.medium));
 const id=createHash('sha256').update(JSON.stringify([e.studentId,e.testId])).digest('hex');
 const [attemptSnap,resultSnap]=await tx.getAll(db.doc('academicAttemptsV2/'+id),db.doc('academicResultsV2/'+id));
 const a=attemptSnap.data(),r=resultSnap.data();
 requireEvidence(a&&r&&a.result&&rewardDigest(a.result)===rewardDigest(r)&&a.studentId===e.studentId&&a.testId===e.testId&&a.competitionId===eventId&&a.medium===e.medium&&a.parentId===e.parentId&&r.studentId===e.studentId&&r.testId===e.testId&&r.competitionId===eventId&&r.standard===result.standard&&r.parentId===e.parentId&&r.medium===e.medium&&r.max===25&&Number.isFinite(Date.parse(r.completedAt)));
 rows.push({studentId:e.studentId,score:r.score,durationMs:r.durationMs,verifiedPaid:a.policy?.access==='PAID'&&a.policy?.verifiedPaid===true&&r.access==='PAID'&&r.verifiedPaid===true,finalized:true,valid:r.rankingEligible===true});
 if(id===resultId)targetFound=true;
 }
 const ranking=academicMeritRanking(rows);
 const winner=ranking.winners.find(w=>w.studentId===result.studentId);
 requireEvidence(targetFound&&ranking.status==='READY'&&winner);
 const scope={studentId:result.studentId as string,type:'ACADEMIC_MERIT' as const,standard:result.standard as number,scopeId:eventId};
 const id=certificateKey(scope),code=newVerificationCode();
 const ref=db.doc('academicCertificatesV12/'+id),lookup=db.doc('academicCertificateVerificationV12/'+code);
 const existing=await tx.get(ref);
 if(existing.exists)return {id,status:'ALREADY_REGISTERED' as const};
 requireEvidence(!(await tx.get(lookup)).exists);
 const issuedAt=new Date().toISOString();
 tx.create(ref,{...scope,verificationCode:code,issuedAt,status:'ACTIVE',rank:winner.rank,issuedBy:actorUid,rankingRevision:rewardDigest(rows)});
 tx.create(lookup,{certificateId:id});
 return {id,status:'REGISTERED' as const};
 });
}
