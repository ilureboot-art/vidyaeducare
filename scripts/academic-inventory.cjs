const { inventory } = require('../.academic-report/academic-v122.js');
// Run with Node 22+ and a read-only ADC identity. Keep stdout in restricted storage.
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getStorage } = require('firebase-admin/storage');
const projectId = 'vidyaeducare';
const database = 'vidyaeducaredatabase';
const backend = 'projects/'+projectId+'/locations/us-central1/backends/studio';
const credential = applicationDefault();
const app = initializeApp({projectId,credential});
const db = getFirestore(app,database);
async function read(path,token){
  const response = await fetch('https://firebaseapphosting.googleapis.com/v1beta/'+backend+'/'+path,{
    headers:{Authorization:'Bearer '+token}
  });
  if(!response.ok) throw Error('App Hosting HTTP '+response.status);
  return response.json();
}
async function rollout(token){
  const traffic=await read('traffic',token);
  const splits=traffic.current?.splits??[];
  if(traffic.reconciling||splits.length!==1||splits[0].percent!==100) throw Error('No single stable build');
  const build=splits[0].build.split('/').pop();
  const details=await read('builds/'+encodeURIComponent(build),token);
  const sha=details.source?.codebase?.hash;
  if(details.state!=='READY'||!sha) throw Error('Unverified production SHA');
  return {build,sha};
}
async function materials(){
  const bucket=process.env.FIREBASE_STORAGE_BUCKET || process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
  const prefix=process.env.ACADEMIC_STORAGE_PREFIX;
  if(process.env.ACADEMIC_FIRESTORE_ONLY==='1') {
    if(prefix) throw Error('Firestore-only mode must not specify an academic Storage prefix');
    return {unavailable:true,skipped:true,reason:'Academic Storage discovery explicitly excluded; no verified academic prefix'};
  }
  if(!bucket||!prefix) throw Error('Set FIREBASE_STORAGE_BUCKET and ACADEMIC_STORAGE_PREFIX for approved study materials');
  const [files]=await getStorage(app).bucket(bucket).getFiles({prefix});
  return files.map(f=>({name:f.name,generation:f.metadata.generation,size:f.metadata.size,hash:f.metadata.md5Hash}));
}
async function academic(){
  const collections=(await db.listCollections()).map(c=>c.id).filter(id=>/academic|question|mock|test|quizclash|study|chapter|material/i.test(id));
  return db.runTransaction(async tx=>{
    const sets=await tx.get(db.collection('testSets'));
    const mocks=await tx.get(db.collection('scheduledTests'));
    const quizzes=await tx.get(db.collection('quizClashTournaments'));
    const results=await tx.get(db.collection('testResults').select('testId'));
    const ranks=await tx.get(db.collection('leaderboard').select('testId'));
    const students=await tx.get(db.collection('students').select('academic.standard','academic.board','academic.subjects','archived'));
    const quizResults=await tx.get(db.collection('quizClashResults').select('eventId','competitionId','tournamentId'));
    const rows=(snapshot,kind)=>snapshot.docs.map(doc=>{
      const {standard,board,subject,testSetId,status,activeAttempts,dateTime,startsAt,duration,closesAt}=doc.data();
      return {id:doc.id,kind,standard,board,subject,testSetId,status,activeAttempts,
        dateTime:dateTime??startsAt?.toDate?.()?.toISOString(),duration,closesAt};
    });
    const banks=sets.docs.map(doc=>({...doc.data(),id:doc.id}));
    const events=[...rows(mocks,'mock'),...rows(quizzes,'quiz')];
    const protectedIds=new Set([...results.docs,...ranks.docs].map(d=>'mock/'+d.get('testId')));
    for(const result of quizResults.docs) for(const field of ['eventId','competitionId','tournamentId']){
      const id=result.get(field);
      if(id) protectedIds.add('quiz/'+id);
    }
    const cohort=students.docs.map(d=>({...d.get('academic'),archived:d.get('archived')}));
    return {collections,...inventory(Number(process.argv[2]),banks,events,protectedIds,Date.now(),cohort)};
  },{readOnly:true});
}
async function main(){
  if(process.env.FIRESTORE_EMULATOR_HOST||process.env.STORAGE_EMULATOR_HOST||process.env.FIREBASE_STORAGE_EMULATOR_HOST)
    throw Error('Production evidence cannot use emulators');
  if(!/^20\d\d$/.test(process.argv[2]??'')) throw Error('Supply academic starting year');
  const {access_token}=await credential.getAccessToken();
  const report={projectId,database,backend,dryRun:true};
  for(const [key,run] of Object.entries({rollout:()=>rollout(access_token),academic,materials})){
    try {report[key]=await run();}
    catch(e){report[key]={unavailable:true,reason:e.message};process.exitCode=1;}
  }
  console.log(JSON.stringify(report,null,2));
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
