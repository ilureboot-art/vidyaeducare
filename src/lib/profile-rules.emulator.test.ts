import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { initializeApp as initializeAdmin, deleteApp as deleteAdmin } from 'firebase-admin/app';
import { getFirestore as adminFirestore } from 'firebase-admin/firestore';
import { initializeApp, deleteApp, type FirebaseApp } from 'firebase/app';
import { getFirestore, connectFirestoreEmulator, doc, getDoc, setDoc, updateDoc, deleteDoc, serverTimestamp, terminate, type Firestore } from 'firebase/firestore';
const enabled = process.env.RUN_PROFILE_RULES_EMULATOR === '1' && process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:9081';
describe.skipIf(!enabled)('isolated profile and ReferBolt rules enforcement', () => {
  const clients: { app: FirebaseApp; db: Firestore }[] = [];
  let adminApp: ReturnType<typeof initializeAdmin>;
  let adminDb: ReturnType<typeof adminFirestore>;
  const client = (uid: string, email = `${uid}@test.invalid`, verified = true) => {
    const app = initializeApp({ projectId: 'demo-vidya-profile-rules', apiKey: 'demo-key' }, `${uid}-${clients.length}`);
    const db = getFirestore(app);
    connectFirestoreEmulator(db, '127.0.0.1', 9081, { mockUserToken: { sub: uid, user_id: uid, email, email_verified: verified } });
    clients.push({ app, db }); return db;
  };
  beforeAll(async () => {
    adminApp = initializeAdmin({ projectId: 'demo-vidya-profile-rules' }, 'profile-rules-tests');
    adminDb = adminFirestore(adminApp);
    await adminDb.doc('students/student1').set({ parentId: 'parent1', name: 'Test student', mockTestSubscribed: false });
    await adminDb.doc('users/parent1').set({ name: 'Test parent', purchasedMockTest: false });
    await adminDb.doc('referbolt/parent1').set({ autoRenew: false, isSubscribed: false, totalCommissions: 0 });
  }, 20000);
  afterAll(async () => {
    await Promise.all(clients.map(async c => { await terminate(c.db); await deleteApp(c.app); }));
    await adminDb.terminate(); await deleteAdmin(adminApp);
  });
  it('allows parent reads and ordinary edits, denies other parents and ownership changes', async () => {
    const owner = client('parent1'), other = client('parent2');
    expect((await getDoc(doc(owner, 'students/student1'))).exists()).toBe(true);
    await expect(getDoc(doc(other, 'students/student1'))).rejects.toMatchObject({ code: 'permission-denied' });
    await updateDoc(doc(owner, 'students/student1'), { name: 'Updated test student' });
    await expect(updateDoc(doc(other, 'students/student1'), { parentId: 'parent2' })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(updateDoc(doc(owner, 'students/student1'), { parentId: 'parent2' })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(updateDoc(doc(owner, 'students/student1'), { mockTestSubscribed: true })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(updateDoc(doc(owner, 'students/student1'), { mockTestEntitlement: { verifiedPaid: true } })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(updateDoc(doc(owner, "users/parent1"), { status: "Active" })).rejects.toMatchObject({code:"permission-denied"});
    await expect(updateDoc(doc(owner, 'students/student1'), { 'academic.standard': '10' })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(setDoc(doc(owner, 'students/forged'), { parentId: 'parent1', mockTestSubscribed: true })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(setDoc(doc(owner, 'activationCodes/parent1'), { codes: ['FORGED'] })).rejects.toMatchObject({ code: 'permission-denied' });
  });
  it('allows boolean autoRenew only, denies subscription and commission forgery', async () => {
    const db = client('parent1');
    await updateDoc(doc(db, 'referbolt/parent1'), { autoRenew: true });
    for (const values of [{ isSubscribed: true }, { totalCommissions: 9999 }, { autoRenew: 'yes' }]) {
      await expect(updateDoc(doc(db, 'referbolt/parent1'), values)).rejects.toMatchObject({ code: 'permission-denied' });
    }
  });
  it('denies client user creation and paid/role forgery, preserves profile edits', async () => {
    const db = client('parent1');
    await updateDoc(doc(db, 'users/parent1'), { name: 'New name' });
    for (const values of [{ purchasedMockTest: true }, { mockTestSubscription: { status: 'ACTIVE' } }, { role: 'Head Admin' }]) {
      await expect(updateDoc(doc(db, 'users/parent1'), values)).rejects.toMatchObject({ code: 'permission-denied' });
    }
    await expect(setDoc(doc(db, 'users/forged'), { purchasedMockTest: true })).rejects.toMatchObject({ code: 'permission-denied' });
    const unverified = client('fakeadmin', 'admin@vidyaeducare.com', false);
    await expect(getDoc(doc(unverified, 'students/student1'))).rejects.toMatchObject({ code: 'permission-denied' });
  });
  it('requires server writes for commission values and audit events', async () => {
    const admin = client('real-admin', 'admin@vidyaeducare.com');
    await adminDb.doc('configs/store').set({ ibaCommissionRate: 10, unrelated: true });
    await updateDoc(doc(admin, 'configs/store'), { unrelated: false });
    await expect(updateDoc(doc(admin, 'configs/store'), { ibaCommissionRate: 15 })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(updateDoc(doc(admin, 'configs/store'), { ibaPrimarySplitPercentage: 70 })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(updateDoc(doc(admin, 'users/parent1'), { commission_rate: 0 })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(setDoc(doc(admin, 'ibaCommissionConfigHistory/forged'), { adminId: 'real-admin' })).rejects.toMatchObject({ code: 'permission-denied' });
  });

  it('blocks browser-created QuizClash results and rejects forged or mutable results', async () => {
    const owner = client('parent1'), other = client('parent2');
    const payload = { tournamentId: 'demo-tournament', userId: 'parent1', studentId: 'student1', score: 5, timeTaken: 10, timestamp: serverTimestamp() };
    await expect(setDoc(doc(owner,'quizClashResults/ipr-owned'),payload)).rejects.toMatchObject({code:'permission-denied'});
    await adminDb.doc('quizClashResults/legacy').set({...payload,timestamp:new Date()});
    expect((await getDoc(doc(owner,'quizClashResults/legacy'))).get('score')).toBe(5);
    await expect(getDoc(doc(other,'quizClashResults/legacy'))).rejects.toMatchObject({code:'permission-denied'});
    await expect(updateDoc(doc(owner,'quizClashResults/legacy'),{score:99})).rejects.toMatchObject({code:'permission-denied'});
    for(const name of ['ContributionReportsV12','CycleReportsV12','LedgerAuditV12','ExpiryRunsV12','ExpiryControlV12','CorrectedResultsV12','AccessConfig','AccessApprovals','AccessHistory','AttemptsV12','PrivateQuestionsV12','ResultsV12','RankingsV12','AllocationsV12']){
      const ref=doc(owner,'quizClash'+name+'/test');
      await expect(setDoc(ref,payload)).rejects.toMatchObject({code:'permission-denied'});
      await expect(getDoc(ref)).rejects.toMatchObject({code:'permission-denied'});
    }
    await expect(setDoc(doc(other, 'quizClashResults/ipr-forged'), { ...payload, userId: 'parent2' })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(setDoc(doc(owner, 'quizClashResults/ipr-prize'), { ...payload, prize: 250 })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(updateDoc(doc(owner, 'quizClashResults/ipr-owned'), { score: 99 })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(deleteDoc(doc(owner, 'quizClashResults/ipr-owned'))).rejects.toMatchObject({ code: 'permission-denied' });
  });
  it('permits owned practice results but rejects new monetary eligibility and leaderboard writes', async () => {
    const owner = client('parent1');
    const payload = { studentId: 'student1', testId: 'demo-test', isLive: false, accessType: 'BACKDATED_PRACTICE', rankingEligible: false, perTestCashPrizeEligible: false, monthlyCashPrizeEligible: false };
    await setDoc(doc(owner, 'testResults/ipr-practice'), payload);
    for (const field of ['rankingEligible', 'perTestCashPrizeEligible', 'monthlyCashPrizeEligible']) {
      await expect(setDoc(doc(owner, 'testResults/ipr-' + field), { ...payload, [field]: true })).rejects.toMatchObject({ code: 'permission-denied' });
    }
    await expect(setDoc(doc(owner, 'leaderboard/ipr-new'), payload)).rejects.toMatchObject({ code: 'permission-denied' });
  });

});
