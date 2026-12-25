import {NextRequest,NextResponse} from 'next/server';
import {adminDb} from '@/firebase/admin-init';
import {verifyRequester,RequestAuthError} from '@/lib/server-auth';
import {validPair} from '@/lib/academic-v122';
import {summer,gkRequiresAcademicSubscription} from '@/lib/season';
import {createHash} from 'node:crypto';
import {approvedSummerPins} from '@/lib/summer-gk-pins';
import {pinnedSummerEventValid,pinnedSummerSnapshotValid} from '@/lib/summer-gk-admission';
import {z} from 'zod';

const id=z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/);
const hash=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const reject=()=>new RequestAuthError('Check GK approval, uniqueness, window and conflicts',409);
const bank=adminDb.collection('quizClashGKBank');
const events=adminDb.collection('quizClashGKEvents');
export async function POST(req:NextRequest){
 try{
  const actor=await verifyRequester(req,true);
  const data=await req.json();
  if(data.action==='calendar')return NextResponse.json(summer(data.year));
  if(data.action==='verifyScopedPublished'){
   const ids=Object.keys(approvedSummerPins).sort();
   const report=await adminDb.runTransaction(async tx=>{
    const eventDocs=await tx.getAll(...ids.map(key=>events.doc(key)));
    const snapshots=await tx.getAll(...ids.map(key=>events.doc(key).collection('curriculumRevisions').doc(approvedSummerPins[key].revision)));
    const rows=ids.map((key,index)=>{
     const draft=eventDocs[index].data();
     const snapshot=snapshots[index].data();
     const eventVerified=pinnedSummerEventValid(key,draft);
     const snapshotVerified=pinnedSummerSnapshotValid(key,draft,snapshot);
     return {id:key,eventExists:eventDocs[index].exists,snapshotExists:snapshots[index].exists,eventVerified,snapshotVerified};
    });
    const passed=rows.filter(row=>row.eventVerified&&row.snapshotVerified).length;
    return {readOnly:true,checked:rows.length,passed,expected:32,status:passed===32&&rows.length===32?'PASS':'HOLD',failed:rows.filter(row=>!row.eventVerified||!row.snapshotVerified).map(row=>row.id),rows};
   },{readOnly:true});
   return NextResponse.json(report,{headers:{'Cache-Control':'no-store'}});
  }
  const result=await adminDb.runTransaction(async tx=>{
   const audit=adminDb.collection('adminAuditLogs').doc();
   const stamp={actor:actor.uid,at:Date.now(),action:data.action};
   if(data.action==='approveQuestion'){
    const q=data.question;
    if(!id.safeParse(q?.id).success||!validPair(q)||!/^([4-9]|1[012])th$/.test(q.standard)||
      ![q.source,q.difficulty,q.category,q.semanticId].every(v=>typeof v==='string'&&v.trim())||
      data.verifiedBilingual!==true||data.verifiedAgeAppropriate!==true)throw reject();
    const ref=bank.doc(q.id);
    const prior=await tx.get(ref);
    const revision=hash(q);
    if(prior.exists){
      if(prior.get('revision')!==revision)throw reject();
      return {revision};
    }
    for(const field of ['en','mr','semantic']){
      const key=(field==='semantic'?q.semanticId:q.text[field]).normalize('NFKC').toLowerCase().replace(/[\p{P}\s]+/gu,'');
      if(!key)throw reject();
      tx.create(adminDb.collection('quizClashGKUnique').doc(hash([field,key])),{id:q.id});
    }
    tx.create(ref,{question:q,revision,approval:'APPROVED',...stamp});
    tx.create(audit,{...stamp,revision,id:q.id});
    return {revision};
   }
   const ids=z.array(id).length(25).parse(data.ids);
   const slot=summer(data.year).find(x=>x.id===data.id);
   if(!slot||new Set(ids).size!==25||data.action!=='publish'||!['FREE','PAID'].includes(data.accessCategory))throw reject();
   if(data.competitionMode!==undefined&&data.competitionMode!==slot.competitionMode)throw reject();
   const ref=events.doc(slot.id);
   const revision=hash([slot,ids,data.accessCategory]);
   // The legacy hash did not include competitionMode. Never overwrite an existing frozen revision.
   const {competitionMode:mode,...legacySlot}=slot;
   const legacyRevision=hash([legacySlot,ids,data.accessCategory]);
   const prior=await tx.get(ref);
   if(prior.exists){
    const frozen=prior.get('frozenRevision');
    if(frozen!==revision&&frozen!==legacyRevision)throw reject();
    return {revision:frozen};
   }
   // 4th/5th planned GK Mock and QuizClash share the existing academic entitlement.
   if(gkRequiresAcademicSubscription(slot)&&data.accessCategory!=='PAID')throw reject();
   if(slot.start<=Date.now())throw reject();
   for(const collection of ['scheduledTests','quizClashTournaments']){
    const grade=parseInt(slot.standard);
    const others=await tx.get(adminDb.collection(collection).where('standard','in',[slot.standard,grade,String(grade)]));
    for(const doc of others.docs){
     const e=doc.data();
     if(e.cancelled||!e.published)continue;
     const start=Date.parse(e.dateTime);
     const end=e.closesAt?Date.parse(e.closesAt):start+Number(e.duration)*60000;
     if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start||start<slot.end&&end>slot.start)throw reject();
    }
   }
   const docs=await tx.getAll(...ids.map(i=>bank.doc(i)));
   const questions=docs.map(d=>{
    const q=d.get('question');
    if(d.get('approval')!=='APPROVED'||q?.standard!==slot.standard||q.id!==d.id||!validPair(q))throw reject();
    return q;
   });
   const digest=hash(questions);
   tx.create(ref.collection('curriculumRevisions').doc(revision),{scope:{...slot,revision},questions,digest,endsAt:slot.end});
   tx.create(ref,{...slot,...stamp,kind:'gk',approval:'APPROVED',published:true,status:'PUBLISHED',accessCategory:data.accessCategory,
    dateTime:new Date(slot.start).toISOString(),closesAt:new Date(slot.end).toISOString(),revision,frozenRevision:revision,curriculumDigest:digest});
   tx.create(audit,{...stamp,revision,id:slot.id});
   return {revision};
  });
  return NextResponse.json(result);
 }catch(e){return NextResponse.json({error:'GK operation rejected'},{status:e instanceof RequestAuthError?e.status:409});}
}
