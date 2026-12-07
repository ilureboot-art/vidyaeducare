import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const project = 'demo-vidya-rc2';
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:9081');
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:9099');
assert.equal(process.env.GCLOUD_PROJECT, project);
const sizes = (process.env.RC2_COHORTS ?? '50,100,250,500,1000').split(',').map(Number);
assert(sizes.every(size => Number.isInteger(size) && size > 0 && size <= 1000));
const origin = 'http://127.0.0.1:9192';
const app = initializeApp({ projectId: project });
const db = getFirestore(app, 'vidyaeducaredatabase');
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '-H', '127.0.0.1', '-p', '9192'], {
  stdio: 'inherit',
  env: { ...process.env, VIDYA_LOCAL_DEMO_PROJECT: project },
});
const route = '/api/mock-test/v2';
const password = 'Fixture-only-password-456';
const choices = Array(25).fill(1);

async function signup(email) {
  const response = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  assert.equal(response.status, 200);
  const { localId, idToken } = await response.json();
  return { uid: localId, token: idToken };
}

async function request(actor, body, path = route) {
  const response = await fetch(origin + path, {
    ...(body && { method: 'POST', body: JSON.stringify(body) }),
    headers: { Authorization: 'Bearer ' + actor.token, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(90_000),
  });
  return { status: response.status, data: await response.json() };
}

async function stage(name, tasks) {
  const started = performance.now();
  const outcomes = await Promise.allSettled(tasks.map(async task => {
    const at = performance.now();
    await task();
    return performance.now() - at;
  }));
  const elapsed = performance.now() - started;
  const latencies = outcomes.flatMap(outcome => outcome.status === 'fulfilled' ? [outcome.value] : []).sort((a, b) => a - b);
  const percentile = percent => Math.round(latencies[Math.ceil(latencies.length * percent) - 1] ?? 0);
  console.log('RC2_STAGE ' + JSON.stringify({
    name, requests: tasks.length, success: latencies.length, errors: tasks.length - latencies.length,
    retries: 0, elapsedMs: Math.round(elapsed), requestsPerSecond: Math.round(tasks.length * 1000 / elapsed),
    p50: percentile(.5), p95: percentile(.95), p99: percentile(.99),
    driverRssMiB: Math.round(process.memoryUsage().rss / 1048576),
  }));
  const failure = outcomes.find(outcome => outcome.status === 'rejected');
  if (failure) throw failure.reason;
}

try {
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      if ((await fetch(origin + route)).status === 401) break;
    } catch {}
    assert(attempt < 59, 'Local app did not start');
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  for (const size of sizes) {
    const run = randomUUID().slice(0, 8);
    const testId = 'assessment-' + run;
    const students = [];
    for (let offset = 0; offset < size + 1; offset += 20) {
      students.push(...await Promise.all(Array.from({ length: Math.min(20, size + 1 - offset) }, (_, index) =>
        signup(`rc2-${run}-${offset + index}@example.test`))));
    }
    const unpaid = students.pop();
    const writer = db.bulkWriter();
    const writes = [];
    const seed = (path, value) => writes.push(writer.set(db.doc(path), value));
    const now = Date.now();
    const startsAt = new Date(now - 1000).toISOString();
    seed('academicAssessmentsV2/' + testId, {
      startsAt, planId: 'synthetic-plan', parentSubjectId: 'synthetic-science', standard: 4,
      medium: 'MARATHI', status: 'PUBLISHED', competitionId: testId,
      questions: Array.from({ length: 25 }, () => ({ text: 'Synthetic fixture', options: ['A', 'B', 'C', 'D'], correctIndex: 1 })),
    });
    seed('assessmentCompetitionEventsV2/' + testId, {
      scope: { startsAt }, policy: { policyVersion: '2.0' }, variants: [{ testId, medium: 'MARATHI' }],
    });
    for (const student of [...students, unpaid]) {
      seed('users/' + student.uid, { status: 'Active' });
      seed('students/' + student.uid, { parentId: student.uid, name: 'Synthetic student',
        academic: { board: 'SSC', standard: '4th', medium: 'MARATHI' } });
      if (student === unpaid) continue;
      seed('transactions/' + student.uid, { user: student.uid, type: 'Purchase', status: 'Completed', amount: -500, finalPrice: 500 });
      seed('studentEntitlements/' + student.uid, {
        parentId: student.uid, productId: 'fixture', status: 'ACTIVE', accessType: 'PAID_SUBSCRIPTION',
        purchaseTransactionId: student.uid, startsAt: new Date(now - 60_000).toISOString(),
        expiresAt: new Date(now + 3_600_000).toISOString(),
      });
    }
    await writer.close();
    await Promise.all(writes);
    const body = (student, action, answers) => ({ studentId: student.uid, testId, action, choices: answers });
    assert.equal((await request(unpaid, body(students[0], 'start'))).status, 403);
    assert.equal((await request(unpaid, body(unpaid, 'start'))).status, 403);
    await stage('start:' + size, students.map(student => async () => {
      const result = await request(student, body(student, 'start'));
      assert.equal(result.status, 200, JSON.stringify(result.data));
      assert.equal(result.data.questions.length, 25);
      assert.deepEqual(Object.keys(result.data.questions[0]).sort(), ['options', 'text']);
    }));
    await stage('save:' + size, students.map(student => async () => {
      const result = await request(student, body(student, 'save', choices));
      assert.equal(result.status, 200);
      assert.equal(result.data.saved, true);
    }));
    for (const action of ['submit', 'submit-replay']) {
      await stage(action + ':' + size, students.map(student => async () => {
        const result = await request(student, body(student, 'submit', action === 'submit' ? choices : Array(25).fill(0)));
        assert.equal(result.status, 200, JSON.stringify(result.data));
        assert.equal(result.data.result.score, 25);
        assert.equal(result.data.result.rankingEligible, true);
        assert.equal(result.data.result.cashEligible, true);
      }));
    }
    await stage('result:' + size, students.map(student => async () => {
      const result = await request(student, undefined, route + '?studentId=' + student.uid);
      assert.equal(result.status, 200);
      assert.equal(result.data.results.length, 1);
      assert.equal(result.data.results[0].score, 25);
    }));
    for (const collection of ['academicAttemptsV2', 'academicResultsV2', 'assessmentCompetitionEntriesV2']) {
      const { count } = (await db.collection(collection).where('testId', '==', testId).count().get()).data();
      assert.equal(count, size, collection);
    }
    console.log('RC2_INTEGRITY ' + JSON.stringify({ size, fixtureWrites: writes.length, attempts: size, results: size, entries: size }));
  }
} finally {
  server.kill();
  await db.terminate();
  await deleteApp(app);
}
