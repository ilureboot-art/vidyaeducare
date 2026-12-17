#!/usr/bin/env node
'use strict';
/**
 * M01 owner-operated Cloud Shell utility.
 * Usage: node scripts/m01-legacy-operator.cjs plan|notify|freeze|verify
 *
 * Every operation rechecks the exact project/database and the required
 * operator-supplied UTC window. No default timestamps are invented.
 * This tool NEVER deploys rules, never mutates test results, Wallet or IBA.
 */
const crypto=require('node:crypto');
const {initializeApp,applicationDefault}=require('firebase-admin/app');
const {getFirestore,Timestamp}=require('firebase-admin/firestore');
const phase=process.argv[2];
if(!['plan','notify','freeze','verify'].includes(phase))throw Error('Specify plan|notify|freeze|verify');
if(process.env.M01_PROJECT!=='vidyaeducare'||process.env.M01_DATABASE!=='vidyaeducaredatabase')
 throw Error('M01 project/database environment mismatch; refusing operation');
const freezeRaw=process.env.M01_FREEZE_AT||'',deadlineRaw=process.env.M01_SUBMISSION_DEADLINE||'';
const iso=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
if(!iso.test(freezeRaw)||!iso.test(deadlineRaw))throw Error('Exact UTC freeze and submission deadlines required');
const freezeMs=Date.parse(freezeRaw),deadlineMs=Date.parse(deadlineRaw);
if(!Number.isFinite(freezeMs)||!Number.isFinite(deadlineMs)||deadlineMs<=freezeMs)
 throw Error('Invalid freeze/drain window');
if(phase==='freeze'&&freezeMs-Date.now()<5*60*1000)
 throw Error('Freeze must be at least five minutes in the future after notices and rules readiness');
const app=initializeApp({projectId:'vidyaeducare',credential:applicationDefault()},'m01-operator');
const db=getFirestore(app,'vidyaeducaredatabase');
const runId=crypto.createHash('sha256').update(freezeRaw+'|'+deadlineRaw).digest('hex').slice(0,16);
const format=(x)=>new Date(x).toISOString();
const summary={project:'vidyaeducare',database:'vidyaeducaredatabase',phase,runId,freezeAt:freezeRaw,submissionDeadline:deadlineRaw,
 evidenceGeneratedAt:format(Date.now()),knownActiveScheduledTests:0,unknownWindowRecords:0,
 latestKnownScheduledDeadline:null,parentsToNotify:0,noticeDocumentsFound:0,noticeDocumentsCreated:0,
 browserLocalAttempts:'NOT_INSTRUMENTED',practiceSessions:'NOT_BOUNDED_BY_SERVER',activeClientProof:'NOT_AVAILABLE'};
const toMillis=(v)=>{
 if(v?.toMillis)return v.toMillis();
 if(typeof v==='string')return Date.parse(v);
 if(v instanceof Date)return v.getTime();
 return NaN;
};
async function docs(col){
 const all=[];let after=null;
 while(true){
  let q=db.collection(col).orderBy('__name__').limit(100);
  if(after)q=q.startAfter(after);
  const p=await q.get();all.push(...p.docs);
  if(p.size<100)break;
  after=p.docs[p.docs.length-1];
 }
 return all;
}
async function main(){
 const [tests,students,results]=await Promise.all([docs('scheduledTests'),docs('students'),docs('testResults')]);
 let latest=0;
 let lastPossibleFinish=0;
 for(const row of tests){
  const t=row.data();
  const start=toMillis(t.dateTime||t.startsAt);
  const duration=Number(t.duration);
  if(!Number.isFinite(start)||!Number.isInteger(duration)||duration<1||duration>300){
   summary.unknownWindowRecords++;continue;
  }
  const close=Math.max(start+duration*60000,toMillis(t.closesAt)||0,toMillis(t.availabilityEndsAt)||0);
  // Legacy clients start a full timer even at the end of the entry window.
  // Require a quiet transition, never extend client-controlled live scoring.
  if(start<=freezeMs && close+duration*60000>=freezeMs)
   lastPossibleFinish=Math.max(lastPossibleFinish,close+duration*60000);
  if(start<=freezeMs&&close>=freezeMs){
   summary.knownActiveScheduledTests++;
   latest=Math.max(latest,close);
  }
 }
 if(latest)summary.latestKnownScheduledDeadline=format(latest);
 summary.historicalResultCount=results.length;
 summary.invalidResultRecords=0;
 summary.duplicateStudentTestPairs=0;
 summary.resultStudentReferencesMissing=0;
 const studentIds=new Set(students.map(x=>x.id));
 const existingPairs=new Set();
 for(const row of results){
  const data=row.data(),id=data.studentId,testId=data.testId;
  if(typeof id!=='string'||!id||typeof testId!=='string'||!testId||
     typeof data.rawScore!=='number'||!Number.isFinite(data.rawScore)||
     typeof data.totalQuestions!=='number'||!Number.isFinite(data.totalQuestions)||
     data.rawScore<0||data.rawScore>data.totalQuestions){
   summary.invalidResultRecords++;continue;
  }
  if(!studentIds.has(id))summary.resultStudentReferencesMissing++;
  const pair=JSON.stringify([id,testId]);
  if(existingPairs.has(pair))summary.duplicateStudentTestPairs++;
  existingPairs.add(pair);
 }
 const parents=[...new Set(students.map(x=>x.get('parentId')).filter(x=>typeof x==='string'&&x))].sort();
 summary.parentsToNotify=parents.length;
 const noticePath=(uid)=>'notifications/m01-'+runId+'-'+crypto.createHash('sha256').update(uid).digest('hex').slice(0,24);
 for(const uid of parents)if((await db.doc(noticePath(uid)).get()).exists)summary.noticeDocumentsFound++;
 const freezeDoc=await db.doc('configs/legacyAdmissionFreezeV122').get();
 summary.freezeDocumentExists=freezeDoc.exists;
 summary.freezeDocumentMatches=freezeDoc.exists&&freezeDoc.get('freezeAt')?.toDate?.().toISOString()===freezeRaw&&
  freezeDoc.get('submissionDeadline')?.toDate?.().toISOString()===deadlineRaw;
 summary.latestPotentialLateFinish=lastPossibleFinish?format(lastPossibleFinish):null;
 summary.studentsWithoutParent=students.filter(x=>typeof x.get('parentId')!=='string'||!x.get('parentId').trim()).length;
 const blockers=[];
 if(lastPossibleFinish)blockers.push('FREEZE_OVERLAPS_POSSIBLE_LEGACY_TIMER');
 if(summary.studentsWithoutParent)blockers.push('MISSING_PARENT_NOTICE_TARGET');
 if(summary.unknownWindowRecords)blockers.push('UNKNOWN_SCHEDULED_TEST_WINDOWS');
 if(summary.invalidResultRecords||summary.duplicateStudentTestPairs||summary.resultStudentReferencesMissing)
  blockers.push('LEGACY_RESULT_CONFLICTS_REQUIRE_RECONCILIATION');
 if(!parents.length)blockers.push('NO_PARENT_ACCOUNTS_FOUND');
 if(latest>deadlineMs)blockers.push('DRAIN_DEADLINE_PRECEDES_ACTIVE_SCHEDULE');
 if(summary.freezeDocumentExists&&!summary.freezeDocumentMatches)blockers.push('FREEZE_DOCUMENT_CONFLICT');
 if(phase==='notify'){
  if(blockers.length)throw Error('Notification preflight blocked: '+blockers.join(','));
  if(process.env.M01_OWNER_AUTHORIZED_NOTICES!=='YES')throw Error('Missing owner notice authorization');
  for(const uid of parents){
   const doc=db.doc(noticePath(uid));
   const data={type:'assessment_maintenance',userId:uid,title:'Mock Test access transition / मॉक टेस्ट सूचना',
    message:'Please complete any already-started Mock Test before '+deadlineRaw+
      '. New legacy test access is scheduled to stop at '+freezeRaw+
      '. Please contact support if your result is not recorded. / सुरू असलेली परीक्षा अंतिम मुदतीपूर्वी पूर्ण करा.',
    status:'unread',priority:'high',timestamp:format(Date.now()),
    createdBy:'m01-controlled-transition',transitionRunId:runId};
   try{await doc.create(data);summary.noticeDocumentsCreated++}
   catch(e){if(e.code!==6&&e.code!=='already-exists')throw e;}
  }
  // Creation is evidence of stored notices, NOT of display, push delivery or reading.
  summary.studentNotificationDelivery='UNVERIFIED_REQUIRES_SEPARATE_CHANNEL';
 }
 if(phase==='freeze'){
  if(blockers.length)throw Error('Freeze preflight blocked: '+blockers.join(','));
  if(summary.noticeDocumentsFound!==parents.length)
   throw Error('Some parents lack a stored M01 notice');
  if(process.env.M01_OWNER_CONFIRMS_EXTERNAL_NOTICE!=='YES'||
     process.env.M01_OWNER_ACCEPTS_UNINSTRUMENTED_PRACTICE_CUTOFF!=='YES')
   throw Error('Missing explicit owner acknowledgment of notice delivery and browser-local cutoff risk');
  if(summary.freezeDocumentExists)throw Error('Freeze already configured; refusing overwrite');
  await db.doc('configs/legacyAdmissionFreezeV122').create({
   freezeAt:Timestamp.fromMillis(freezeMs),submissionDeadline:Timestamp.fromMillis(deadlineMs),
   createdAt:Timestamp.now(),transitionRunId:runId,createdBy:'m01-owner-cloud-shell',
   noticeCount:summary.noticeDocumentsFound,ownerPracticeCutoffAcknowledged:true
  });
  summary.freezeDocumentCreated=true;
  summary.note='Freeze config written. This is NOT an enforced freeze until the transitional Rules are deployed and verified before freezeAt.';
 }
 summary.blockers=blockers;
 summary.result=phase==='plan'?'READ_ONLY_PLAN':phase==='notify'?'STORED_NOTICES_ONLY':
   phase==='freeze'?'FREEZE_CONFIG_CREATED_NOT_ENFORCED':'READ_ONLY_VERIFICATION';
 process.stdout.write(JSON.stringify(summary,null,2)+'\n');
}
main().then(()=>process.exit(0)).catch(e=>{console.error('M01 FAILED CLOSED:',e.message);process.exit(2)});
