import {globalGKAdmission,scopedSummerEventAllowed,scopedSummerSnapshotAllowed} from '@/lib/summer-gk-admission';
import {regularWindow} from '@/lib/season';
import {adminDb} from '@/firebase/admin-init';
import {RequestAuthError} from '@/lib/server-auth';
import {accessRecord,activeParent,competitionStandard} from '@/lib/quiz-clash-access-policy';
import {transition,type SessionAction} from '@/lib/quiz-session-v122';
import {validPair} from '@/lib/academic-v122';
import type {Candidate} from '@/lib/mixed-v122';
import type {QuizState} from '@/lib/quizclash-assessment-v12';
import {createHash} from 'node:crypto';

const invalid=()=>new RequestAuthError('Attempt unavailable',409);
const safe=(id:unknown):id is string=>typeof id==='string'&&/^[-\w]{1,128}$/.test(id);
export const attempts=adminDb.collection('quizClashAttemptsV122');

export const seasonalAttempts=adminDb.collection("quizClashGKAttempts");
export async function session(eventId:string,studentId:string,command:SessionAction,owner:string|null,gk=false){
  if(!safe(eventId)||!safe(studentId)||(!owner&&command.action!=='status')) throw invalid();
  const key=createHash('sha256').update(JSON.stringify([eventId,studentId])).digest('hex');
  const ref=(gk?seasonalAttempts:attempts).doc(key);
  const event=adminDb.collection(gk?'quizClashGKEvents':'quizClashTournaments').doc(eventId);
  return adminDb.runTransaction(async tx=>{
    const prior=(await tx.get(ref)).data();
    if(prior&&(prior.eventId!==eventId||prior.studentId!==studentId)) throw invalid();
    const draft=(await tx.get(event)).data();
    let paidUntil:number|undefined;
    let scopedSummer=false;
    if(owner){
      const parent=(await tx.get(adminDb.collection('users').doc(owner))).data();
      const student=(await tx.get(adminDb.collection('students').doc(studentId))).data();
      if(!activeParent(parent)||!student||student.parentId!==owner||student.archived||
        (prior&&prior.owner!==owner)) throw new RequestAuthError('Forbidden',403);
      if(!prior){
        const broadAdmission=gk?globalGKAdmission():process.env.ENABLE_V122_QUIZ_ADMISSION==='1';
        scopedSummer=gk&&!broadAdmission&&scopedSummerEventAllowed(eventId,draft);
        if(student.academic?.completed||(!broadAdmission&&!scopedSummer)||!draft||draft.status!=='PUBLISHED'||
          draft.published!==true||draft.cancelled||draft.approval!=='APPROVED'||draft.revision!==draft.frozenRevision||
          !competitionStandard(draft.standard)||competitionStandard(draft.standard)!==competitionStandard(student.academic?.standard)||draft.duration!==20) throw invalid();
        const policy=(await tx.get(adminDb.collection('quizClashAccessConfig').doc('policy'))).data();
        const grant=(await tx.get(adminDb.collection('quizClashAccessApprovals').doc(studentId))).data();
        const access=accessRecord(studentId,student,policy?.mode,grant,Date.now());
        if(draft.accessCategory==='PAID') paidUntil=Date.parse(student.mockTestEntitlement?.expiresAt);
        if(access.decision!=='ELIGIBLE'||(draft.accessCategory==='PAID'&&!access.paid))
          throw new RequestAuthError('Ineligible',403);
      }
    }else if(!prior) throw invalid();
    if(prior?.state?.status==='FINALIZED') return {state:prior.state,result:prior.result};
    const revision=prior?.revision??draft?.frozenRevision;
    if(!safe(revision)) throw invalid();
    const snapshot=(await tx.get(event.collection('curriculumRevisions').doc(revision))).data();
    if(!snapshot||!snapshot.digest||snapshot.digest!==(prior?.digest??draft?.curriculumDigest)||
      snapshot.scope?.id!==eventId||snapshot.scope.revision!==revision) throw invalid();
    if(scopedSummer&&!scopedSummerSnapshotAllowed(eventId,draft,snapshot)) throw invalid();
    const {start}=snapshot.scope;
    const end=snapshot.endsAt;
    if(!prior&&(snapshot.scope.standard!==draft?.standard||start!==Date.parse(draft?.dateTime)||
      end!==Date.parse(draft?.closesAt)||
      (gk&&snapshot.scope.competitionMode!==draft?.competitionMode))) throw invalid();
    if(!prior&&!gk&&!regularWindow(start,end,draft?.summerExceptionApproved===true))throw invalid();
    const questions:Candidate[]=snapshot.questions;
    if(!Array.isArray(questions)||questions.some(q=>!validPair(q))) throw invalid();
    const keys=questions.map(q=>({id:q.id,optionCount:4,correctIndex:q.options.en.indexOf(q.correctAnswer.en)}));
    const now=Date.now();
    if(paidUntil!==undefined&&!(paidUntil>now))throw invalid();
    const previous:QuizState|undefined=prior?.state;
    if(previous&&now<previous.deadline&&draft?.cancelled) throw invalid();
    let next;
    try{next=transition(keys,previous,command,now,start,end);}
    catch(e){throw new RequestAuthError(e instanceof Error?e.message:'Invalid command',409);}
    const {state}=next;
    if(!prior) tx.create(ref,{eventId,studentId,owner,revision,digest:snapshot.digest,state,expiresAt:state.deadline});
    else if('result' in next){
      tx.update(ref,{state,result:next.result,expiresAt:null,finalizedAt:now});
    }else if(state!==previous) tx.update(ref,{state});
    if(!owner||state.status==='FINALIZED') return next;
    return {state,serverTime:now,questions:questions.map(({id,text,options})=>({id,text,options}))};
  });
}
