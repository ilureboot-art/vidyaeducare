import { createHash } from 'node:crypto';
import { FieldPath, type DocumentData, type QuerySnapshot, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { APPROVED_REWARD_POLICY, POLICY, perTestCash } from './academic-policy-v2';
import { competitionEntryId, competitionId, loadEventVariants, rewardDigest } from './assessment-competition-v2';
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
  const poolId = competitionId(plan.board, plan.startYear, plan.standard, plan.parentSubjectId, slot);
  const settlementRef = db.doc(`assessmentRewardSettlementsV2/${poolId}`);
  const existing = (await tx.get(settlementRef)).data();
  if (existing) return { settlementRef, poolId, existing, blockers: [], winners: [], revision: null, scanned: existing.scanned ?? 0, rankingDigest: existing.rankingDigest ?? null };
  const event = (await tx.get(db.doc(`assessmentCompetitionEventsV2/${poolId}`))).data();
  const blocked = (message: string) => ({ settlementRef, poolId, existing: null, blockers: [message], winners: [], revision: null, scanned: 0, rankingDigest: null });
  if (!event || event.policy?.policyVersion !== APPROVED_REWARD_POLICY.policyVersion ||
      !event.comparableLearningOutcomes || !event.comparableDifficulty ||
      !event.variants?.some((row: { testId: string }) => row.testId === testId)) {
    return blocked('Academic equivalence has not been approved for this event.');
  }
  let variants;
  try { variants = await loadEventVariants(db, tx, event.variants.map((row: { testId: string }) => row.testId)); }
  catch (error) { if (error instanceof TestEngineError) return blocked(error.message); throw error; }
  if (rewardDigest(variants) !== rewardDigest(event.variants)) return blocked('Approved event mapping changed.');
  const blockers: string[] = [];
  if (Date.parse(event.scope.startsAt) + APPROVED_REWARD_POLICY.testDurationSeconds * 1000 > now) blockers.push('Assessment window remains open.');
  const source = db.collection('assessmentCompetitionEntriesV2').where('eventId', '==', poolId).orderBy(FieldPath.documentId()).limit(200);
  const approvalRevision = rewardDigest(event);
  const expected = (await tx.get(db.collection('assessmentCompetitionEntriesV2').where('eventId', '==', poolId).count())).data().count;
  type Row = { studentId: string; parentId: string; score: number; medium: string };
  let eligible: Row[] = [];
  let cursor: string | null = null, scanned = 0;
  let rankingDigest = digest([]);
  const compare = (a: Row, b: Row) => b.score - a.score || a.studentId.localeCompare(b.studentId);
  while (true) {
    const query: QuerySnapshot = await tx.get(cursor ? source.startAfter(cursor) : source);
    scanned += query.size;
    const attempts = query.size ? await tx.getAll(...query.docs.map(doc => {
      const entry = doc.data();
      return db.doc(`academicAttemptsV2/${digest([entry.studentId, entry.testId])}`);
    })) : [];
    const page = query.docs.flatMap((doc, index) => {
      const entry = doc.data();
      const attempt = attempts[index].data();
      const result = attempt?.result;
      if (doc.id !== competitionEntryId(poolId, entry.studentId) || !attempt || !result ||
          entry.approvalRevision !== approvalRevision || attempt.competitionId !== poolId ||
          attempt.studentId !== entry.studentId || attempt.testId !== entry.testId || attempt.medium !== entry.medium ||
          attempt.parentId !== entry.parentId || result.competitionId !== poolId ||
          result.testId !== entry.testId || result.studentId !== entry.studentId || result.parentId !== entry.parentId ||
          !variants.some(variant => variant.medium === entry.medium && variant.testId === entry.testId)) {
        if (!blockers.includes('Some competition entries require finalization or integrity review.')) blockers.push('Some competition entries require finalization or integrity review.');
        return [];
      }
      if (result.rankingEligible !== true || result.max !== POLICY.questions || !Number.isInteger(result.score) ||
          !perTestCash({ studentId: entry.studentId, testId: entry.testId, standard: test.standard,
            access: attempt.policy?.access, verifiedPaid: attempt.policy?.verifiedPaid === true,
            live: true, valid: true, score: result.score, max: result.max })) return [];
      return [{ studentId: entry.studentId as string, parentId: entry.parentId as string, score: result.score as number, medium: entry.medium as string }];
    });
    rankingDigest = digest([rankingDigest, page]);
    eligible = [...eligible, ...page].sort(compare).slice(0, POLICY.prizesPaise.length + 1);
    if (query.size < 200) break;
    cursor = query.docs[query.docs.length - 1].id;
  }
  if (expected !== scanned) blockers.push('Competition entry count did not match the ranking scan.');

  const limit = POLICY.prizesPaise.length;
  if (eligible.slice(0, limit).some((row, index) => row.score === eligible[index + 1]?.score)) {
    blockers.push('A tie affects the rewarded ranks. Review is required.');
  }
  const winners = eligible.slice(0, limit).map((row, index) => ({
    ...row, rank: index + 1, amountPaise: POLICY.prizesPaise[index],
    doubtSolverMonths: 1, notesGeneratorMonths: index < 3 ? 1 : 0,
  }));
  return { settlementRef, poolId, existing: null, blockers, winners, scanned, rankingDigest, revision: digest([poolId, approvalRevision, scanned, rankingDigest, winners]) };
}

export async function previewTestSettlement(db: Firestore, testId: string, now = Date.now()) {
  return db.runTransaction(async tx => {
    const { poolId, existing, blockers, winners, revision, scanned, rankingDigest } = await readRanking(db, tx, testId, now);
    return { poolId, existing, blockers, winners, revision, scanned, rankingDigest };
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
    const settled = { testId, competitionId: ranking.poolId, rewardPolicy: APPROVED_REWARD_POLICY, scanned: ranking.scanned, rankingDigest: ranking.rankingDigest, winners: ranking.winners, revision, actorId, performedAt };
    tx.create(ranking.settlementRef, settled);
    tx.create(db.collection('adminAuditLogs').doc(), {
      action: 'ASSESSMENT_REWARDS_SETTLED', actorUid: actorId, settlementId: ranking.poolId, testId, createdAt: performedAt,
    });
    return { ...settled, replayed: false };
  });
}
