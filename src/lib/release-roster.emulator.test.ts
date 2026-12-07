import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { approvedMonthlyRanking, startRosterFreeze, stepRosterFreeze, rosterProgress } from './monthly-participation-v2';

const active = process.env.RUN_PROFILE_RULES_EMULATOR === '1' &&
  process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:9081';

describe.skipIf(!active)('release roster freezes on the named Firestore database', () => {
  let app: ReturnType<typeof initializeApp>;
  let db: Firestore;
  beforeAll(async () => {
    app = initializeApp({ projectId: 'demo-vidya-release-roster' }, 'release-roster');
    db = getFirestore(app, 'vidyaeducaredatabase');
    await db.doc('users/roster-owner').set({ status: 'Active' });
  });
  afterAll(async () => { await db.terminate(); await deleteApp(app); });
  const month = '2090-06';
  const cohorts = process.env.RUN_RELEASE_LOAD === '1' ? [200, 201, 1000, 5000, 10000] : [200, 201];
  for (const [index, count] of cohorts.entries()) {
    it(`freezes ${count} students without truncating or duplicating the roster`, async () => {
      const standard = index + 4;
      const key = (i: number) => `roster-${standard}-${String(i).padStart(6, '0')}`;
      const seedStart = performance.now();
      for (let start = 0; start < count; start += 1000) {
        const commits = [];
        for (let page = start; page < Math.min(start + 1000, count); page += 250) {
          const batch = db.batch();
          for (let i = page; i < Math.min(page + 250, count); i++) {
            batch.create(db.doc(`students/${key(i)}`), {
              parentId: 'roster-owner', academic: { board: 'SSC', standard: `${standard}th`, medium: 'MARATHI' },
            });
          }
          commits.push(batch.commit());
        }
        await Promise.all(commits);
      }
      const seedMs = performance.now() - seedStart;
      const start = performance.now();
      let job = await startRosterFreeze(db, month, standard, 'fixture-admin', Date.now(), 200);
      expect(job.expected).toBe(count);
      const latency: number[] = [];
      while (job.status !== 'COMPLETE') {
        const tick = performance.now();
        if (!job.scanned && count === 201) {
          const results = await Promise.all([stepRosterFreeze(db, month, standard), stepRosterFreeze(db, month, standard)]);
          expect(results[0].scanned).toBe(200);
          expect(results[1].scanned).toBe(200);
          job = (await rosterProgress(db, month, standard))!;
          // Move an existing student out and add a new one after the cutoff.
          await Promise.all([
            db.doc(`students/${key(200)}`).update({ 'academic.standard': '12th' }),
            db.doc(`students/${key(900000)}`).set({ parentId: 'roster-owner', academic: { board: 'SSC', standard: `${standard}th`, medium: 'MARATHI' } }),
          ]);
        } else job = await stepRosterFreeze(db, month, standard);
        latency.push(performance.now() - tick);
      }
      const freezeMs = performance.now() - start;
      const snapshot = (await db.doc(`assessmentMonthlyRequirementsV2/${month}_${standard}`).get()).data();
      expect(snapshot?.enrolled).toBe(count);
      expect(job.scanned).toBe(count);
      const pages = await db.collection(snapshot!.pageCollection).get();
      const ids = pages.docs.flatMap(doc => doc.data().rows.map((row: { studentId: string }) => row.studentId));
      expect(new Set(ids).size).toBe(count);
      expect(ids.includes(key(count - 1))).toBe(true);
      expect(ids.includes(key(900000))).toBe(false);
      const retried = await stepRosterFreeze(db, month, standard);
      expect(retried.revision).toBe(snapshot?.rosterRevision);
      let rankingMs: number | null = null;
      if (count === 10000) {
        const beforeRanking = performance.now();
        const reviewed = await db.runTransaction(tx => approvedMonthlyRanking(db, tx, month, undefined, standard), { readOnly: true });
        rankingMs = Math.round(performance.now() - beforeRanking);
        expect(reviewed.standards[0].participants).toHaveLength(count);
        expect(reviewed.standards[0].leadingCandidates).toEqual([]);
      }
      const sorted = latency.toSorted((a, b) => a - b);
      console.log('ROSTER_BENCH', JSON.stringify({ count, seedMs: Math.round(seedMs), freezeMs: Math.round(freezeMs), rankingMs,
        p95StepMs: Math.round(sorted[Math.ceil(sorted.length * 0.95) - 1]), pages: pages.size,
        rssMiB: Math.round(process.memoryUsage().rss / 1048576), failures: 0 }));
    }, 180000);
  }
});
