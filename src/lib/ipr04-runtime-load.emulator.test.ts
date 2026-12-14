import { it, expect } from "vitest";
import { initializeApp, deleteApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { createHash } from "node:crypto";
import { writeFileSync, mkdirSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { sweepQuizExpiry } from "./quizclash-expiry";
import { startQuiz } from "./quizclash-assessment-v12";
import { quizClashCalendar } from "./quizclash-calendar-v12";
import { prepareBilingualQuizReview } from "./quizclash-bilingual-adapter-v1";
const enabled = process.env.RUN_IPR04_LOAD === "1" && process.env.FIRESTORE_EMULATOR_HOST === "127.0.0.1:9082" && process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID === "demo-vidya-quiz";
it.skipIf(!enabled)("isolated expiry backlog load and checkpoint restart", async () => {
 const count = Number(process.env.IPR04_LOAD_COUNT);
 expect([100,1000,5000,10000]).toContain(count);
 const app = initializeApp({projectId:"demo-vidya-quiz"}, "ipr04-load");
 const db = getFirestore(app);
 const event = quizClashCalendar(2020)[0];
 const start = Date.parse(event.startsAt), end = Date.parse(event.endsAt);
 expect(end).toBeLessThan(Date.now());
 const mapping = {language:"EN" as const,revision:"a".repeat(64),scopeId:event.id,product:"QuizClash" as const,approved:true as const};
 const banks = (["MR","EN"] as const).map(language=>({language,questions:Array.from({length:25},(_,i)=>({id:language+i,familyId:"f"+i,prompt:"Fixture "+i,sourceRef:"demo",options:["a","b","c","d"],correctIndex:0}))}));
 const bank = prepareBilingualQuizReview(2020,event.id,mapping.revision,banks,mapping).review;
 const q = Array.from({length:25},(_,i)=>({id:"EN"+i,optionCount:4,correctIndex:0}));
 const attempts = db.collection("quizClashAttemptsV12"), results = db.collection("quizClashResultsV12");
 const latencies:number[] = [], failures:string[] = [];
 let scanned=0, finalized=0, peakRss=process.memoryUsage().rss, recovery=false;
 const dir="load-evidence"; mkdirSync(dir,{recursive:true});
 let t=performance.now();
 try {
 await db.collection("quizClashEventsV12").doc(event.id).set({...event,status:"PUBLISHED",questionRevision:bank.revision});
 await db.collection("quizClashPrivateQuestionsV12").doc(event.id).set({...bank,languageMapping:mapping});
 for(let i=0;i<count;i+=400){
 const batch=db.batch();
 for(let j=i;j<Math.min(i+400,count);j++){
 const studentId="synthetic-"+j;
 const id=createHash("sha256").update(JSON.stringify([event.id,studentId])).digest("hex");
 batch.create(attempts.doc(id),{studentId,eventId:event.id,medium:"English",contentLanguage:"EN",languageMappingRevision:mapping.revision,questionRevision:bank.revision,status:"ACTIVE",accessSnapshot:{decision:"ELIGIBLE"},state:startQuiz(q,start,start,end)});
 }
 await batch.commit();
 }
 t=performance.now();
 for(let i=0;i<Math.ceil(count/100)+3;i++){
 const begin=performance.now();
 const page=await sweepQuizExpiry(db);
 latencies.push(performance.now()-begin); scanned+=page.scanned; finalized+=page.finalized; failures.push(...page.failed);
 peakRss=Math.max(peakRss,process.memoryUsage().rss);
 if(i===0){const cursor=await db.collection("quizClashExpiryControlV12").doc("cursor").get(); recovery=typeof cursor.get("last")==="string";}
 if(page.scanned===0)break;
 }
 const elapsed=performance.now()-t;
 const docs=await results.get();
 const active=(await attempts.where("status","==","ACTIVE").count().get()).data().count;
 const duplicates=docs.size-new Set(docs.docs.map(d=>d.get("studentId"))).size;
 const financialInactive=docs.docs.every(d=>d.get("cashSettlementEnabled")===false&&d.get("redeemable")===false)&&(await db.collection("wallets").limit(1).get()).empty&&(await db.collection("transactions").limit(1).get()).empty;
 latencies.sort((a,b)=>a-b);
 const evidence={count,scanned,finalized,results:docs.size,active,duplicates,failedAttempts:failures.length,elapsedMs:elapsed,throughputPerSecond:finalized/(elapsed/1000),batchLatencyP95Ms:latencies[Math.max(0,Math.ceil(latencies.length*.95)-1)],peakSampledNodeRssBytes:peakRss,checkpointPersisted:recovery,financialInactive,transactionConflicts:null,retryCounts:null,workerInterruptionRecovery:null,mode:"expired backlog; worker concurrency 8; emulator only"};
 writeFileSync(dir+"/load-"+count+".json",JSON.stringify(evidence,null,2));
 console.log(JSON.stringify(evidence));
 expect(finalized).toBe(count);expect(docs.size).toBe(count);expect(active).toBe(0);expect(duplicates).toBe(0);expect(failures).toHaveLength(0);expect(financialInactive).toBe(true);expect(recovery).toBe(true);
 } finally {await db.terminate();await deleteApp(app);}
}, 1800000);
