import {it,expect,vi} from 'vitest';
import {NextRequest} from 'next/server';
import {initializeApp,deleteApp} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
import {summer} from './season';
import {createHash} from 'node:crypto';
const handles=vi.hoisted(()=>({db:null as any}));
vi.mock('@/firebase/admin-init',()=>({get adminDb(){return handles.db;}}));
vi.mock('@/lib/server-auth',()=>({
 RequestAuthError:class extends Error {constructor(message:string,public status:number){super(message);}},
 verifyRequester:async(req:NextRequest,admin=false)=>{
  const uid=req.headers.get('actor');
  if(!uid||admin&&uid!=='operator')throw Error('denied');
  return {uid};
 }
}));
it.skipIf(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:9085'||process.env.RUN_SEASON_EMULATOR!=='1')
('serializes promotion and GK admissions and preserves expiry without annual or financial writes',async()=>{
 const app=initializeApp({projectId:'demo-vidya-season'},'season-test');
 const db=handles.db=getFirestore(app);
 const {POST:progress}=await import('@/app/api/admin/schedules/progression/route');
 const {POST:publish}=await import('@/app/api/admin/schedules/gk/route');
 const {session}=await import('@/lib/quiz-session-store');
 const request=(actor:string,data:object)=>new NextRequest('http://localhost/api/admin/schedules/test',{
  method:'POST',headers:{actor,'Content-Type':'application/json'},body:JSON.stringify(data)});
 const slot=summer(new Date().getUTCFullYear()+1).find(e=>e.standard==='11th')!;
 const beforeSeason=Date.now();
 const expiry=slot.start+5000;
 const entitlement={status:'ACTIVE',accessType:'PAID_SUBSCRIPTION',verifiedPaid:true,startsAt:new Date(0).toISOString(),expiresAt:new Date(expiry).toISOString()};
 const child=db.doc('students/student');
 try{
  await db.doc('users/owner').set({status:'Active'});
  await child.set({parentId:'owner',academic:{standard:'10th',academicYear:'2026-2027',board:'SSC',language:'English'},mockTestEntitlement:entitlement});
  await db.doc('verifiedCurricula/sci').set({standard:'11th',stream:'Science',medium:'English',academicYear:'2027-2028',board:'SSC',approval:'APPROVED',revision:'v1',subjects:['Physics']});
  const students=[{studentId:'student',year:2026,stream:'Science',curriculum:'sci',evidence:'demo'}];
  const act=(action:string,actor='owner')=>progress(request(actor,{action,students}));
  expect((await act('request')).status).toBe(200);
  expect((await act('verify','operator')).status).toBe(409);
  expect((await act('confirm')).status).toBe(200);
  expect((await act('verify')).ok).toBe(false);
  const both=await Promise.all([act('verify','operator'),act('verify','operator')]);
  expect(both.every(r=>r.ok)).toBe(true);
  expect((await child.get()).data()).toMatchObject({academic:{standard:'11th',stream:'Science'},mockTestEntitlement:entitlement});
  expect((await child.collection('academicPromotions').get()).size).toBe(1);
  const correction=()=>progress(request('operator',{action:'correct',students:[{...students[0],evidence:'correction'}]}));
  expect((await correction()).ok).toBe(true);
  expect((await correction()).ok).toBe(true);
  expect((await child.get()).data()).toMatchObject({academic:{standard:'10th'},mockTestEntitlement:entitlement});
  expect((await child.collection('academicPromotions/2026/corrections').get()).size).toBe(1);
  expect((await act('verify','operator')).ok).toBe(false);
  expect((await act('request')).ok).toBe(true);
  expect((await act('confirm')).ok).toBe(true);
  expect((await act('verify','operator')).ok).toBe(true);
  const ids=Array.from({length:25},(_,i)=>'q'+i);
  const batch=db.batch();
  for(const id of ids)batch.set(db.doc('quizClashGKBank/'+id),{approval:'APPROVED',question:{id,standard:'11th',text:{en:id,mr:id},options:{en:['a','b','c','d'],mr:['१','२','३','४']},correctAnswer:{en:'a',mr:'१'}}});
  await batch.commit();
  const data={action:'publish',ids,id:slot.id,year:new Date(slot.start).getUTCFullYear(),accessCategory:'PAID'};
  expect((await publish(request('operator',data))).ok).toBe(true);
  vi.stubEnv('ENABLE_GK_ADMISSION','1');vi.stubEnv('ENABLE_V122_QUIZ_ADMISSION','1');
  const clock=vi.spyOn(Date,'now').mockReturnValue(slot.start);
  const start=(id:string)=>session(slot.id,id,{action:'start'},'owner',true);
  const attempts=await Promise.all([start('student'),start('student')]);
  expect(JSON.stringify(attempts)).not.toContain('correctAnswer');
  expect((await db.collection('quizClashGKAttempts').get()).size).toBe(1);
  expect((await progress(request('operator',{action:'correct',students:[{...students[0],evidence:'late'}]}))).ok).toBe(false);
  await db.doc('students/expired').set((await child.get()).data()!);
  clock.mockReturnValue(expiry);
  await expect(start('expired')).rejects.toThrow();
  clock.mockReturnValue(slot.start+1200000);
  expect(await session(slot.id,'student',{action:'status'},null,true)).toMatchObject({state:{status:'FINALIZED'},result:{score:0}});
  // Grade 4–5 summer modes consume the same verified academic entitlement, with no new purchase.
  clock.mockReturnValue(beforeSeason);
  const year=new Date(slot.start).getUTCFullYear();
  const planned=summer(year);
  const mock=planned.find(r=>r.standard==='4th'&&r.competitionMode==='GK_MOCK')!;
  const quiz=planned.find(r=>r.standard==='5th'&&r.competitionMode==='GK_QUIZCLASH')!;
  const legacy=planned.filter(r=>r.standard==='4th'&&r.competitionMode==='GK_MOCK')[1];
  const {competitionMode:legacyMode,...legacySlot}=legacy;
  const legacyIds=Array.from({length:25},(_,i)=>'legacy-q'+i);
  const legacyRevision=createHash('sha256').update(JSON.stringify([legacySlot,legacyIds,'FREE'])).digest('hex');
  const legacyRef=db.doc('quizClashGKEvents/'+legacy.id);
  await legacyRef.set({...legacySlot,frozenRevision:legacyRevision,kind:'gk',accessCategory:'FREE'});
  expect(await (await publish(request('operator',{action:'publish',year,id:legacy.id,ids:legacyIds,accessCategory:'FREE'}))).json()).toEqual({revision:legacyRevision});
  expect((await legacyRef.get()).data()).not.toHaveProperty('competitionMode');
  for(const event of [mock,quiz]){
   clock.mockReturnValue(beforeSeason);
   const grade=event.standard;
   const ids=Array.from({length:25},(_,i)=>event.id+'-q'+i);
   const data={action:'publish',year,id:event.id,ids,accessCategory:'PAID',competitionMode:event.competitionMode};
   expect((await publish(request('operator',data))).status).toBe(409); // no approved bank
   const batch=db.batch();
   for(const id of ids)batch.set(db.doc('quizClashGKBank/'+id),{approval:'APPROVED',question:{id,standard:grade,text:{en:id,mr:id},options:{en:['a','b','c','d'],mr:['१','२','३','४']},correctAnswer:{en:'a',mr:'१'}}});
   await batch.commit();
   expect((await publish(request('operator',{...data,accessCategory:'FREE'}))).status).toBe(409);
   expect((await publish(request('operator',{...data,competitionMode:'GK_WEEKLY_LEGACY'}))).status).toBe(409);
   const result=await publish(request('operator',data));
   expect(result.ok).toBe(true);
   const {revision}=await result.json();
   expect((await db.doc('quizClashGKEvents/'+event.id).get()).data()).toMatchObject({kind:'gk',competitionMode:event.competitionMode,accessCategory:'PAID',frozenRevision:revision,duration:20});
   expect((await db.doc('quizClashGKEvents/'+event.id+'/curriculumRevisions/'+revision).get()).get('scope.competitionMode')).toBe(event.competitionMode);
   expect(await (await publish(request('operator',data))).json()).toEqual({revision});
   const existingAcademicSubscription={...entitlement,expiresAt:new Date(event.end+1000).toISOString()};
   const paidStudent='paid-'+grade, unpaidStudent='unpaid-'+grade;
   await db.doc('students/'+paidStudent).set({parentId:'owner',academic:{standard:grade},mockTestEntitlement:existingAcademicSubscription});
   await db.doc('students/'+unpaidStudent).set({parentId:'owner',academic:{standard:grade}});
   clock.mockReturnValue(event.start);
   // FREE policy still cannot bypass PAID's verified entitlement gate.
   await db.doc('quizClashAccessConfig/policy').set({mode:'ALLOW_ALL'});
   await expect(session(event.id,unpaidStudent,{action:'start'},'owner',true)).rejects.toThrow();
   expect(await session(event.id,paidStudent,{action:'start'},'owner',true)).toMatchObject({state:{status:'ACTIVE'}});
   expect((await db.doc('students/'+paidStudent).get()).get('mockTestEntitlement')).toEqual(existingAcademicSubscription);
  }
  for(const name of ['quizClashAttemptsV122','annualChampionships','transactions','wallets','ibaCommissions'])
   expect((await db.collection(name).get()).empty).toBe(true);
 }finally{vi.restoreAllMocks();vi.unstubAllEnvs();await db.terminate();await deleteApp(app);}
},120000);
