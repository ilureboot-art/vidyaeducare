import {NextRequest,NextResponse} from 'next/server';
import {FieldValue,Timestamp} from 'firebase-admin/firestore';
import {createHash} from 'node:crypto';
import {adminDb} from '@/firebase/admin-init';
import {verifyRequester,RequestAuthError} from '@/lib/server-auth';
import {S6_SCOPE,S6_SOURCE,S6_START,S6_CLOSE,S6_VARIANTS,s6TestId,s6Revision} from '@/lib/s6-english-scope';
import {makeS6Bank,normalizedS6Stem} from '@/lib/s6-english-reviewed-bank';

const blocked=(message:string)=>new RequestAuthError(message,409);
const start=Date.parse(S6_START),close=Date.parse(S6_CLOSE);
export async function POST(req:NextRequest){
 try{
  const actor=await verifyRequester(req,true);
  const payload=await req.json();
  if(!payload||payload.reviewed!==true||!Array.isArray(payload.banks)||payload.banks.length!==2)throw blocked('Explicit question-level academic attestation for both variants required');
  const banks=S6_VARIANTS.map(v=>{
   const matches=payload.banks.filter((b:{code?:unknown})=>b?.code===v.code);
   if(matches.length!==1)throw blocked('Both distinct textbook variants are required');
   return makeS6Bank(v,matches[0].questions,matches[0].reviewRef);
  });
  const schedules=S6_VARIANTS.map((v,i)=>({id:s6TestId(v),testSetId:banks[i].id,testSetName:banks[i].name,
   board:'SSC',standard:'6th',subject:'English',subjectId:'english',medium:v.medium,supportedMediums:[...v.supportedMediums],
   sharedAcademicScope:S6_SCOPE,chapters:banks[i].chapters,setNumber:banks[i].setNumber,revision:s6Revision(v),
   duration:20,dateTime:S6_START,originalDate:S6_START,closesAt:S6_CLOSE,v122:true,approval:'APPROVED',published:true,status:'PUBLISHED',
   accessCategory:'FREE',questionCount:25,maxMarks:25,contentLanguage:'en'}));
  const result=await adminDb.runTransaction(async tx=>{
   if(Date.now()>=start)throw blocked('The approved Jan 3 slot is no longer a future schedule');
   const [existing,sets,tournaments,numericTournaments]=await Promise.all([
    tx.get(adminDb.collection('scheduledTests').where('standard','==','6th')),
    tx.get(adminDb.collection('testSets').where('standard','==','6th')),
    tx.get(adminDb.collection('quizClashTournaments').where('standard','==','6th')),
    tx.get(adminDb.collection('quizClashTournaments').where('standard','==','6'))
   ]);
   const verifyWindow=(d:FirebaseFirestore.QueryDocumentSnapshot)=>{
    const row=d.data();
    if(row.cancelled===true||row.status==='CANCELLED')return;
    if(row.board&&row.board!=='SSC')return;
    const x=Date.parse(row.dateTime),y=Date.parse(row.closesAt),duration=Number(row.duration);
    if(!Number.isFinite(x))throw blocked('Unverified existing window '+d.id);
    if(x>=close||x+300*60000<start&&!Number.isFinite(y))return;
    if(!Number.isFinite(y)&&(!Number.isInteger(duration)||duration<1||duration>300))throw blocked('Unverified existing closing time '+d.id);
    const until=Math.max(Number.isFinite(y)?y:0,x+(Number.isFinite(duration)?duration:0)*60000);
    if(x<close&&start<until)throw blocked('Overlapping existing Grade 6 window '+d.id);
   };
   [...existing.docs,...tournaments.docs,...numericTournaments.docs].forEach(verifyWindow);
   const qids=new Set(banks.flatMap(b=>b.questions.map(q=>q.id)));
   const stems=new Set(banks.flatMap(b=>b.questions.map(q=>normalizedS6Stem(q.text.en))));
   if(qids.size!==50||stems.size!==50)throw blocked('Repeated question IDs or stems');
   for(const d of sets.docs){
    for(const q of d.get('questions')??[]){
     if(qids.has(q.id)||[q.text?.en,q.text?.mr].some(s=>typeof s==='string'&&stems.has(normalizedS6Stem(s))))
      throw blocked('Existing regular question collision '+d.id);
    }
   }
   for(const s of schedules){
    for(const ref of [adminDb.doc('scheduledTests/'+s.id),adminDb.doc('testSets/'+s.testSetId),adminDb.doc('adminAuditLogs/'+s.revision)])
     if((await tx.get(ref)).exists)throw blocked('Existing exact release ID; use read-only verification, not overwrite');
    for(const collection of ['testResults','testAttempts','mockAttemptsV122','leaderboard']){
      if(!(await tx.get(adminDb.collection(collection).where('testId','==',s.id).limit(1))).empty)throw blocked('Existing participation');
    }
   }
   const digest=createHash('sha256').update(JSON.stringify({schedules,review:banks.map(b=>({id:b.id,reviewRef:b.reviewRef,sourceDigest:b.sourceDigest,mappingDigest:b.mappingDigest})),inventory:[...existing.docs,...sets.docs,...tournaments.docs,...numericTournaments.docs].map(d=>[d.ref.path,d.updateTime.toMillis()]).sort()})).digest('hex');
   if(payload.confirm!==undefined){
    if(process.env.ENABLE_S6_ENGLISH_PUBLICATION!=='1')throw blocked('Scoped publication is on release hold');
    if(payload.confirm!==digest)throw blocked('Review a new exact preview');
    const freeze=(await tx.get(adminDb.doc('configs/legacyAdmissionFreezeV122'))).data();
    if(!freeze||freeze.ownerNoActiveSessionsAttested!==true||freeze.ownerPracticeCutoffAcknowledged!==true||
       typeof freeze.submissionDeadline?.toMillis!=='function'||freeze.submissionDeadline.toMillis()>Date.now())throw blocked('Legacy drain evidence required');
    if(Date.now()>=start)throw blocked('The approved slot is starting');
    for(let i=0;i<schedules.length;i++){
     const b=banks[i],s=schedules[i];
     tx.create(adminDb.doc('testSets/'+b.id),b);
     tx.create(adminDb.doc('scheduledTests/'+s.id),{...s,startsAt:Timestamp.fromMillis(start),availabilityEndsAt:Timestamp.fromMillis(close),lastModifiedBy:actor.uid,createdAt:FieldValue.serverTimestamp()});
     tx.create(adminDb.doc('adminAuditLogs/'+s.revision),{action:'approve_s6_english_mock',academicReviewAttested:true,entityId:b.id,actorUid:actor.uid,sourceCommit:S6_SOURCE,reviewRef:b.reviewRef,sourceDigest:b.sourceDigest,mappingDigest:b.mappingDigest,questionIds:b.questions.map(q=>q.id),scheduleId:s.id,createdAt:FieldValue.serverTimestamp()});
    }
   }
   return {digest,dryRun:payload.confirm===undefined,schedules};
  });
  return NextResponse.json(result,{headers:{'Cache-Control':'no-store'}});
 }catch(e){
  return NextResponse.json({error:e instanceof RequestAuthError?e.message:'Exact approved banks or schedule inventory unavailable'},{status:e instanceof RequestAuthError?e.status:409,headers:{'Cache-Control':'no-store'}});
 }
}
