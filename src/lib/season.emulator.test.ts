import {it,expect,vi} from 'vitest';
import {NextRequest} from 'next/server';
import {initializeApp,deleteApp} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
import {summer} from './season';
import {createHash} from 'node:crypto';
vi.mock('./summer-gk-pins',async()=>{
 const actual=await vi.importActual<typeof import('./summer-gk-pins')>('./summer-gk-pins');
 // Synthetic emulator-only reviewed pins; real approved questions are never committed to the app repo.
 return {approvedSummerPins:{...actual.approvedSummerPins,...{"gk-2028-05-21-4":{"revision":"34c1e93e77282f5b9fe407cc7686a7478dd7ece9fef495a70055b3573a55ad8d","questionsDigest":"b8f40009b6d388e7e534de39058b18b4ac714d2f994af9d90ac11c8343414c41"},"gk-2028-05-28-5":{"revision":"ea75ef6fc6142bda713c358d77216da2c775ee17e8bffdb542464acda8e47df1","questionsDigest":"ec82fb732564fe07d36a6694ed612ef76c1c3672681b409e4026a264fb0b3713"}}}};
});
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
  // The standalone release must not open legacy or other-grade events, even with global flags OFF.
  vi.stubEnv('ENABLE_V122_QUIZ_ADMISSION','0');vi.stubEnv('ENABLE_GK_ADMISSION','0');
  vi.stubEnv('ENABLE_V122_S45_SUMMER_GK_ADMISSION','0');
  const {GET:listGK}=await import('@/app/api/student/gk/route');
  const get=(id:string,actor='owner')=>listGK(new NextRequest('http://localhost/api/student/gk?studentId='+id,{headers:{actor}}));
  const synthetic=summer(2028).filter(s=>['gk-2028-05-21-4','gk-2028-05-28-5'].includes(s.id));
  expect(synthetic).toHaveLength(2);
  const verifyPinned=(actor='operator')=>publish(request(actor,{action:'verifyScopedPublished'}));
  expect((await verifyPinned('owner')).ok).toBe(false);
  let verifiedSoFar=0;
  for(const event of synthetic){
   clock.mockReturnValue(beforeSeason);
   const ids=Array.from({length:25},(_,i)=>'scope-'+event.id+'-'+i);
   const questions=ids.map(id=>({id,standard:event.standard,text:{en:id,mr:id},options:{en:['a','b','c','d'],mr:['१','२','३','४']},correctAnswer:{en:'a',mr:'१'}}));
   const batch=db.batch();
   for(const question of questions)batch.set(db.doc('quizClashGKBank/'+question.id),{approval:'APPROVED',question});
   await batch.commit();
   const publishResult=await publish(request('operator',{action:'publish',year:2028,id:event.id,ids,accessCategory:'PAID',competitionMode:event.competitionMode}));
   expect(publishResult.ok).toBe(true);
   const {revision}=await publishResult.json();
   const ref=db.doc('quizClashGKEvents/'+event.id);
   const snapshot=ref.collection('curriculumRevisions').doc(revision);
   const entitlementForSlot={...entitlement,expiresAt:new Date(event.end+1000).toISOString()};
   const studentId='scoped-'+event.standard;
   await db.doc('students/'+studentId).set({parentId:'owner',academic:{standard:event.standard},mockTestEntitlement:entitlementForSlot});
   await db.doc('students/unpaid-'+studentId).set({parentId:'owner',academic:{standard:event.standard}});
   await db.doc('students/another-'+studentId).set({parentId:'owner',academic:{standard:event.standard},mockTestEntitlement:entitlementForSlot});
   clock.mockReturnValue(event.start);
   const start=(id=studentId)=>session(event.id,id,{action:'start'},'owner',true);
   vi.stubEnv('ENABLE_V122_S45_SUMMER_GK_ADMISSION','0');
   await expect(start()).rejects.toThrow();
   expect((await (await get(studentId)).json()).find((r:any)=>r.id===event.id).admission).toBe(false);
   const auditBefore=(await db.collection('adminAuditLogs').get()).size;
   const readback=await verifyPinned();
   expect(readback.ok).toBe(true);
   const evidence=await readback.json();
   verifiedSoFar++;
   expect(evidence).toMatchObject({readOnly:true,checked:32,expected:32,passed:verifiedSoFar,status:'HOLD'});
   expect(evidence.rows.find((r:any)=>r.id===event.id)).toMatchObject({eventVerified:true,snapshotVerified:true});
   expect(JSON.stringify(evidence)).not.toContain('correctAnswer');
   expect((await db.collection('adminAuditLogs').get()).size).toBe(auditBefore);
   vi.stubEnv('ENABLE_V122_S45_SUMMER_GK_ADMISSION','1');
   await expect(start('unpaid-'+studentId)).rejects.toThrow();
   expect((await get(studentId,'not-owner')).status).toBe(403);
   const visible=await (await get(studentId)).json();
   expect(visible.find((r:any)=>r.id===event.id).admission).toBe(true);
   expect(JSON.stringify(visible)).not.toContain('correctAnswer');
   expect(visible.filter((r:any)=>r.id!==event.id).every((r:any)=>!r.admission)).toBe(true);
   const altered=questions.map((q,i)=>i===0?{...q,correctAnswer:{en:'b',mr:'२'}}:q);
   await snapshot.update({questions:altered}); // unchanged stored digest must NOT suffice
   const tamperedEvidence=await (await verifyPinned()).json();
   expect(tamperedEvidence.passed).toBe(verifiedSoFar-1);
   expect(tamperedEvidence.failed).toContain(event.id);
   await expect(start()).rejects.toThrow();
   expect((await (await get(studentId)).json()).find((r:any)=>r.id===event.id).admission).toBe(false);
   await snapshot.update({questions});
   await ref.update({accessCategory:'FREE'});
   await expect(start()).rejects.toThrow();
   await ref.update({accessCategory:'PAID'});
   const admitted=await start();
   expect(admitted.state.status).toBe('ACTIVE');
   expect(JSON.stringify(admitted)).not.toContain('correctAnswer');
   // Disabling the scoped switch does not prevent an existing attempt's secure expiry/finalization.
   vi.stubEnv('ENABLE_V122_S45_SUMMER_GK_ADMISSION','0');
   await expect(start('another-'+studentId)).rejects.toThrow();
   clock.mockReturnValue(event.start+1200000);
   expect(await session(event.id,studentId,{action:'status'},null,true)).toMatchObject({state:{status:'FINALIZED'},result:{score:0}});
   expect((await db.doc('students/'+studentId).get()).get('mockTestEntitlement')).toEqual(entitlementForSlot);
  }
  vi.stubEnv('ENABLE_V122_S45_SUMMER_GK_ADMISSION','1');
  // The original grade 11 paid entitlement cannot open a different or legacy event.
  clock.mockReturnValue(slot.start);
  await db.doc('students/scoped-11').set({parentId:'owner',academic:{standard:'11th'},mockTestEntitlement:entitlement});
  await expect(session(slot.id,'scoped-11',{action:'start'},'owner',true)).rejects.toThrow();
  for(const name of ['quizClashAttemptsV122','annualChampionships','transactions','wallets','ibaCommissions'])
   expect((await db.collection(name).get()).empty).toBe(true);
 }finally{vi.restoreAllMocks();vi.unstubAllEnvs();await db.terminate();await deleteApp(app);}
},120000);
