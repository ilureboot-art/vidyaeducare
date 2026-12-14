import { it, expect } from "vitest";
import { initializeApp, deleteApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { finishAttempt, sweepQuizExpiry } from "./quizclash-expiry";
import { startQuiz, saveQuizAnswer } from "./quizclash-assessment-v12";
const enabled = process.env.FIRESTORE_EMULATOR_HOST === "127.0.0.1:9082" && process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID === "demo-vidya-quiz";
it.skipIf(!enabled)("transactional duplicate finalization and late answer rejection", async () => {
  const app = initializeApp({projectId:"demo-vidya-quiz"}, "ipr04-expiry-test");
  const db = getFirestore(app);
  const q = Array.from({length:25}, (_,i)=>({id:"q"+i,optionCount:4,correctIndex:0}));
  const start = 1000000, end = start+900000;
  const ref = db.collection("quizClashAttemptsV12").doc("ipr04-synthetic-concurrency");
  const result = db.collection("quizClashResultsV12").doc(ref.id);
  try {
    await result.delete();
    await ref.set({studentId:"synthetic",eventId:"synthetic",medium:"English",contentLanguage:"EN",languageMappingRevision:"fixture",questionRevision:"fixture",status:"ACTIVE",state:startQuiz(q,start,start,end)});
    const save = () => db.runTransaction(async tx => {
      const a = (await tx.get(ref)).data()!;
      if(a.state.revision !== 0) return false;
      tx.update(ref,{state:saveQuizAnswer(q,a.state,start+1,0,"q0",0)});
      return true;
    });
    expect((await Promise.all([save(),save()])).filter(Boolean)).toHaveLength(1);
    const a = (await ref.get()).data()!;
    expect(()=>saveQuizAnswer(q,a.state,end,1,"q0",1)).toThrow();
    const finalize = (source:"submit"|"expiry") => db.runTransaction(async tx => {
      const current = (await tx.get(ref)).data()!;
      if(current.status !== "ACTIVE") return false;
      finishAttempt(db,tx,ref,current,4,q,end,source);
      return true;
    });
    expect((await Promise.all([finalize("submit"),finalize("expiry"),finalize("submit")])).filter(Boolean)).toHaveLength(1);
    expect(await finalize("expiry")).toBe(false);
    expect((await result.get()).data()).toMatchObject({score:1,unanswered:24,redeemable:false,cashSettlementEnabled:false});
    expect((await ref.get()).get("status")).toBe("FINALIZED");
  } finally {
    await ref.delete(); await result.delete(); await db.terminate(); await deleteApp(app);
  }
},60000);

it.skipIf(!enabled)("interrupted sweep preserves checkpoint and failed page remains retryable", async () => {
  const app = initializeApp({projectId:"demo-vidya-quiz"}, "ipr04-recovery-test");
  const db = getFirestore(app);
  const control = db.collection("quizClashExpiryControlV12").doc("cursor");
  const ref = db.collection("quizClashAttemptsV12").doc("zz-recovery-fixture");
  const prior = await control.get();
  try {
    await control.set({last:"zz-recovery"});
    await ref.set({status:"ACTIVE",state:{deadline:0}});
    await expect(sweepQuizExpiry(db,{afterChunk:async()=>{throw Error("synthetic interruption");}})).rejects.toThrow("synthetic interruption");
    expect((await control.get()).get("last")).toBe("zz-recovery");
    const retry = await sweepQuizExpiry(db);
    expect(retry.failed).toContain(ref.id);
    expect(retry.checkpointAdvanced).toBe(false);
    expect(retry.transactionAttempts).toBeGreaterThanOrEqual(1);
    expect((await control.get()).get("last")).toBe("zz-recovery");
    await ref.delete();
    const recovered = await sweepQuizExpiry(db);
    expect(recovered.checkpointAdvanced).toBe(true);
    expect((await control.get()).get("last")).toBeNull();
  } finally {
    await ref.delete();
    if(prior.exists) await control.set(prior.data()!); else await control.delete();
    await db.terminate(); await deleteApp(app);
  }
},60000);
