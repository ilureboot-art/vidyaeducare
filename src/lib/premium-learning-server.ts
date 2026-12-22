import {adminDb} from '@/firebase/admin-init';
import {RequestAuthError} from '@/lib/server-auth';
import {premiumAccess,premiumFlags,learningReport,type Evidence,type Mistake,type Bilingual} from './premium-learning';
import {mockClose} from './mock-window';
import {validPair} from './academic-v122';
import {scoreMock,type MockQuestion} from './mock-runtime-security';

const safe=(v:unknown):v is string=>typeof v==='string'&&/^[-\w]{1,128}$/.test(v);
const word=(v:unknown,fallback='')=>typeof v==='string'&&v.trim()?v.trim().slice(0,150):fallback;
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const closed=(s:any,now:number)=>!!s&&!s.cancelled&&typeof s.dateTime==='string'&&Number.isInteger(s.duration)&&s.duration>0&&s.duration<=300&&(!s.closesAt||Number.isFinite(Date.parse(s.closesAt)))&&finite(mockClose(s).getTime())&&mockClose(s).getTime()<=now;
function chapterOf(value:any):Bilingual|undefined{
  // Never attribute a multi-chapter test to a single chapter.
  if(!Array.isArray(value)||value.length!==1)return undefined;
  const c=value[0];
  return word(c?.en)&&word(c?.mr)&&word(c?.number)&&word(c?.part)?{en:[c.part,c.number,c.en].join(' '),mr:[c.part,c.number,c.mr].join(' ')}:undefined;
}
async function access(uid:string,id:string){
  const [s,p]=await Promise.all([adminDb.collection('students').doc(id).get(),adminDb.collection('users').doc(uid).get()]);
  const student=s.data();
  if(!premiumAccess(student,p.data(),uid,Date.now()))throw new RequestAuthError('An active paid student subscription is required.',403);
  return student!;
}
function reviewedMistakes(questions:MockQuestion[],answers:Record<string,number>,subject:string,chapter:Bilingual|undefined,date:number,prefix:string,accuracy:number):Mistake[]{
  const result:Mistake[]=[];
  for(const q of questions){
    if(!validPair(q))continue;
    const correctIndex=q.options.en.indexOf(q.correctAnswer.en);
    const selectedIndex=Object.prototype.hasOwnProperty.call(answers,q.id)?answers[q.id]:null;
    if(selectedIndex===correctIndex||(selectedIndex!==null&&(!Number.isInteger(selectedIndex)||selectedIndex<0||selectedIndex>3)))continue;
    result.push({id:prefix+':'+q.id,subject,chapter,text:{en:q.text.en,mr:q.text.mr},options:{en:q.options.en,mr:q.options.mr},correctIndex,selectedIndex,date,difficulty:accuracy<50?3:accuracy<80?2:1});
  }
  return result;
}
export async function getPremiumLearning(uid:string,studentId:string){
  if(!safe(studentId))throw new RequestAuthError('Select a student profile.',400);
  const student=await access(uid,studentId);
  const config=await adminDb.collection('configs').doc('premiumLearning').get();
  const flags=premiumFlags(config.exists?config.data()?.features??null:undefined);
  const needReview=flags.notebook||flags.revision||flags.adaptive;
  const now=Date.now();
  const scan=async (collection:string)=>adminDb.collection(collection).where('studentId','==',studentId).limit(101).get();
  const [m,q]=await Promise.all([scan('mockAttemptsV122'),scan('quizClashAttemptsV122')]);
  const mock=m.docs.filter(d=>{const a=d.data();return a.owner===uid&&a.status==='FINALIZED'&&safe(a.testId)&&finite(a.finalizedAt)&&a.finalizedAt<=now;}).sort((a,b)=>b.data().finalizedAt-a.data().finalizedAt).slice(0,30);
  const quiz=q.docs.filter(d=>{const a=d.data();return a.owner===uid&&a.state?.status==='FINALIZED'&&safe(a.eventId)&&finite(a.finalizedAt)&&a.finalizedAt<=now;}).sort((a,b)=>b.data().finalizedAt-a.data().finalizedAt).slice(0,30);
  const evidence:Evidence[]=[],mistakes:Mistake[]=[];
  const records=mock.length?await adminDb.getAll(...mock.map(d=>adminDb.collection('testResults').doc(studentId+'-'+d.data().testId))):[];
  for(let i=0;i<mock.length;i++){
    const a=mock[i].data(),r=records[i].data();
    if(!r||r.serverVerified!==true||r.studentId!==studentId||r.testId!==a.testId||!Array.isArray(a.questions)||!a.questions.length||a.questions.length>100||!['en','mr'].includes(a.language))continue;
    let score;
    try{score=scoreMock(a.questions,a.answers??{},a.language);}catch{continue;}
    if(score.rawScore!==r.rawScore||score.totalQuestions!==r.totalQuestions||!finite(r.score)||Math.abs(score.score-r.score)>0.001)continue;
    const subject=word(a.metadata?.subject,'MockArena');
    const chapter=chapterOf(a.metadata?.chapters);
    const seconds=Number(r.timeTaken);
    if(!finite(seconds)||seconds<0)continue;
    evidence.push({id:'m:'+a.testId,kind:'MockArena',subject,chapter,standard:word(a.metadata?.standard),date:a.finalizedAt,correct:score.rawScore,total:score.totalQuestions,seconds});
    if(!needReview||score.rawScore===score.totalQuestions||!safe(a.metadata?.testSetId))continue;
    const test=(await adminDb.collection('scheduledTests').doc(a.testId).get()).data();
    // More restrictive than existing own-attempt review: approved, fully ended,
    // unchanged source and no unresolved or future scheduled reuse of this bank.
    if(!closed(test,now)||test?.approval!=='APPROVED'||test.published!==true||test.testSetId!==a.metadata.testSetId)continue;
    const bank=(await adminDb.collection('testSets').doc(test.testSetId).get()).data();
    if(bank?.approval!=='APPROVED'||!Array.isArray(bank.questions))continue;
    const related=await adminDb.collection('scheduledTests').where('testSetId','==',test.testSetId).limit(51).get();
    if(related.size>50||related.docs.some(d=>!closed(d.data(),now)))continue;
    const byId=new Map(bank.questions.map((x:any)=>[x.id,x]));
    const same=a.questions.every((x:MockQuestion)=>{const b:any=byId.get(x.id);return b&&validPair(x)&&validPair(b)&&(['en','mr'] as const).every(l=>x.text[l]===b.text[l]&&x.correctAnswer[l]===b.correctAnswer[l]&&JSON.stringify(x.options[l])===JSON.stringify(b.options[l]));});
    if(same)mistakes.push(...reviewedMistakes(a.questions,a.answers??{},subject,chapter,a.finalizedAt,'m:'+test.testSetId,score.score));
  }
  // QuizClash contributes verified aggregate performance, never private tournament keys.
  // GK attempts are deliberately outside ordinary academic metrics and competition rankings.
  for(const d of quiz){
    const a=d.data(),r=a.result;
    if(!r||r.max!==25||!Number.isInteger(r.score)||r.score<0||r.score>25||
      !Number.isInteger(r.incorrect)||r.incorrect<0||!Number.isInteger(r.unanswered)||r.unanswered<0||r.score+r.incorrect+r.unanswered!==25||
      !finite(r.durationMs)||r.durationMs<0)continue;
    evidence.push({id:'q:'+a.eventId,kind:'QuizClash',subject:'QuizClash',standard:'',date:a.finalizedAt,correct:r.score,total:25,seconds:r.durationMs/1000});
  }
  const finalStudent=await access(uid,studentId);
  const currentConfig=await adminDb.collection('configs').doc('premiumLearning').get();
  const current=premiumFlags(currentConfig.exists?currentConfig.data()?.features??null:undefined);
  const allowed=Object.fromEntries(Object.keys(flags).map(k=>[k,flags[k as keyof typeof flags]&&current[k as keyof typeof current]])) as typeof flags;
  // In case access changed while reading, re-check immediately before returning.
  if(Date.parse(finalStudent.mockTestEntitlement.expiresAt)<=Date.now())throw new RequestAuthError('Subscription expired.',403);
  return {student:{name:word(finalStudent.name,'Student'),standard:word(finalStudent.academic?.standard),stream:word(finalStudent.academic?.stream),language:word(finalStudent.academic?.language),expiresAt:finalStudent.mockTestEntitlement.expiresAt as string},
    ...learningReport(evidence,mistakes,allowed,student.studyGoals,m.size>30||q.size>30)};
}
export type PremiumLearningData=Awaited<ReturnType<typeof getPremiumLearning>>;
