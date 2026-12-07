import { createHash } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { normalizeUtr } from './payment-validation';

export async function previewPhase3Migration(db: Firestore) {
  const names = ['students', 'scheduledTests', 'testSets', 'testResults', 'studentEntitlements',
    'wallets', 'assessmentRewardSettlementsV2'] as const;
  return db.runTransaction(async tx => {
    const [attempts, deposits, ...counts] = await Promise.all([
      tx.get(db.collection('academicAttemptsV2').limit(501)),
      tx.get(db.collection('transactions').where('type', '==', 'deposit').limit(501)),
      ...names.map(name => tx.get(db.collection(name).count())),
    ]);
    const proposed = [];
    let invalidDeadlines = 0;
    for (const attempt of attempts.docs.slice(0, 500)) {
      const data = attempt.data();
      if (data.result) continue;
      if (!Number.isSafeInteger(data.deadline) || data.deadline < 0) { invalidDeadlines++; continue; }
      if (!(await tx.get(db.doc(`assessmentExpiryQueueV2/${attempt.id}`))).exists) {
        proposed.push({ attemptId: attempt.id, deadline: data.deadline, rollback: 'Remove only if unchanged and created by the migration' });
      }
    }
    const groups = new Map<string, number>();
    let invalidUtrs = 0;
    for (const deposit of deposits.docs.slice(0, 500)) {
      try {
        const utr = normalizeUtr(deposit.data().referenceId);
        groups.set(utr, (groups.get(utr) ?? 0) + 1);
      } catch { invalidUtrs++; }
    }
    return {
      readOnly: true, sampleLimit: 500,
      inventory: Object.fromEntries(counts.map((count, index) => [names[index], count.data().count])),
      expiryQueue: { proposed, invalidDeadlines, truncated: attempts.size > 500 },
      utr: {
        duplicateGroups: [...groups.values()].filter(count => count > 1).length,
        invalidUtrs, truncated: deposits.size > 500,
        duplicateFingerprints: [...groups].filter(([, count]) => count > 1)
          .map(([utr, count]) => ({ fingerprint: createHash('sha256').update(utr).digest('hex'), count })),
      },
    };
  }, { readOnly: true });
}
