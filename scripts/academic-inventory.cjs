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
// Pin all pages to one server snapshot; never silently fall back to live reads.
async function paged(query, label, readTime){
  const {FieldPath}=require('firebase-admin/firestore');
  const docs=[]; const seen=new Set(); let cursor;
  const ordered=query.orderBy(FieldPath.documentId());
  for(;;){
    const page=await retry(async()=>db.runTransaction(tx=>tx.get(
      (cursor?ordered.startAfter(cursor):ordered).limit(100)
    ),{readOnly:true,readTime}));
    for(const doc of page.docs){
      if(seen.has(doc.id)) throw Error('Duplicate document in '+label);
      seen.add(doc.id); docs.push(doc);
    }
    console.error(label+': '+docs.length+' documents');
    if(page.size<100) break;
    cursor=page.docs[page.docs.length-1];
  }
  const count=await retry(()=>db.runTransaction(tx=>tx.get(query.count()),{readOnly:true,readTime}));
  if(count.data().count!==docs.length) throw Error('Incomplete snapshot: '+label);
  return {docs};
}
async function retry(fn){
  for(let i=0;;i++){
    try{return await fn();}
    catch(e){if(i>=3||![4,8,10,14].includes(Number(e.code)))throw e;
      await new Promise(r=>setTimeout(r,1000*2**i));}
  }
}
async function academic(){
  const collections=(await db.listCollections()).map(c=>c.id).filter(id=>/academic|question|mock|test|quizclash|study|chapter|material/i.test(id));
  const anchor=await retry(()=>db.collection('testSets').limit(1).get());
  const readTime=anchor.readTime;
  if(!readTime) throw Error('Snapshot read time unavailable');
  {
    const sets=await paged(db.collection('testSets'),'testSets',readTime);
    const mocks=await paged(db.collection('scheduledTests'),'scheduledTests',readTime);
    const quizzes=await paged(db.collection('quizClashTournaments'),'quizClashTournaments',readTime);
    const results=await paged(db.collection('testResults').select('testId'),'testResults',readTime);
    const ranks=await paged(db.collection('leaderboard').select('testId'),'leaderboard',readTime);
    const students=await paged(db.collection('students').select('academic.standard','academic.board','academic.subjects','archived'),'students',readTime);
    const quizResults=await paged(db.collection('quizClashResults').select('eventId','competitionId','tournamentId'),'quizClashResults',readTime);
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
    const languageCounts={mr:0,en:0};
    for(const bank of banks) for(const q of Array.isArray(bank.questions)?bank.questions:[])
      for(const lang of ['mr','en']) if(typeof q?.text?.[lang]==='string'&&q.text[lang].trim()) languageCounts[lang]++;
    return {collections,snapshotReadTime:readTime.toDate().toISOString(),languageCounts,...inventory(Number(process.argv[2]),banks,events,protectedIds,Date.now(),cohort)};
  }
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
