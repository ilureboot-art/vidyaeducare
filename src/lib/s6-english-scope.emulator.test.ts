import {it,expect,vi} from 'vitest';
import {NextRequest} from 'next/server';
import {S6_SCOPE,S6_START,S6_CLOSE,S6_VARIANTS,s6TestId,s6BankId,s6Revision} from './s6-english-scope';
const enabled=process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID==='demo-vidya-quiz'&&process.env.FIRESTORE_EMULATOR_HOST==='127.0.0.1:9082'&&process.env.FIREBASE_AUTH_EMULATOR_HOST==='127.0.0.1:9099'&&process.env.RUN_S6_ENGLISH_EMULATOR==='1';
it.skipIf(!enabled)('actual authenticated student and admin API fail closed with unreviewed private English content; no writes',async()=>{
 const {adminDb:db}=await import('@/firebase/admin-init');
 const {POST:attempt}=await import('@/app/api/student/mock-attempt/route');
 const {POST:schedule}=await import('@/app/api/admin/schedules/s6-english/route');
 const {mockSession}=await import('@/lib/mock-session-store');
 expect((await import('firebase-admin/app')).getApp().options.projectId).toBe('demo-vidya-quiz');
 const login=async(label:string)=>{const r=await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:label+'-'+crypto.randomUUID()+'@demo.invalid',password:crypto.randomUUID()+'Aa9!',returnSecureToken:true})});expect(r.status).toBe(200);return r.json() as Promise<{idToken:string;localId:string}>};
 const [owner,foreign,admin]=await Promise.all([login('s6-owner'),login('s6-foreign'),login('s6-admin')]);
 await db.doc('users/'+owner.localId).set({status:'Active'});
 await db.doc('users/'+foreign.localId).set({status:'Active'});
 await db.doc('admins/'+admin.localId).set({role:'Academic Admin',status:'Active'});
 const clock=vi.spyOn(Date,'now');
 const request=async(handler:(r:NextRequest)=>Promise<Response>,body:object,token:string|undefined,expected:number)=>{
  const h:Record<string,string>={'Content-Type':'application/json'};if(token)h.Authorization='Bearer '+token;
  const r=await handler(new NextRequest('http://localhost/api/'+(handler===attempt?'student/mock-attempt':'admin/schedules/s6-english'),{method:'POST',headers:h,body:JSON.stringify(body)}));
  expect(r.status).toBe(expected);
  const data=await r.json();expect(JSON.stringify(data)).not.toContain('correctAnswer');return data;
 };
 try{
  vi.stubEnv('ENABLE_S6_ENGLISH_ADMISSION','0');vi.stubEnv('ENABLE_S6_ENGLISH_PUBLICATION','0');
  vi.stubEnv('ENABLE_SECURE_MOCK_ADMISSION','0');vi.stubEnv('ENABLE_V122_SHARED_S45_ADMISSION','0');
  const fakeBanks=S6_VARIANTS.map(v=>({code:v.code,reviewRef:'b'.repeat(40),questions:Array.from({length:25},(_,i)=>({id:`S6-${v.code}-20270103-Q${String(i+1).padStart(2,'0')}`,text:'Synthetic '+v.code+' '+i,options:['A','B','C','D'],correctIndex:0}))}));
  await request(schedule,{banks:fakeBanks,reviewed:true},owner.idToken,403);
  await request(schedule,{banks:fakeBanks,reviewed:true},admin.idToken,409);
  await request(schedule,{banks:fakeBanks,reviewed:false},admin.idToken,409);
  expect((await db.collection('scheduledTests').get()).size).toBe(0);
  expect((await db.collection('testSets').get()).size).toBe(0);
  vi.stubEnv('ENABLE_S6_ENGLISH_PUBLICATION','1');
  await request(schedule,{banks:fakeBanks,reviewed:true,confirm:'a'.repeat(64)},admin.idToken,409);
  expect((await db.collection('scheduledTests').get()).size).toBe(0);
  for(const v of S6_VARIANTS)await db.doc('scheduledTests/'+s6TestId(v)).set({id:s6TestId(v),testSetId:s6BankId(v),revision:s6Revision(v),sharedAcademicScope:S6_SCOPE,supportedMediums:[...v.supportedMediums],medium:v.medium,board:'SSC',standard:'6th',subject:'English',subjectId:'english',dateTime:S6_START,closesAt:S6_CLOSE,duration:20,v122:true,published:true,approval:'APPROVED',accessCategory:'FREE',status:'PUBLISHED'});
  for(const language of ['Marathi','Semi-English','English','Hindi'])await db.doc('students/s6-'+language).set({parentId:owner.localId,name:language,academic:{board:'SSC',standard:'6th',language}});
  const act=(language:string,code:number,token=owner.idToken)=>request(attempt,{studentId:'s6-'+language,testId:s6TestId(S6_VARIANTS[code]),action:'start'},token,409);
  await request(attempt,{studentId:'s6-Marathi',testId:s6TestId(S6_VARIANTS[0]),action:'start'},undefined,401);
  await request(attempt,{studentId:'s6-Marathi',testId:s6TestId(S6_VARIANTS[0]),action:'start'},foreign.idToken,403);
  await act('Marathi',0);
  vi.stubEnv('ENABLE_S6_ENGLISH_ADMISSION','1');
  // Actual authenticated API protects wrong variants and cannot start an upcoming assessment.
  for(const [language,code] of [['Marathi',1],['Semi-English',1],['English',0],['Hindi',0],['Marathi',0],['Semi-English',0],['English',1]] as const)await act(language,code);
  // Simulate the scheduled start only after authentication tests. Auth tokens
  // are tied to real time, so exercising the store with the previously verified
  // owner UID avoids fabricating emulator credentials for a future date.
  clock.mockReturnValue(Date.parse(S6_START)+1000);
  for(const [language,code] of [['Marathi',1],['Semi-English',1],['English',0],['Hindi',0],['Marathi',0],['Semi-English',0],['English',1]] as const)
   await expect(mockSession(owner.localId,{studentId:'s6-'+language,testId:s6TestId(S6_VARIANTS[code]),action:'start'})).rejects.toThrow('Mock attempt unavailable');
  expect((await db.collection('mockAttemptsV122').get()).size).toBe(0);
  expect((await db.collection('testResults').get()).size).toBe(0);
 }finally{clock.mockRestore();vi.unstubAllEnvs();}
},180000);
