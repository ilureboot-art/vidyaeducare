import {beforeAll,afterAll,describe,it,expect} from 'vitest';
import {initializeApp as initAdmin,deleteApp as delAdmin} from 'firebase-admin/app';
import {getFirestore as adminFirestore} from 'firebase-admin/firestore';
import {initializeApp,deleteApp,type FirebaseApp} from 'firebase/app';
import {getFirestore,connectFirestoreEmulator,doc,getDoc,setDoc,updateDoc,deleteDoc,terminate,type Firestore} from 'firebase/firestore';
const enabled=process.env.RUN_M01_DRAIN_EMULATOR==='1'&&process.env.FIRESTORE_EMULATOR_HOST==='127.0.0.1:9083';
describe.skipIf(!enabled)('M01 legacy freeze and drain transitional Firestore rules',()=>{
 let adminApp:ReturnType<typeof initAdmin>,adminDb:ReturnType<typeof adminFirestore>;
 const clients:{app:FirebaseApp;db:Firestore}[]=[];
 let serial=0;
 const client=(uid:string,email=uid+'@test.invalid')=>{
  const app=initializeApp({projectId:'demo-vidya-m01-drain',apiKey:'demo-key'},uid+'-'+(++serial));
  const db=getFirestore(app);
  connectFirestoreEmulator(db,'127.0.0.1',9083,{mockUserToken:{sub:uid,user_id:uid,email,email_verified:true}});
  clients.push({app,db});
  return db;
 };
 const result=(id:string)=>({
  studentId:'student1',studentName:'Test student',testId:'legacy-test',testName:'Legacy test',
  score:0,rawScore:0,totalQuestions:25,answers:{},timeTaken:'01:00',date:new Date().toISOString(),
  isLive:false,accessType:'BACKDATED_PRACTICE',testWindowStatus:'COMPLETED',
  rankingEligible:false,perTestCashPrizeEligible:false,monthlyCashPrizeEligible:false,
  eligibilityReason:'COMPLETED_PRACTICE_ONLY',subscriptionSnapshot:{isPaid:false}
 });
 beforeAll(async()=>{
  adminApp=initAdmin({projectId:'demo-vidya-m01-drain'},'m01-test-admin');
  adminDb=adminFirestore(adminApp);
  await adminDb.doc('students/student1').set({parentId:'parent1',mockTestSubscribed:false});
  await adminDb.doc('testSets/legacy-questions').set({questions:[{id:'q1',correctAnswer:{en:'B',mr:'ब'}}]});
  await adminDb.doc('scheduledTests/legacy-test').set({testSetId:'legacy-questions',duration:30,dateTime:'2026-12-01T05:30:00Z'});
 },20000);
 afterAll(async()=>{
  await Promise.all(clients.map(async c=>{await terminate(c.db);await deleteApp(c.app)}));
  await adminDb.terminate();await delAdmin(adminApp);
 });
 it('allows existing legacy reads and submissions before freeze document exists',async()=>{
  const parent=client('parent1');
  expect((await getDoc(doc(parent,'testSets/legacy-questions'))).exists()).toBe(true);
  await setDoc(doc(parent,'testResults/student1-legacy-test'),result('before'));
  expect((await getDoc(doc(parent,'testResults/student1-legacy-test'))).exists()).toBe(true);
 });
 it('blocks cached clients from NEW testSet reads after freeze but keeps submissions through verified drain deadline',async()=>{
  const parent=client('parent1');
  await adminDb.doc('configs/legacyAdmissionFreezeV122').set({
   freezeAt:new Date(Date.now()-60_000),
   submissionDeadline:new Date(Date.now()+3_600_000),
  });
  await expect(getDoc(doc(parent,'testSets/legacy-questions'))).rejects.toMatchObject({code:'permission-denied'});
  const academic=client('academic','admin@vidyaeducare.com');
  expect((await getDoc(doc(academic,'testSets/legacy-questions'))).exists()).toBe(true);
  await setDoc(doc(parent,'testResults/student1-legacy-after'),result('after'));
  expect((await getDoc(doc(parent,'testResults/student1-legacy-after'))).exists()).toBe(true);
  await expect(getDoc(doc(client('unrelated'),'testResults/student1-legacy-after'))).rejects.toMatchObject({code:'permission-denied'});
  expect((await getDoc(doc(academic,'testResults/student1-legacy-after'))).exists()).toBe(true);
  await expect(setDoc(doc(client('foreign'),'testResults/foreign'),result('foreign'))).rejects.toMatchObject({code:'permission-denied'});
 });
 it('protects freeze config against all browser edits and rejects new submissions after deadline',async()=>{
  const parent=client('parent1'),academic=client('admin','admin@vidyaeducare.com');
  for(const db of [parent,academic]){
   await expect(updateDoc(doc(db,'configs/legacyAdmissionFreezeV122'),{freezeAt:new Date(Date.now()+100000)})).rejects.toMatchObject({code:'permission-denied'});
   await expect(deleteDoc(doc(db,'configs/legacyAdmissionFreezeV122'))).rejects.toMatchObject({code:'permission-denied'});
  }
  await adminDb.doc('configs/legacyAdmissionFreezeV122').update({submissionDeadline:new Date(Date.now()-60_000)});
  await expect(setDoc(doc(parent,'testResults/student1-too-late'),result('late'))).rejects.toMatchObject({code:'permission-denied'});
 });
});