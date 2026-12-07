import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { initializeApp as initializeAdmin, deleteApp as deleteAdmin } from 'firebase-admin/app';
import { getFirestore as adminFirestore } from 'firebase-admin/firestore';
import { initializeApp, deleteApp, type FirebaseApp } from 'firebase/app';
import { getFirestore, connectFirestoreEmulator, doc, getDoc, getDocs, collection, query, where, setDoc, updateDoc, terminate, type Firestore } from 'firebase/firestore';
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
    await adminDb.doc('testResults/legacy-private').set({ studentId: 'student1', historical: true });
    await adminDb.doc('academicAssessmentsV2/private-test').set({ questions: [{ correctIndex: 1 }] });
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
    await expect(setDoc(doc(owner, 'students/forged'), { parentId: 'parent1', mockTestSubscribed: true })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(setDoc(doc(owner, 'activationCodes/parent1'), { codes: ['FORGED'] })).rejects.toMatchObject({ code: 'permission-denied' });
  });
  it('blocks assessment key reads and client academic-field edits', async () => {
    const owner = client('parent1');
    const master = client('master', 'admin@vidyaeducare.com');
    await expect(getDoc(doc(owner, 'academicAssessmentsV2/private-test'))).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(getDoc(doc(master, 'academicAssessmentsV2/private-test'))).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(updateDoc(doc(owner, 'students/student1'), { 'academic.standard': '10th' })).rejects.toMatchObject({ code: 'permission-denied' });
  });
  it('limits historical results to owners and protects account status and wallet reserves', async () => {
    const owner = client('parent1');
    const other = client('parent2');
    await expect(getDoc(doc(owner, 'testResults/legacy-private'))).resolves.toHaveProperty('id', 'legacy-private');
    const resultQuery = (db: Firestore) => query(collection(db, 'testResults'), where('studentId', '==', 'student1'));
    await expect(getDocs(resultQuery(owner))).resolves.toHaveProperty('size', 1);
    await expect(getDocs(resultQuery(other))).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(getDoc(doc(other, 'testResults/legacy-private'))).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(updateDoc(doc(owner, 'users/parent1'), { status: 'Active' })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(setDoc(doc(other, 'wallets/parent2'), { balance: 0, coins: 0, reservedBalance: 500 })).rejects.toMatchObject({ code: 'permission-denied' });
  });
  it('blocks legacy key reads and all client result and ranking writes', async () => {
    const owner = client('parent1');
    const master = client('cutover-master', 'admin@vidyaeducare.com');
    for (const path of ['testSets/private', 'quizClashTournaments/private', 'legacyMockQuestionVersions/private', 'mockTestAttempts/private']) {
      await adminDb.doc(path).set({ correctAnswer: 'fixture' });
      await expect(getDoc(doc(owner, path))).rejects.toMatchObject({ code: 'permission-denied' });
    }
    for (const path of ['legacyMockQuestionVersions/private', 'mockTestAttempts/private']) {
      await expect(getDoc(doc(master, path))).rejects.toMatchObject({ code: 'permission-denied' });
    }
    await adminDb.doc('leaderboard/private-historical').set({ studentId: 'student1', parentId: 'parent1', score: 2 });
    await expect(getDoc(doc(owner, 'leaderboard/private-historical'))).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(getDoc(doc(master, 'leaderboard/private-historical'))).resolves.toHaveProperty('id', 'private-historical');
    for (const path of ['testResults/forged', 'leaderboard/forged']) {
      await expect(setDoc(doc(owner, path), { studentId: 'student1', score: 100 })).rejects.toMatchObject({ code: 'permission-denied' });
    }
    await expect(updateDoc(doc(owner, 'testResults/legacy-private'), { score: 100 })).rejects.toMatchObject({ code: 'permission-denied' });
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
});
