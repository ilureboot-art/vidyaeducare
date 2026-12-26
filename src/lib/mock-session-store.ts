import {regularWindow} from '@/lib/season';
import {adminDb} from '@/firebase/admin-init';
import {RequestAuthError} from '@/lib/server-auth';
import {activeParent} from '@/lib/quiz-clash-access-policy';
import {getMockTestAccess} from '@/lib/mock-test-access';
import {mockClose} from '@/lib/mock-window';
import {publicQuestions,scoreMock,type MockQuestion} from '@/lib/mock-runtime-security';
import {createHash} from 'node:crypto';
import {sharedMockMediumAllowed} from '@/lib/shared-mock-scope';
import {exactSharedReviewedBank} from '@/lib/shared-mock-reviewed-bank';
import {isS6Scope,s6ScopeVariant,s6MediumAllowed,S6_VARIANTS,s6TestId} from '@/lib/s6-english-scope';
import {exactS6Bank,exactS6Audit} from '@/lib/s6-english-reviewed-bank';

const invalid=()=>new RequestAuthError('Mock attempt unavailable',409);
const safe=(v:unknown):v is string=>typeof v==='string'&&/^[-\w]{1,128}$/.test(v);
export async function mockSession(owner:string|null,body:Record<string,unknown>){
 const {studentId,testId,action}=body;
 if(!safe(studentId)||!safe(testId)||!['start','answer','finalize','status','review'].includes(String(action)))throw invalid();
 const key=createHash('sha256').update(JSON.stringify([studentId,testId])).digest('hex');
 const ref=adminDb.collection('mockAttemptsV122').doc(key);
 const resultRef=adminDb.collection('testResults').doc(studentId+'-'+testId);
 return adminDb.runTransaction(async tx=>{
  const parent=owner?(await tx.get(adminDb.collection('users').doc(owner))).data():undefined;
  const student=(await tx.get(adminDb.collection('students').doc(studentId))).data();
  if(!student||(owner!==null&&(!activeParent(parent)||student.parentId!==owner||student.archived)))throw new RequestAuthError('Forbidden',403);
  const prior=(await tx.get(ref)).data();
  if(owner!==null&&prior&&prior.owner!==owner)throw new RequestAuthError('Forbidden',403);
  const historical=(await tx.get(resultRef)).data();
  if(historical){
   if(historical.studentId!==studentId||historical.testId!==testId)throw invalid();
   const result={score:historical.score,rawScore:historical.rawScore,totalQuestions:historical.totalQuestions};
   // Keys are never returned while an attempt is active. Historical records
   // without a private session snapshot are not assigned fabricated answers.
   if(action==='review'&&prior?.status==='FINALIZED'&&prior.owner===owner&&
      historical.serverVerified===true&&Array.isArray(prior.questions)){
     const questions=prior.questions as MockQuestion[];
     return {status:'FINALIZED',result,metadata:prior.metadata??null,review:questions.map(q=>({
       ...publicQuestions([q])[0],
       correctIndex:q.options[prior.language as 'en'|'mr'].indexOf(q.correctAnswer[prior.language as 'en'|'mr']),
       selectedIndex:prior.answers?.[q.id]??null,
     }))};
   }
   return {status:'FINALIZED',result,reviewUnavailable:action==='review'};
  }
  const now=Date.now();
  if(owner===null&&(!prior||action!=='status'||now<prior.deadline))throw invalid();
  if(!prior){
   if(!owner||action!=='start')throw invalid();
   const test=(await tx.get(adminDb.collection('scheduledTests').doc(testId))).data();
   if(!test)throw invalid();
   const s6=isS6Scope({...test,id:testId});
   const variant=s6?s6ScopeVariant({...test,id:testId}):undefined;
   const shared=!s6&&test.sharedAcademicScope!==undefined;
   if((s6?process.env.ENABLE_S6_ENGLISH_ADMISSION:shared?process.env.ENABLE_V122_SHARED_S45_ADMISSION:process.env.ENABLE_SECURE_MOCK_ADMISSION)!=='1')throw invalid();
   if(s6&&(!variant||!s6MediumAllowed({...test,id:testId},student.academic?.language)))throw invalid();
   if(student.academic?.completed||!safe(test.testSetId)||test.cancelled||test.standard!==student.academic?.standard||test.board!==student.academic?.board||
     (!s6&&(shared?!sharedMockMediumAllowed(test,student.academic?.language):(test.medium&&test.medium!==student.academic?.language))))throw invalid();
   const access=getMockTestAccess(false,{dateTime:test.dateTime,accessCategory:test.accessCategory},s6?undefined:student.mockTestEntitlement,new Date(now));
   if(!access.hasAccess)throw new RequestAuthError('Ineligible',403);
   const start=Date.parse(test.dateTime),end=mockClose({dateTime:test.dateTime,duration:test.duration,closesAt:test.closesAt}).getTime();
   if(now<end&&!regularWindow(start,end,test.summerExceptionApproved===true))throw invalid();
   if(['11th','12th'].includes(test.standard)&&(!student.academic.stream||test.stream!==student.academic.stream))throw invalid();
   const duration=test.duration||30;
   if(!Number.isFinite(start)||!Number.isFinite(end)||now<start||!Number.isInteger(duration)||duration<1||duration>300||(now<end&&now+duration*60000>end))throw invalid();
   const bank=(await tx.get(adminDb.collection('testSets').doc(test.testSetId))).data();
   if(s6){
    if(!variant||now>=end||!exactS6Bank(variant,bank)||!exactS6Audit(bank,(await tx.get(adminDb.doc('adminAuditLogs/'+test.revision))).data()))throw invalid();
    const chapterEvidence=(rows:unknown)=>Array.isArray(rows)?rows.map(c=>[c?.part,c?.number,c?.en,c?.mr,c?.concepts]):null;
    if(JSON.stringify(chapterEvidence(test.chapters))!==JSON.stringify(chapterEvidence(bank.chapters)))throw invalid();
    const other=S6_VARIANTS.find(v=>v.code!==variant.code)!;
    const otherId=s6TestId(other),otherKey=createHash('sha256').update(JSON.stringify([studentId,otherId])).digest('hex');
    if((await tx.get(adminDb.doc('mockAttemptsV122/'+otherKey))).exists||(await tx.get(adminDb.doc('testResults/'+studentId+'-'+otherId))).exists)throw invalid();
   }
   if(shared&&(!exactSharedReviewedBank(bank)||bank.id!==test.testSetId||bank.academicRevision!==test.revision||bank.standard!==test.standard||bank.subject!==test.subject))throw invalid();
   const questions=bank?.questions as MockQuestion[]|undefined;
   const language=!s6&&student.academic?.language==='Marathi'?'mr':'en';
   if(test.v122&&(test.approval!=='APPROVED'||test.published!==true||duration!==20))throw invalid();
   if(!Array.isArray(questions)||questions.length>100||(test.v122&&questions.length!==25))throw invalid();
   scoreMock(questions,{},language);
   const verifiedChapters=Array.isArray(test.chapters)&&test.chapters.every((chapter:Record<string,unknown>)=>
     typeof chapter.number==='string'&&chapter.number.trim()&&
     typeof chapter.en==='string'&&chapter.en.trim()&&
     typeof chapter.mr==='string'&&chapter.mr.trim()&&
     typeof chapter.part==='string'&&chapter.part.trim())
     ? test.chapters.map((chapter:{number:string;en:string;mr:string;part:string})=>({
         number:chapter.number,part:chapter.part,en:chapter.en,mr:chapter.mr,
       })):null;
   const metadata={standard:String(test.standard),subject:String(test.subject??''),
     testSetId:test.testSetId,chapters:verifiedChapters,chapterReviewRequired:verifiedChapters===null,...(s6?{contentLanguage:'en'}:{})};
   if(access.reason==='subscribed'&&!(Date.parse(student.mockTestEntitlement?.expiresAt)>Date.now()))throw invalid();
   const deadline=now+duration*60000;
   tx.create(ref,{owner,studentId,testId,questions,language,answers:{},metadata,startedAt:now,deadline,expiresAt:deadline,status:'ACTIVE',accessType:access.accessType,isLive:now<end,testName:test.testSetName||test.subject||testId});
   return {status:'ACTIVE',questions:publicQuestions(questions),answers:{},metadata,deadline,serverTime:now};
  }
  if(prior.status!=='ACTIVE')throw invalid();
  const questions=prior.questions as MockQuestion[];
  const answers={...prior.answers} as Record<string,number>;
  if(now>=prior.deadline||action==='finalize'){
   const result={...scoreMock(questions,answers,prior.language),studentId,testId,studentName:student.name||'',testName:prior.testName,answers,date:new Date(now).toISOString(),isLive:prior.isLive,accessType:prior.accessType,testWindowStatus:'COMPLETED',eligibilityReason:'SECURE_RUNTIME_FINANCIAL_HOLD',timeTaken:String(Math.floor((Math.min(now,prior.deadline)-prior.startedAt)/1000)),serverVerified:true};
   tx.create(resultRef,result);
   tx.update(ref,{status:'FINALIZED',expiresAt:null,finalizedAt:now});
   return {status:'FINALIZED',result};
  }
  if(action==='answer'){
   const {questionId,index}=body;
   const q=questions.find(q=>q.id===questionId);
   if(!q||!safe(questionId)||typeof index!=='number'||!Number.isInteger(index)||index<0||index>=q.options[prior.language as 'en'|'mr'].length)throw invalid();
   answers[questionId]=index;
   tx.update(ref,{answers});
  }
  return {status:'ACTIVE',questions:publicQuestions(questions),answers,metadata:prior.metadata??null,deadline:prior.deadline,serverTime:now};
 });
}
