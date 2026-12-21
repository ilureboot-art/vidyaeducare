import {it,expect,vi} from 'vitest';
import {NextRequest} from 'next/server';
const enabled=process.env.FIRESTORE_EMULATOR_HOST==='127.0.0.1:9082'&&
 process.env.FIREBASE_AUTH_EMULATOR_HOST==='127.0.0.1:9099'&&
 process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID==='demo-vidya-quiz';
async function login(label:string){
 const email=label+'-'+crypto.randomUUID()+'@demo.invalid';
 const password=crypto.randomUUID()+'Aa9!';
 const url='http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:';
 const sign=await fetch(url+'signUp?key=demo',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password,returnSecureToken:true})});
 expect(sign.status).toBe(200);
 return sign.json() as Promise<{idToken:string;localId:string}>;
}
it.skipIf(!enabled)('authenticated legacy mock lifecycle, privacy, finalization, concurrency and expiry',async()=>{
 const {adminDb:db}=await import('@/firebase/admin-init');
 const {POST}=await import('@/app/api/student/mock-attempt/route');
 const {mockSession}=await import('@/lib/mock-session-store');
 const [owner,foreign,admin]=await Promise.all([login('mock-owner'),login('mock-foreign'),login('mock-admin')]);
 const q=(id:string)=>({id,text:{en:'Question '+id,mr:'प्रश्न '+id},options:{en:['No','Yes'],mr:['नाही','हो']},correctAnswer:{en:'Yes',mr:'हो'}});
 const questions=Array.from({length:25},(_,i)=>q('question-'+i));
 const start=Date.now()+120000,end=start+3600000;
 const mockTestEntitlement={status:'ACTIVE',accessType:'PAID_SUBSCRIPTION',verifiedPaid:true,startsAt:new Date(start).toISOString(),expiresAt:new Date(end).toISOString()};
 const clock=vi.spyOn(Date,'now').mockReturnValue(start+1000);
 const write=(path:string,data:object)=>db.doc(path).set(data);
 async function call(actor:{idToken:string},studentId:string,testId:string,action:string,extra:Record<string,unknown>={},status=200){
  const request=new NextRequest('http://localhost/api/student/mock-attempt',{
   method:'POST',headers:{authorization:'Bearer '+actor.idToken,'content-type':'application/json'},
   body:JSON.stringify({studentId,testId,action,...extra}),
  });
  const response=await POST(request),data=await response.json();
  expect(response.status,JSON.stringify(data)).toBe(status);
  return data;
 }
 try{
  await Promise.all([
   write('users/'+owner.localId,{status:'Active'}),
   write('users/'+foreign.localId,{status:'Active'}),
   write('admins/'+admin.localId,{role:'Head Admin',status:'Active'}),
   write('students/mock-owner',{name:'Owner student',parentId:owner.localId,mockTestSubscribed:true,academic:{standard:'4th',board:'SSC',language:'English'}}),
   write('students/mock-free',{name:'Unpaid student',parentId:owner.localId,mockTestSubscribed:false,academic:{standard:'4th',board:'SSC',language:'English'}}),
   write('testSets/mock-questions',{questions,standard:'4th',subject:'Maths',approval:'APPROVED'}),
   write('scheduledTests/mock-live',{testSetId:'mock-questions',standard:'4th',board:'SSC',medium:'English',subject:'Maths',dateTime:new Date(start).toISOString(),closesAt:new Date(end).toISOString(),duration:20,accessCategory:'PAID',v122:true,approval:'APPROVED',published:true}),
   write('scheduledTests/mock-history',{testSetId:'mock-questions',standard:'4th',board:'SSC',medium:'English',dateTime:new Date(start).toISOString(),duration:30}),
   write('testResults/mock-owner-mock-history',{studentId:'mock-owner',testId:'mock-history',score:72,rawScore:18,totalQuestions:25}),
  ]);
  vi.stubEnv('ENABLE_SECURE_MOCK_ADMISSION','0');
  await call(owner,'mock-owner','mock-live','start',{},409);
  await call(foreign,'mock-owner','mock-live','start',{},403);
  const historic=await call(owner,'mock-owner','mock-history','status');
  expect(historic.result.rawScore).toBe(18);
  await call(foreign,'mock-owner','mock-history','status',{},403);
  vi.stubEnv('ENABLE_SECURE_MOCK_ADMISSION','1');
  await call(owner,'mock-free','mock-live','start',{},403);
  await call(owner,'mock-owner','mock-live','start',{},403);
  await db.doc('students/mock-owner').update({mockTestEntitlement});
  await call(owner,'mock-owner','mock-live','start',{score:25},200);
  const started=await call(owner,'mock-owner','mock-live','status');
  expect(started.status).toBe('ACTIVE');
  expect(started.questions).toHaveLength(25);
  expect(JSON.stringify(started)).not.toContain('correctAnswer');
  expect(JSON.stringify(started)).not.toContain('correctIndex');
  const resumed=await call(owner,'mock-owner','mock-live','start');
  expect(resumed.status).toBe('ACTIVE');
  await call(owner,'mock-owner','mock-live','answer',{questionId:'question-0',index:200},409);
  await call(foreign,'mock-owner','mock-live','answer',{questionId:'question-0',index:1},403);
  const updates=await Promise.allSettled([
   call(owner,'mock-owner','mock-live','answer',{questionId:'question-0',index:1}),
   call(owner,'mock-owner','mock-live','answer',{questionId:'question-1',index:1}),
  ]);
  expect(updates.some(x=>x.status==='fulfilled')).toBe(true);
  const done=await call(owner,'mock-owner','mock-live','finalize',{score:25,rankingEligible:true});
  expect(done.status).toBe('FINALIZED');
  expect(done.result.serverVerified).toBe(true);
  expect(done.result.rankingEligible).toBe(false);
  expect(done.result.perTestCashPrizeEligible).toBe(false);
  expect(done.result.monthlyCashPrizeEligible).toBe(false);
  expect(done.result.rawScore).toBeLessThanOrEqual(2);
  const review=await call(owner,'mock-owner','mock-live','review');
  expect(review.review).toHaveLength(25);
  expect(review.review[0].correctIndex).toBe(1);
  expect(JSON.stringify(review.review)).not.toContain('correctAnswer');
  await call(foreign,'mock-owner','mock-live','review',{},403);
  expect((await db.collection('testResults').where('testId','==','mock-live').get()).size).toBe(1);
  const retry=await call(owner,'mock-owner','mock-live','finalize');
  expect(retry.result.rawScore).toBe(done.result.rawScore);
  expect((await db.collection('testResults').where('testId','==','mock-live').get()).size).toBe(1);
  // A second independent student expires without revisiting the student browser.
  vi.stubEnv('ENABLE_SECURE_MOCK_ADMISSION','1');
  const secondStudent='mock-expire';
  await write('students/'+secondStudent,{parentId:owner.localId,mockTestEntitlement,mockTestSubscribed:true,academic:{standard:'4th',board:'SSC',language:'English'}});
  const active=await call(owner,secondStudent,'mock-live','start');
  expect(active.status).toBe('ACTIVE');
  clock.mockReturnValue(active.deadline+1);
  const swept=await mockSession(null,{studentId:secondStudent,testId:'mock-live',action:'status'});
  expect(swept.status).toBe('FINALIZED');
  expect(swept.result?.rawScore).toBe(0);
  const sweptAgain=await mockSession(null,{studentId:secondStudent,testId:'mock-live',action:'status'});
  expect(sweptAgain.result?.rawScore).toBe(0);
  expect((await db.collection('testResults').where('testId','==','mock-live').get()).size).toBe(2);
  expect((await db.doc('testResults/mock-owner-mock-history').get()).get('rawScore')).toBe(18);
 }finally{clock.mockRestore();vi.unstubAllEnvs();}
},90000);
