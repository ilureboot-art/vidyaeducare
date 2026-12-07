import { Timestamp, type DocumentData, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { ACADEMIC_MEDIA, APPROVED_REWARD_POLICY, academicAccessSnapshot, above80 } from './academic-policy-v2';
import { loadEventVariants, rewardDigest } from './assessment-competition-v2';
import { TestEngineError, validId } from './server-test-engine';
import { assertActivationEvidence } from './student-entitlement';

export function academicMonth(value: unknown) {
  if (typeof value !== 'string' || !/^20\d{2}-(0[1-9]|1[0-2])$/.test(value)) throw new TestEngineError('Use YYYY-MM.');
  const [year, month] = value.split('-').map(Number);
  if (month === 4 || month === 5) throw new TestEngineError('Academic months run June through March.');
  const following = `${year + Number(month === 12)}-${String(month % 12 + 1).padStart(2, '0')}`;
  return { month: value, board: 'SSC', academicYear: year - Number(month <= 3),
    first: new Date(`${value}-01T00:00:00+05:30`).toISOString(),
    end: new Date(`${following}-01T00:00:00+05:30`).toISOString() };
}

type Month = ReturnType<typeof academicMonth>;
type Required = { testId: string; competitionId: string; startsAt: string; policyVersion: number; approvalRevision: string };
type RosterRow = { studentId: string; parentId: string; medium: string; required: Required[]; purchaseId: string | null; reason: string | null };
type Candidate = { studentId: string; score: number; max: number; durationMs: number };

function epoch(value: unknown) {
  if (typeof value === 'string') return Date.parse(value);
  if (value instanceof Date) return value.getTime();
  if (value && typeof value === 'object' && 'toMillis' in value &&
      typeof value.toMillis === 'function') return Number(value.toMillis());
  return NaN;
}

export function rankMonthly(candidates: Candidate[]) {
  const compare = (a: Candidate, b: Candidate) => b.score * a.max - a.score * b.max || a.durationMs - b.durationMs;
  const sorted = candidates.filter(row => above80(row.score, row.max)).sort(compare);
  return { rankings: sorted, leadingCandidates: sorted.length ? sorted.filter(row => compare(row, sorted[0]) === 0) : [],
    unresolvedTie: sorted.length > 1 && compare(sorted[0], sorted[1]) === 0 };
}

export function monthlyCompletion(required: Required[], results: DocumentData[]) {
  const missingTestIds: string[] = [];
  const pendingTestIds: string[] = [];
  const invalidTestIds: string[] = [];
  let score = 0, max = 0, durationMs = 0;
  for (const test of required) {
    const rows = results.filter(row => row.testId === test.testId);
    if (!rows.length) {
      (Date.parse(test.startsAt) + 900_000 > Date.now() ? pendingTestIds : missingTestIds).push(test.testId);
      continue;
    }
    const row = rows[0];
    if (rows.length !== 1 || row.accessPolicyVersion !== test.policyVersion || row.competitionId !== test.competitionId || row.scheduledAt !== test.startsAt ||
        row.access !== 'PAID' || row.verifiedPaid !== true || row.rankingEligible !== true ||
        row.rewardPolicy?.policyVersion !== APPROVED_REWARD_POLICY.policyVersion ||
        !Number.isInteger(row.score) || row.score < 0 || row.score > APPROVED_REWARD_POLICY.questionsPerTest ||
        row.max !== APPROVED_REWARD_POLICY.questionsPerTest || !Number.isSafeInteger(row.durationMs) ||
        row.durationMs < 0 || row.durationMs > APPROVED_REWARD_POLICY.testDurationSeconds * 1000) {
      invalidTestIds.push(test.testId); continue;
    }
    score += row.score;
    max += row.max;
    durationMs += row.durationMs;
  }
  return { score, max, durationMs, requiredCount: required.length,
    completedCount: required.length - missingTestIds.length - pendingTestIds.length - invalidTestIds.length,
    missingTestIds, pendingTestIds, invalidTestIds, eligible: !pendingTestIds.length && !missingTestIds.length && !invalidTestIds.length && above80(score, max) };
}

function studentQuery(db: Firestore, standard: number) {
  return db.collection('students').where('academic.standard', '==', `${standard}th`).limit(201);
}

async function schedule(db: Firestore, tx: Transaction, window: Month, standard: number) {
  const plans = await tx.get(db.collection('academicAnnualPlansV2').where('standard', '==', standard));
  const byMedium = Object.fromEntries(ACADEMIC_MEDIA.map(medium => [medium, [] as Required[]]));
  const eventCache = new Map<string, DocumentData>();
  const errors: string[] = [];
  for (const doc of plans.docs) {
    const plan = doc.data();
    if (plan.board !== window.board || plan.startYear !== window.academicYear || plan.status !== 'PUBLISHED') continue;
    if (!ACADEMIC_MEDIA.includes(plan.medium) || !Array.isArray(plan.slots) || plan.slots.length !== 20 ||
        !Array.isArray(plan.testIds) || plan.testIds.length !== 20) {
      errors.push('A published annual schedule is incomplete.');
      continue;
    }
    const relevant = plan.slots.flatMap((slot: { startsAt: string }, i: number) =>
      slot.startsAt >= window.first && slot.startsAt < window.end ? [{ slot, id: plan.testIds[i] as string }] : []);
    if (!relevant.length) continue;
    const [policies, ...tests] = await tx.getAll(db.doc(`academicSubjectPoliciesV2/${doc.id}`),
      ...relevant.map((row: { id: string }) => db.doc(`academicAssessmentsV2/${validId(row.id)}`)));
    for (const testDoc of tests) {
      const test = testDoc.data();
      if (!test) { errors.push('A published schedule is missing its assessment.'); continue; }
      if (test.status === 'CANCELLED' || test.competitive === false) continue;
      const slot = relevant.find((row: { id: string }) => row.id === testDoc.id)?.slot;
      if (test.status !== 'PUBLISHED' || test.startsAt !== slot?.startsAt ||
          test.planId !== doc.id || test.medium !== plan.medium) {
        errors.push('A published assessment has been rescheduled or changed.');
        continue;
      }
      const access = academicAccessSnapshot(test.languageCode, policies.data()?.versions ?? [], test.startsAt);
      if (access.access !== 'PAID') continue;
      if (!test.competitionId) { errors.push('A paid assessment is missing its approved competition.'); continue; }
      if (!eventCache.has(test.competitionId)) {
        const event = (await tx.get(db.doc(`assessmentCompetitionEventsV2/${validId(test.competitionId)}`))).data();
        if (!event?.variants?.length || event.policy?.policyVersion !== APPROVED_REWARD_POLICY.policyVersion ||
            !event.comparableDifficulty || !event.comparableLearningOutcomes) {
          errors.push('A paid competition needs academic equivalence approval.');
          continue;
        }
        try {
          const validated = await loadEventVariants(db, tx, event.variants.map((row: { testId: string }) => row.testId));
          if (rewardDigest(validated) !== rewardDigest(event.variants)) throw new Error('changed');
        } catch { errors.push('An equivalence approval no longer matches published assessments.'); continue; }
        eventCache.set(test.competitionId, event);
      }
      const event = eventCache.get(test.competitionId)!;
      if (event.scope.id !== test.competitionId || !event.variants.some((row: { testId: string }) => row.testId === testDoc.id)) {
        errors.push('A paid assessment is not a member of its approved competition.');
        continue;
      }
      byMedium[plan.medium].push({ testId: testDoc.id, competitionId: test.competitionId,
        startsAt: test.startsAt, policyVersion: access.policyVersion, approvalRevision: rewardDigest(event) });
    }
  }
  Object.values(byMedium).forEach(rows => rows.sort((a, b) => a.testId.localeCompare(b.testId)));
  return { byMedium, errors: [...new Set(errors)] };
}

async function roster(db: Firestore, tx: Transaction, window: Month, standard: number, byMedium: Record<string, Required[]>) {
  const students = await tx.get(studentQuery(db, standard));
  if (students.size > 200) throw new TestEngineError('This cohort exceeds the audited 200-record review limit.', 409);
  const active = students.docs.filter(row => row.data().academic?.board === window.board && !row.data().archived);
  const rows: RosterRow[] = [];
  for (const student of active) {
    const data = student.data();
    const medium = data.academic.medium ?? '';
    const parentId = validId(data.parentId);
    const required = byMedium[medium] ?? [];
    const [entitlement, account, bonus] = await tx.getAll(db.doc(`studentEntitlements/${student.id}`),
      db.doc(`users/${parentId}`), db.doc(`assessmentMonthlyAccessV2/${student.id}`));
    const ent = entitlement.data();
    const purchaseId = ent?.purchaseTransactionId ?? null;
    let reason: string | null = null;
    if (!account.exists || ['Banned', 'Inactive'].includes(account.data()?.status)) reason = 'ACCOUNT_REVIEW';
    else if (!ent || ent.accessType !== 'PAID_SUBSCRIPTION') reason = 'NO_PAID_SUBSCRIPTION';
    else if (!ACADEMIC_MEDIA.includes(medium) || !required.length) reason = 'NO_VERIFIED_PAID_SCHEDULE';
    else if (ent.status !== 'ACTIVE' || !purchaseId || !Number.isFinite(epoch(data.createdAt)) ||
        epoch(data.createdAt) > Date.parse(window.first) ||
        epoch(ent.startsAt) > Date.parse(window.first) || epoch(ent.expiresAt) < Date.parse(window.end)) {
      reason = 'ENROLLMENT_OR_SUBSCRIPTION_REVIEW';
    } else if (epoch(bonus.data()?.startsAt) < Date.parse(window.end) &&
        epoch(bonus.data()?.expiresAt) > Date.parse(window.first)) {
      reason = 'REWARD_FREE_OVERLAP_REVIEW';
    } else {
      const order = (await tx.get(db.doc(`transactions/${validId(purchaseId)}`))).data();
      try {
        if (!assertActivationEvidence(ent, order, parentId, new Date(window.first)).verifiedPaid) reason = 'UNVERIFIED_PURCHASE';
      } catch { reason = 'UNVERIFIED_PURCHASE'; }
    }
    rows.push({ studentId: student.id, parentId, medium, required, purchaseId, reason });
  }
  return rows.sort((a, b) => a.studentId.localeCompare(b.studentId));
}

export async function freezeMonthlyRequirements(db: Firestore, month: unknown, standard: number, actor: string, now = Date.now()) {
  const window = academicMonth(month);
  if (!Number.isInteger(standard) || standard < 4 || standard > 10) throw new TestEngineError('Choose Standard 4–10.');
  return db.runTransaction(async tx => {
    if (now >= Date.parse(window.first)) throw new TestEngineError('Freeze requirements before the academic month begins.', 409);
    const ref = db.doc(`assessmentMonthlyRequirementsV2/${window.month}_${standard}`);
    if ((await tx.get(ref)).exists) throw new TestEngineError('The requirement snapshot is immutable.', 409);
    const published = await schedule(db, tx, window, standard);
    if (published.errors.length) throw new TestEngineError(published.errors.join(' '), 409);
    const rows = await roster(db, tx, window, standard, published.byMedium);
    const snapshot = { ...window, standard, rows, scheduleRevision: rewardDigest(published), policy: APPROVED_REWARD_POLICY,
      frozenBy: actor, frozenAt: new Date(now).toISOString() };
    tx.create(ref, snapshot);
    tx.create(db.collection('adminAuditLogs').doc(), { action: 'MONTHLY_REQUIREMENTS_FROZEN', actor, month: window.month, standard, createdAt: snapshot.frozenAt });
    return { standard, month: window.month, enrolled: rows.length, eligible: rows.filter(row => !row.reason).length };
  });
}

export async function approvedMonthlyRanking(db: Firestore, tx: Transaction, month: unknown, onlyStudent?: string, onlyStandard?: number) {
  const window = academicMonth(month);
  const standards = [];
  for (let standard = 4; standard <= 10; standard++) {
    if (onlyStandard !== undefined && standard !== onlyStandard) continue;
    const snapshot = (await tx.get(db.doc(`assessmentMonthlyRequirementsV2/${window.month}_${standard}`))).data();
    if (!snapshot || snapshot.policy?.policyVersion !== APPROVED_REWARD_POLICY.policyVersion ||
        snapshot.board !== window.board || snapshot.academicYear !== window.academicYear) {
      standards.push({ standard, blockers: ['No verified pre-month requirement snapshot.'], participants: [], ...rankMonthly([]) });
      continue;
    }
    const published = await schedule(db, tx, window, standard);
    const blockers = [...published.errors];
    if (rewardDigest(published) !== snapshot.scheduleRevision) blockers.push('Published paid schedule or policy changed after the freeze.');
    const current = await roster(db, tx, window, standard, published.byMedium);
    const frozen = snapshot.rows as RosterRow[];
    const changedProfiles = await tx.get(db.collection('adminAuditLogs')
      .where('createdAt', '>=', Timestamp.fromDate(new Date(snapshot.frozenAt)))
      .where('createdAt', '<', Timestamp.fromDate(new Date(window.end))));
    const changedIds = new Set(changedProfiles.docs.flatMap(doc => {
      const row = doc.data();
      return ['STUDENT_MEDIUM', 'STUDENT_ACTIVATE', 'STUDENT_DELETE'].includes(row.action) ? [row.studentId] : [];
    }));
    const frozenById = new Map(frozen.map(row => [row.studentId, row]));
    const currentById = new Map(current.map(row => [row.studentId, row]));
    const newStudents = current.filter(row => !frozenById.has(row.studentId) && row.reason !== 'NO_PAID_SUBSCRIPTION');
    if (newStudents.length) blockers.push('New or mid-month paid enrollments require review.');
    const comparable = new Set(frozen.filter(row => !row.reason).map(row => JSON.stringify(
      row.required.map(test => test.competitionId).sort(),
    )));
    if (comparable.size > 1) blockers.push('Combined-medium required workloads are not equivalent.');
    const candidates: Candidate[] = [];
    const participants = [];
    for (const row of frozen) {
      if (onlyStudent && onlyStudent !== row.studentId) continue;
      const latest = currentById.get(row.studentId);
      const changed = changedIds.has(row.studentId) || !latest || latest.medium !== row.medium || latest.parentId !== row.parentId ||
        latest.purchaseId !== row.purchaseId || latest.reason !== row.reason;
      if (changed && (row.reason !== 'NO_PAID_SUBSCRIPTION' || latest?.reason !== 'NO_PAID_SUBSCRIPTION')) {
        blockers.push('Student eligibility changed during the academic month.');
      }
      if (row.reason?.endsWith('_REVIEW') || row.reason === 'UNVERIFIED_PURCHASE' || row.reason === 'NO_VERIFIED_PAID_SCHEDULE') blockers.push('Some student eligibility evidence requires review.');
      const docs = row.required.length ? await tx.getAll(...row.required.map(test => db.doc(
        `academicResultsV2/${rewardDigest([row.studentId, test.testId])}`,
      ))) : [];
      const results = docs.flatMap(doc => {
        const data = doc.data();
        return data?.studentId === row.studentId && data?.parentId === row.parentId && data?.medium === row.medium ? [data] : [];
      });
      const completion = monthlyCompletion(row.required, results);
      const reason = changed ? 'ELIGIBILITY_CHANGED_REVIEW' : row.reason ?? (
        completion.invalidTestIds.length ? 'INTEGRITY_REVIEW' :
          completion.missingTestIds.length ? 'MISSED_REQUIRED_TESTS' : completion.pendingTestIds.length ? 'REQUIRED_TESTS_UPCOMING' : completion.eligible ? null : 'SCORE_NOT_ABOVE_80'
      );
      if (completion.invalidTestIds.length) blockers.push('Some results failed integrity checks.');
      participants.push({ studentId: row.studentId, reason, ...completion, eligible: reason === null });
      if (reason === null) candidates.push({ studentId: row.studentId, score: completion.score, max: completion.max, durationMs: completion.durationMs });
    }
    const ranked = rankMonthly(candidates);
    if (ranked.unresolvedTie) blockers.push('Highest percentage and total duration are identical.');
    standards.push({ standard, blockers: [...new Set(blockers)].sort(), participants, ...ranked });
  }
  const payload = { board: window.board, academicYear: window.academicYear, month: window.month, standards,
    rewardPolicy: APPROVED_REWARD_POLICY, automaticSettlement: false, prizePaise: APPROVED_REWARD_POLICY.monthlyRewardPaise };
  return { ...payload, revision: rewardDigest(payload) };
}
