import {NextRequest,NextResponse} from 'next/server';
import {adminDb} from '@/firebase/admin-init';
import {verifyRequester,RequestAuthError} from '@/lib/server-auth';
import {activeParent,competitionStandard} from '@/lib/quiz-clash-access-policy';
import {progression} from '@/lib/season';
import {isDeepStrictEqual} from 'node:util';
import {z} from 'zod';

const id=z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/);
const input=z.object({
 action:z.enum(['request','confirm','verify','monitor','correct']),
 students:z.array(z.object({studentId:id,year:z.number().int().min(2000).max(2099),
  stream:z.enum(['Arts','Commerce','Science','']).default(''),evidence:id.optional(),curriculum:id.optional()})).min(1).max(25)
});
const reject=()=>new RequestAuthError('Check ownership, progression evidence and verified curriculum.',409);
export async function POST(req:NextRequest){
 try{
  const {action,students}=input.parse(await req.json());
  const admin=action==='verify'||action==='monitor'||action==='correct';
  const actor=await verifyRequester(req,admin);
  if(new Set(students.map(x=>x.studentId)).size!==students.length||(!admin&&students.length!==1))throw reject();
  const results=await adminDb.runTransaction(async tx=>{
   const writes:Array<()=>void>=[];
   const statuses=[];
   if(!admin&&!activeParent((await tx.get(adminDb.collection('users').doc(actor.uid))).data()))throw reject();
   for(const item of students){
    const {studentId,year}=item;
    const ref=adminDb.collection('students').doc(studentId);
    const child=(await tx.get(ref)).data();
    if(!child||child.archived||!child.parentId||(!admin&&child.parentId!==actor.uid))throw reject();
    const academic=child.academic;
    if(action==='monitor'){
     const e=child.mockTestEntitlement;
     statuses.push({studentId,status:e?.status??'NONE',expiresAt:e?.expiresAt??null,expired:Date.parse(e?.expiresAt)<=Date.now()});
     continue;
    }
    const history=ref.collection('academicPromotions').doc(String(year));
    const prior=(await tx.get(history)).data();
    if(action==='correct'){
     if(!item.evidence||actor.uid===child.parentId||!prior||prior.parentId!==child.parentId)throw reject();
     const record=history.collection('corrections').doc(item.evidence);
     if((await tx.get(record)).exists){statuses.push({studentId,status:'CORRECTED'});continue;}
     if(!prior.previous||!['VERIFIED','REQUESTED','CONFIRMED'].includes(prior.status))throw reject();
     const applied=prior.status==='VERIFIED';
     if(applied){
      if(!isDeepStrictEqual(academic,prior.target))throw reject();
      const later=await tx.get(ref.collection('academicPromotions').doc(String(year+1)));
      if(later.exists)throw reject();
      for(const collection of ['mockAttemptsV122','quizClashAttemptsV122','quizClashGKAttempts']){
       const attempts=await tx.get(adminDb.collection(collection).where('studentId','==',studentId));
       if(attempts.docs.some(d=>d.createTime.toMillis()>=prior.at||
          d.get('status')==='ACTIVE'||d.get('state.status')==='ACTIVE'))throw reject();
      }
     }
     const audit={action:'ACADEMIC_CORRECTION',status:'CORRECTED',studentId,year,actor:actor.uid,at:Date.now(),evidence:item.evidence};
     writes.push(()=>{
      tx.create(record,{...audit,original:prior});
      if(applied)tx.update(ref,{academic:prior.previous});
      tx.update(history,audit);
      tx.create(adminDb.collection('adminAuditLogs').doc(),audit);
     });
     statuses.push({studentId,status:audit.status});continue;
    }
    const status=action==='verify'?'VERIFIED':action==='confirm'?'CONFIRMED':'REQUESTED';
    if(prior?.status===status&&prior.parentId===child.parentId&&prior.stream===item.stream){
     if(status==='VERIFIED'&&(prior.evidence!==item.evidence||(!prior.target?.completed&&prior.target?.curriculumId!==item.curriculum)))throw reject();
     statuses.push({studentId,status});continue;
    }
    const grade=competitionStandard(academic?.standard);
    if(!grade||academic.completed||academic.academicYear!==year+'-'+(year+1)||
       (grade!==10&&item.stream))throw reject();
    const next=progression(grade,year,grade===11?academic.stream:item.stream);
    const stamp={actor:actor.uid,at:Date.now(),studentId,year,status};
    if(action==='request'){
     if(prior&&prior.status!=='CORRECTED')throw reject();
     writes.push(()=>tx.set(history,{...stamp,parentId:child.parentId,previous:academic,stream:item.stream}));
    }else{
     if(!prior||prior.parentId!==child.parentId||prior.stream!==item.stream||
        prior.previous.standard!==academic.standard||prior.previous.stream!==academic.stream||
        prior.previous.board!==academic.board||prior.status!==(admin?'CONFIRMED':'REQUESTED'))throw reject();
     if(!admin)writes.push(()=>tx.update(history,stamp));
     else{
      if(!item.evidence||actor.uid===child.parentId)throw reject();
      let target={...academic,...next,previousStandard:academic.standard};
      if(!next.completed){
       if(!item.curriculum)throw reject();
       const c=(await tx.get(adminDb.collection('verifiedCurricula').doc(item.curriculum))).data();
       if(!c||c.approval!=='APPROVED'||!c.revision||c.standard!==next.standard||
          c.stream!==next.stream||c.board!==academic.board||c.medium!==academic.language||
          c.academicYear!==next.academicYear||!Array.isArray(c.subjects)||!c.subjects.length||
          !c.subjects.every((s:unknown)=>typeof s==='string'&&s.trim()))throw reject();
       target={...target,subjects:c.subjects,curriculumRevision:c.revision,curriculumId:item.curriculum};
      }
      writes.push(()=>{
       tx.update(ref,{academic:target});
       tx.update(history,{...stamp,target,evidence:item.evidence});
      });
     }
    }
    writes.push(()=>tx.create(adminDb.collection('adminAuditLogs').doc(),{...stamp,action:'ACADEMIC_'+status}));
    statuses.push({studentId,status});
   }
   for(const write of writes)write();
   return statuses;
  });
  return NextResponse.json(results,{headers:{'Cache-Control':'no-store'}});
 }catch(e){return NextResponse.json({error:'Progression unavailable'},{status:e instanceof RequestAuthError?e.status:409});}
}
