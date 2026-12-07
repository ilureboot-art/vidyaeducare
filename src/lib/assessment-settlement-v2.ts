import { createHash } from 'node:crypto';
import type { DocumentData, Firestore, Transaction } from 'firebase-admin/firestore';
import { POLICY, perTestCash } from './academic-policy-v2';
import { TestEngineError } from './server-test-engine';

const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const monthMs = 30 * 86_400_000;

function extendExpiry(value: unknown, now: number) {
  const date = value && typeof value === 'object' && 'toDate' in value
    ? (value as { toDate(): Date }).toDate()
    : typeof value === 'string' || value instanceof Date ? new Date(value) : undefined;
  const expiry = date?.getTime();
  if (value != null && !Number.isFinite(expiry)) throw new TestEngineError('AI entitlement requires reconciliation.', 409);
  return new Date(Math.max(now, expiry ?? now) + monthMs);
}

async function readRanking(db: Firestore, tx: Transaction, testId: string, now: number) {
  const test = (await tx.get(db.doc(`academicAssessmentsV2/${testId}`))).data();
  if (!test || test.status !== 'PUBLISHED') throw new TestEngineError('Assessment not found.', 404);
  const plan = (await tx.get(db.doc(`academicAnnualPlansV2/${test.planId}`))).data();
  const slot = Array.isArray(plan?.testIds) ? plan.testIds.indexOf(testId) + 1 : 0;
  if (!plan || plan.status !== 'PUBLISHED' || !slot || !Number.isInteger(plan.startYear) ||
      plan.board !== 'SSC' || test.standard !== plan.standard || test.medium !== plan.medium ||
      test.parentSubjectId !== plan.parentSubjectId || !Number.isFinite(Date.parse(test.startsAt))) {
    throw new TestEngineError('Assessment and published annual plan require reconciliation.', 409);
  }
  const poolId = digest([plan.board, plan.startYear, plan.standard, plan.parentSubjectId, slot]);
  const settlementRef = db.doc(`assessmentRewardSettlementsV2/${poolId}`);
  const existing = (await tx.get(settlementRef)).data();
  if (existing) {
    if (existing.testId !== testId) throw new TestEngineError('This annual slot already has a settlement.', 409);
    return { settlementRef, poolId, existing, blockers: [], winners: [], revision: null };
  }

  const [siblings, attempts] = await Promise.all([
    tx.get(db.collection('academicAnnualPlansV2').where('standard', '==', plan.standard)),
    tx.get(db.collection('academicAttemptsV2').where('testId', '==', testId)),
  ]);
  const blockers: string[] = [];
  if (Date.parse(test.startsAt) + 900_000 > now) blockers.push('Assessment window remains open.');
  if (siblings.docs.some(doc => doc.id !== test.planId && doc.data().startYear === plan.startYear &&
      doc.data().board === plan.board &&
      (doc.data().parentSubjectId === plan.parentSubjectId || doc.data().medium !== plan.medium))) {
    blockers.push('Another medium or matching subject plan exists for this standard and year. Review is required.');
  }
  if (attempts.docs.some(doc => !doc.data().result)) blockers.push('Some assessment attempts require finalization.');
  const eligible = attempts.docs.flatMap(doc => {
    const attempt = doc.data();
    const result = attempt.result;
    if (!result || result.testId !== testId || result.studentId !== attempt.studentId ||
      result.parentId !== attempt.parentId || result.rankingEligible !== true || result.max !== POLICY.questions ||
      !Number.isInteger(result.score) || !perTestCash({
        studentId: attempt.studentId, testId, standard: test.standard, access: attempt.policy?.access,
        verifiedPaid: attempt.policy?.verifiedPaid === true, live: true, valid: true, score: result.score, max: result.max,
      })) return [];
    return [{ studentId: attempt.studentId as string, parentId: attempt.parentId as string, score: result.score as number }];
  }).sort((a, b) => b.score - a.score || a.studentId.localeCompare(b.studentId));

  const limit = POLICY.prizesPaise.length;
  if (eligible.slice(0, limit).some((row, index) => row.score === eligible[index + 1]?.score)) {
    blockers.push('A tie affects the rewarded ranks. Review is required.');
  }
  const winners = eligible.slice(0, limit).map((row, index) => ({
    ...row, rank: index + 1, amountPaise: POLICY.prizesPaise[index],
    doubtSolverMonths: 1, notesGeneratorMonths: index < 3 ? 1 : 0,
  }));
  return { settlementRef, poolId, existing: null, blockers, winners, revision: digest([testId, winners]) };
}

export async function previewTestSettlement(db: Firestore, testId: string, now = Date.now()) {
  return db.runTransaction(async tx => {
    const { poolId, existing, blockers, winners, revision } = await readRanking(db, tx, testId, now);
    return { poolId, existing, blockers, winners, revision };
  }, { readOnly: true });
}

export async function settleTestRewards(db: Firestore, testId: string, actorId: string, revision: string) {
  return db.runTransaction(async tx => {
    const now = Date.now();
    const ranking = await readRanking(db, tx, testId, now);
    if (ranking.existing) return { ...ranking.existing, replayed: true };
    if (ranking.blockers.length) throw new TestEngineError(ranking.blockers.join(' '), 409);
    if (!ranking.winners.length || ranking.revision !== revision) {
      throw new TestEngineError('Refresh the settlement preview before approval.', 409);
    }
    const owners = [...new Set(ranking.winners.map(row => row.parentId))];
    const wallets = owners.map(uid => db.doc(`wallets/${uid}`));
    const entitlements = owners.map(uid => db.doc(`aiAccess/${uid}`));
    const snapshots = await tx.getAll(...wallets, ...entitlements);
    const performedAt = new Date(now).toISOString();

    owners.forEach((uid, index) => {
      const wins = ranking.winners.filter(row => row.parentId === uid);
      const balance = snapshots[index].data()?.balance;
      if (typeof balance !== 'number' || balance < 0 || !Number.isSafeInteger(Math.round(balance * 100)) ||
          Math.abs(balance * 100 - Math.round(balance * 100)) > 0.00001) {
        throw new TestEngineError('Wallet requires reconciliation.', 409);
      }
      const paise = Math.round(balance * 100) + wins.reduce((total, row) => total + row.amountPaise, 0);
      if (!Number.isSafeInteger(paise)) throw new TestEngineError('Wallet balance exceeds safe limits.', 409);
      const access = snapshots[owners.length + index].data();
      const update: DocumentData = {
        doubtSolverExpiresAt: new Date(
          extendExpiry(access?.doubtSolverExpiresAt, now).getTime() + (wins.length - 1) * monthMs,
        ),
      };
      const notes = wins.filter(row => row.notesGeneratorMonths).length;
      if (notes) update.notesGeneratorExpiresAt = new Date(
        extendExpiry(access?.notesGeneratorExpiresAt, now).getTime() + (notes - 1) * monthMs,
      );
      tx.update(wallets[index], { balance: paise / 100 });
      tx.set(entitlements[index], update, { merge: true });
      for (const win of wins) {
        const id = `assessment_v2_${digest([ranking.poolId, win.studentId])}`;
        tx.create(db.doc(`transactions/${id}`), {
          user: uid, type: 'AssessmentRewardV2', description: 'MockArena assessment reward',
          amount: win.amountPaise / 100, status: 'Completed', date: new Date(now), settlementId: ranking.poolId,
        });
        tx.create(db.doc(`assessmentRewardGrantsV2/${id}`), { ...win, settlementId: ranking.poolId, testId, performedAt });
      }
    });
    const settled = { testId, winners: ranking.winners, revision, actorId, performedAt };
    tx.create(ranking.settlementRef, settled);
    tx.create(db.collection('adminAuditLogs').doc(), {
      action: 'ASSESSMENT_REWARDS_SETTLED', actorUid: actorId, settlementId: ranking.poolId, testId, createdAt: performedAt,
    });
    return { ...settled, replayed: false };
  });
}
