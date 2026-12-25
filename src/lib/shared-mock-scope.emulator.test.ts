import {it,expect,vi} from 'vitest';
import {NextRequest} from 'next/server';
import {S45_SHARED_SCOPE,S45_SHARED_MEDIUMS} from './shared-mock-scope';
const enabled=process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID==='demo-vidya-quiz'&&process.env.FIRESTORE_EMULATOR_HOST==='127.0.0.1:9082'&&process.env.FIREBASE_AUTH_EMULATOR_HOST==='127.0.0.1:9099'&&process.env.RUN_SHARED_S45_EMULATOR==='1';
it.skipIf(!enabled)('authenticated shared publication, release hold, conflict protection and three-medium secure exam admission',async()=>{
 const {adminDb:db}=await import('@/firebase/admin-init');
 expect((await import('firebase-admin/app')).getApp().options.projectId).toBe('demo-vidya-quiz');
 const {POST:batch}=await import('@/app/api/admin/question-bank/batch/route');
 const {POST:reconcile}=await import('@/app/api/admin/schedules/reconcile/route');
 const {mockSession}=await import('@/lib/mock-session-store');
 const login=async(label:string)=>{const r=await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:label+'-'+crypto.randomUUID()+'@demo.invalid',password:crypto.randomUUID()+'Aa9!',returnSecureToken:true})});expect(r.status).toBe(200);return r.json() as Promise<{idToken:string;localId:string}>};
 const [admin,owner]=await Promise.all([login('shared-academic'),login('shared-parent')]);
 await db.doc('admins/'+admin.localId).set({role:'Academic Admin',status:'Active'});
 await db.doc('users/'+owner.localId).set({status:'Active'});
 const banks=Array.from({length:20},(_,i)=>({id:'draft',name:'Shared-Test-'+(i+1),board:'SSC',standard:'5th',subject:'Maths I',medium:'Marathi',accessCategory:'PAID',setNumber:String(i+1),chapters:[{part:'1',number:String(i+1),en:'Numbers '+i,mr:'संख्या '+i,concepts:['concept']}],sourceCommit:'a'.repeat(40),reviewRef:'b'.repeat(40),questions:Array.from({length:25},(_,j)=>({id:'shared-'+i+'-'+j,text:{en:'English '+i+' '+j,mr:'मराठी '+i+' '+j},options:{en:['a','b','c','d'],mr:['१','२','३','४']},correctAnswer:{en:'a',mr:'१'}}))}));
 const call=async(handler:(r:NextRequest)=>Promise<Response>,body:object,code=200,token=admin.idToken)=>{const resp=await handler(new NextRequest('http://localhost'+(handler===batch?'/api/admin/question-bank/batch':'/api/admin/schedules/reconcile'),{method:'POST',headers:{authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)}));const data=await resp.json();expect(resp.status,JSON.stringify(data)).toBe(code);return data;};
 let restoreClock:(()=>void)|undefined;
 try{
  const p=await call(batch,{banks});await call(batch,{banks,confirm:p.digest,reviewed:true});
  const ids=p.rows.map((x:{id:string})=>x.id);
  const problem={year:2027,ids,subjectId:'math',medium:'Marathi',start:'11:00',close:'11:25',shared:true};
  await call(reconcile,problem,403,owner.idToken);
  vi.stubEnv('ENABLE_V122_MIGRATION','0');vi.stubEnv('ENABLE_V122_SHARED_S45_MIGRATION','0');vi.stubEnv('ENABLE_SECURE_MOCK_ADMISSION','0');vi.stubEnv('ENABLE_V122_SHARED_S45_ADMISSION','0');
  const preview=await call(reconcile,problem);
  expect(preview.changes).toHaveLength(20);expect(preview.changes.every((x:any)=>x.status==='CREATE'&&x.after.sharedAcademicScope===S45_SHARED_SCOPE)).toBe(true);
  expect((await db.collection('scheduledTests').get()).size).toBe(0);
  await call(reconcile,{...problem,confirm:preview.digest},409);
  vi.stubEnv('ENABLE_V122_SHARED_S45_MIGRATION','1');
  await call(reconcile,{...problem,confirm:preview.digest},409);
  await db.doc('configs/legacyAdmissionFreezeV122').set({ownerNoActiveSessionsAttested:true,ownerPracticeCutoffAcknowledged:true,submissionDeadline:new Date(Date.now()-1000)});
  await db.doc('scheduledTests/shared-overlap').set({board:'SSC',standard:'5th',subject:'EVS',dateTime:'2027-06-06T05:40:00.000Z',duration:20,status:'PUBLISHED'});
  await call(reconcile,problem,409);
  await db.doc('scheduledTests/shared-overlap').delete();
  const p2=await call(reconcile,problem);
  await call(reconcile,{...problem,confirm:p2.digest});
  const id=p2.changes[0].id,bankId=p2.changes[0].setId;
  const live=(await db.doc('scheduledTests/'+id).get()).data()!;
  expect(live.supportedMediums).toEqual([...S45_SHARED_MEDIUMS]);expect(live.testSetId).toBe(bankId);expect(live.duration).toBe(20);
  const again=await call(reconcile,problem);expect(again.changes.every((x:any)=>x.status==='PRESERVE')).toBe(true);
  expect((await db.collection('scheduledTests').get()).size).toBe(20);
  const start=Date.parse(live.dateTime);
  const clock=vi.spyOn(Date,'now').mockReturnValue(start+1000);restoreClock=()=>clock.mockRestore();
  const entitlement={status:'ACTIVE',accessType:'PAID_SUBSCRIPTION',verifiedPaid:true,startsAt:new Date(start-86400000).toISOString(),expiresAt:new Date(start+86400000).toISOString()};
  for(const language of [...S45_SHARED_MEDIUMS,'Hindi']){
   const sid='shared-'+language;
   await db.doc('students/'+sid).set({parentId:owner.localId,name:sid,mockTestEntitlement:entitlement,mockTestSubscribed:true,academic:{board:'SSC',standard:'5th',language}});
  }
  const action=(sid:string,act='start')=>mockSession(owner.localId,{studentId:sid,testId:id,action:act});
  await expect(action('shared-Marathi')).rejects.toThrow('Mock attempt unavailable');
  vi.stubEnv('ENABLE_V122_SHARED_S45_ADMISSION','1');
  for(const language of S45_SHARED_MEDIUMS){const started=await action('shared-'+language);expect(started.status).toBe('ACTIVE');expect(started.questions).toHaveLength(25);expect(JSON.stringify(started)).not.toContain('correctAnswer');}
  await expect(action('shared-Hindi')).rejects.toThrow('Mock attempt unavailable');
  await db.doc('students/shared-revision').set({parentId:owner.localId,name:'revision',mockTestEntitlement:entitlement,academic:{board:'SSC',standard:'5th',language:'English'}});
  await db.doc('testSets/'+bankId).update({academicRevision:'wrong'});
  await expect(action('shared-revision')).rejects.toThrow('Mock attempt unavailable');
  const finalized=await action('shared-Marathi','finalize');const verified=finalized.result as {serverVerified?:boolean;perTestCashPrizeEligible?:boolean}|undefined;expect(verified?.serverVerified).toBe(true);expect(verified?.perTestCashPrizeEligible).toBe(false);
  expect((await db.collection('testResults').where('testId','==',id).get()).size).toBe(1);
 }finally{restoreClock?.();vi.unstubAllEnvs();}
},180000);
