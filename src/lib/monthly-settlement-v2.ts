import type { Firestore } from 'firebase-admin/firestore';
import { above80, POLICY } from './academic-policy-v2';
import { TestEngineError } from './server-test-engine';

export async function settleMonthlyReview(db: Firestore, month: string, standard: number, revision: string, actor: string) {
  const id = `${month}_${standard}`;
  const ref = db.doc(`assessmentMonthlySettlementsV2/${id}`);
  return db.runTransaction(async tx => {
    const [prior, review] = await tx.getAll(ref, db.doc(`assessmentMonthlyReviewsV2/${month}_${revision}`));
    if (prior.exists) {
      if (prior.data()?.revision !== revision) throw new TestEngineError('This standard and month already have a settlement.', 409);
      return { ...prior.data(), replayed: true };
    }
    const snapshot = review.data();
    const group = snapshot?.standards?.find((row: { standard: number }) => row.standard === standard);
    const winners = group?.leadingCandidates;
    if (snapshot?.state !== 'REVIEW_ONLY' || snapshot.month !== month || snapshot.revision !== revision ||
       !Array.isArray(winners) || winners.length !== 1 || !above80(winners[0].score, winners[0].max)) {
      throw new TestEngineError('A reviewed ranking with one eligible winner is required.', 409);
    }
    const winner = winners[0];
    const student = (await tx.get(db.doc(`students/${winner.studentId}`))).data();
    if (!student?.parentId || student.archived) throw new TestEngineError('Winner requires eligibility review.', 409);
    const wallet = db.doc(`wallets/${student.parentId}`);
    const voucher = db.doc(`assessmentMonthlyAccessV2/${winner.studentId}`);
    const [funds, existingGrant] = await tx.getAll(wallet, voucher);
    const balance = funds.data()?.balance;
    const paise = Math.round(balance * 100);
    if (typeof balance !== 'number' || balance < 0 || !Number.isSafeInteger(paise + POLICY.monthlyRewardPaise) ||
        Math.abs(balance * 100 - paise) > 0.00001) throw new TestEngineError('Wallet requires reconciliation.', 409);
    const time = Date.now();
    const previousUntil = Date.parse(existingGrant.data()?.expiresAt ?? '');
    const currentFrom = Date.parse(existingGrant.data()?.startsAt ?? '');
    const from = Number.isFinite(previousUntil) && previousUntil > time && Number.isFinite(currentFrom) ? currentFrom : time;
    const base = Number.isFinite(previousUntil) ? Math.max(previousUntil, time) : time;
    const access = {
      parentId: student.parentId, startsAt: new Date(from).toISOString(),
      expiresAt: new Date(base + 30 * 86_400_000).toISOString(), verifiedPaid: false, settlementId: id,
    };
    const settlement = { id, revision, month, standard, studentId: winner.studentId,
      parentId: student.parentId, actor, amountPaise: POLICY.monthlyRewardPaise,
      aggregate: { score: winner.score, max: winner.max }, complimentaryAccess: access,
      createdAt: new Date(time).toISOString() };
    tx.update(wallet, { balance: (paise + POLICY.monthlyRewardPaise) / 100 });
    tx.create(db.doc(`transactions/monthly_v2_${id}`), {
      user: student.parentId, type: 'AssessmentRewardV2', amount: POLICY.monthlyRewardPaise / 100,
      status: 'Completed', date: new Date(time), description: 'MockArena Monthly Topper', settlementId: id,
    });
    tx.set(voucher, access);
    tx.create(ref, settlement);
    tx.create(db.collection('adminAuditLogs').doc(), { ...settlement, action: 'MONTHLY_TOPPER_EMULATOR_SETTLED' });
    return { ...settlement, replayed: false };
  });
}
