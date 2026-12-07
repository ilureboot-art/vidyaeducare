import { FieldPath, Timestamp, type QueryDocumentSnapshot, type QuerySnapshot, type DocumentData, type Firestore, type Transaction } from 'firebase-admin/firestore';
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
  return db.collection('students').where('academic.standard', '==', `${standard}th`).orderBy(FieldPath.documentId());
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

async function rosterPage(db: Firestore, tx: Transaction, window: Month, students: QueryDocumentSnapshot[], byMedium: Record<string, Required[]>) {
  const active = students.filter(row => row.data().academic?.board === window.board && !row.data().archived);
  const rows: RosterRow[] = [];
  if (!active.length) return rows;
  const records = await tx.getAll(...active.flatMap(student => [
    db.doc(`studentEntitlements/${student.id}`), db.doc(`users/${validId(student.data().parentId)}`),
    db.doc(`assessmentMonthlyAccessV2/${student.id}`),
  ]));
  const purchaseIds = [...new Set(active.flatMap((_, i) => {
    const id = records[i * 3].data()?.purchaseTransactionId;
    return typeof id === 'string' && /^[A-Za-z0-9_-]{1,150}$/.test(id) ? [id] : [];
  }))];
  const purchases = new Map(purchaseIds.length ? (await tx.getAll(...purchaseIds.map(id => db.doc(`transactions/${id}`)))).map(doc => [doc.id, doc.data()]) : []);
  for (const [i, student] of active.entries()) {
    const data = student.data();
    const medium = data.academic.medium ?? '';
    const parentId = validId(data.parentId);
    const required = byMedium[medium] ?? [];
    const [entitlement, account, bonus] = records.slice(i * 3, i * 3 + 3);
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
      const order = purchases.get(purchaseId);
      try {
        if (!assertActivationEvidence(ent, order, parentId, new Date(window.first)).verifiedPaid) reason = 'UNVERIFIED_PURCHASE';
      } catch { reason = 'UNVERIFIED_PURCHASE'; }
    }
    rows.push({ studentId: student.id, parentId, medium, required, purchaseId, reason });
  }
  return rows;
}

async function roster(db: Firestore, tx: Transaction, window: Month, standard: number, byMedium: Record<string, Required[]>) {
  const rows: RosterRow[] = [];
  let cursor: string | null = null;
  while (true) {
    const query = studentQuery(db, standard).limit(200);
    const page: QuerySnapshot = await tx.get(cursor ? query.startAfter(cursor) : query);
    rows.push(...await rosterPage(db, tx, window, page.docs, byMedium));
    if (page.size < 200) return rows;
    cursor = page.docs[page.docs.length - 1].id;
  }
}

const jobRef = (db: Firestore, month: string, standard: number) =>
  db.doc(`assessmentRosterJobsV2/${month}_${standard}`);

function verifyStandard(standard: number) {
  if (!Number.isInteger(standard) || standard < 4 || standard > 10) throw new TestEngineError('Choose Standard 4–10.');
}

export async function startRosterFreeze(db: Firestore, month: unknown, standard: number, actor: string, now = Date.now(), batchSize = 200) {
  const window = academicMonth(month);
  verifyStandard(standard);
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 200) throw new TestEngineError('Choose a batch size from 1 to 200.');
  if (now >= Date.parse(window.first)) throw new TestEngineError('Freeze requirements before the academic month begins.', 409);
  const ref = jobRef(db, window.month, standard);
  return db.runTransaction(async tx => {
    const snapshot = await tx.get(ref);
    if (snapshot.exists) return snapshot.data()!;
    const final = await tx.get(db.doc(`assessmentMonthlyRequirementsV2/${window.month}_${standard}`));
    if (final.exists) throw new TestEngineError('The requirement snapshot is immutable.', 409);
    const published = await schedule(db, tx, window, standard);
    if (published.errors.length) throw new TestEngineError(published.errors.join(' '), 409);
    const expected = await tx.get(studentQuery(db, standard).count());
    const job = { ...window, standard, batchSize, expected: expected.data().count, scanned: 0, enrolled: 0,
      eligible: 0, pageCount: 0, cursor: null, status: 'RUNNING', revision: rewardDigest([]),
      cutoff: expected.readTime, frozenAt: new Date(now).toISOString(), frozenBy: actor,
      scheduleRevision: rewardDigest(published), byMedium: published.byMedium };
    tx.create(ref, job);
    return job;
  });
}

export async function rosterProgress(db: Firestore, month: unknown, standard: number) {
  verifyStandard(standard);
  const window = academicMonth(month);
  return (await jobRef(db, window.month, standard).get()).data() ?? null;
}

export async function stepRosterFreeze(db: Firestore, month: unknown, standard: number, now = Date.now()) {
  verifyStandard(standard);
  const window = academicMonth(month);
  const ref = jobRef(db, window.month, standard);
  const loaded = (await ref.get()).data();
  if (!loaded) throw new TestEngineError('Start the roster freeze first.', 409);
  if (loaded.status === 'COMPLETE') return loaded;
  if (now >= Date.parse(window.first)) throw new TestEngineError('The month began before the freeze could finish.', 409);
  let page;
  try {
    page = await db.runTransaction(async tx => {
      const query = studentQuery(db, standard).limit(loaded.batchSize);
      const docs = await tx.get(loaded.cursor ? query.startAfter(loaded.cursor) : query);
      const rows = await rosterPage(db, tx, window, docs.docs, loaded.byMedium);
      return { count: docs.size, cursor: docs.docs[docs.docs.length - 1]?.id ?? loaded.cursor,
        rows: rows.map(({ required: _required, ...row }) => row) };
    }, { readOnly: true, readTime: loaded.cutoff });
  } catch (error) {
    const failureCode = (error as { code?: number })?.code;
    if (failureCode === 3 || failureCode === 9 || failureCode === 11) {
      throw new TestEngineError('The historical cutoff is unavailable. Restart the freeze before the month opens.', 409);
    }
    throw error;
  }
  return db.runTransaction(async tx => {
    const current = (await tx.get(ref)).data();
    if (!current || !current.cutoff.isEqual(loaded.cutoff)) throw new TestEngineError('Roster job was restarted. Retry from the new checkpoint.', 409);
    if (current.pageCount !== loaded.pageCount || current.status === 'COMPLETE') return current;
    const scanned = loaded.scanned + page.count;
    if (scanned > loaded.expected || (page.count < loaded.batchSize && scanned !== loaded.expected)) {
      throw new TestEngineError('Roster counts differ at the pinned cutoff.', 409);
    }
    const complete = scanned === loaded.expected;
    const pageCount = loaded.pageCount + Number(page.count > 0);
    const revision = page.count ? rewardDigest([loaded.revision, page.rows]) : loaded.revision;
    const update = { scanned, pageCount, revision, cursor: page.cursor,
      enrolled: loaded.enrolled + page.rows.length, eligible: loaded.eligible + page.rows.filter(row => !row.reason).length,
      status: complete ? 'COMPLETE' : 'RUNNING' };
    const pages = ref.collection(`pages_${loaded.cutoff.seconds}_${loaded.cutoff.nanoseconds}`);
    if (page.count) tx.create(pages.doc(String(pageCount).padStart(10, '0')), { rows: page.rows, scanned: page.count, revision });
    if (complete) {
      tx.create(db.doc(`assessmentMonthlyRequirementsV2/${window.month}_${standard}`), {
        ...window, standard, pageCount, expected: loaded.expected, rosterRevision: revision, pageCollection: pages.path, enrolled: update.enrolled,
        scheduleRevision: loaded.scheduleRevision, policy: APPROVED_REWARD_POLICY, byMedium: loaded.byMedium,
        frozenBy: loaded.frozenBy, frozenAt: loaded.frozenAt,
      });
      tx.create(db.collection('adminAuditLogs').doc(), { action: 'MONTHLY_REQUIREMENTS_FROZEN',
        actor: loaded.frozenBy, month: window.month, standard, createdAt: loaded.frozenAt, scanned, revision });
    }
    tx.update(ref, update);
    return { ...loaded, ...update };
  });
}

export async function restartRosterFreeze(db: Firestore, month: unknown, standard: number, actor: string, batchSize: number) {
  const window = academicMonth(month);
  verifyStandard(standard);
  if (Date.now() >= Date.parse(window.first)) throw new TestEngineError('The academic month has already started.', 409);
  await db.runTransaction(async tx => {
    const ref = jobRef(db, window.month, standard);
    const [job, final] = await tx.getAll(ref, db.doc(`assessmentMonthlyRequirementsV2/${window.month}_${standard}`));
    if (final.exists || job.data()?.status === 'COMPLETE') throw new TestEngineError('Finalized rosters are immutable.', 409);
    if (job.exists) tx.delete(ref);
  });
  return startRosterFreeze(db, month, standard, actor, Date.now(), batchSize);
}

export async function freezeMonthlyRequirements(db: Firestore, month: unknown, standard: number, actor: string, now = Date.now()) {
  let job = await startRosterFreeze(db, month, standard, actor, now);
  while (job.status !== 'COMPLETE') job = await stepRosterFreeze(db, month, standard, now);
  return job;
}

async function frozenRows(db: Firestore, tx: Transaction, snapshot: DocumentData): Promise<RosterRow[]> {
  if (Array.isArray(snapshot.rows)) return snapshot.rows;
  if (typeof snapshot.pageCollection !== 'string' || !Number.isSafeInteger(snapshot.pageCount)) {
    throw new TestEngineError('Roster freeze is incomplete.', 409);
  }
  const rows: RosterRow[] = [];
  let lastRevision = rewardDigest([]);
  let scanned = 0;
  for (let first = 1; first <= snapshot.pageCount; first += 100) {
    const refs = Array.from({ length: Math.min(100, snapshot.pageCount - first + 1) }, (_, i) =>
      db.collection(snapshot.pageCollection).doc(String(first + i).padStart(10, '0')));
    for (const doc of await tx.getAll(...refs)) {
      const page = doc.data();
      if (!Array.isArray(page?.rows) || !Number.isSafeInteger(page.scanned) || page.scanned < page.rows.length || page.revision !== rewardDigest([lastRevision, page.rows])) {
        throw new TestEngineError('Roster page verification failed.', 409);
      }
      lastRevision = page.revision;
      scanned += page.scanned;
      rows.push(...page.rows.map((row: Omit<RosterRow, 'required'>) => ({ ...row, required: snapshot.byMedium[row.medium] ?? [] })));
    }
  }
  if (scanned !== snapshot.expected || lastRevision !== snapshot.rosterRevision || rows.length !== snapshot.enrolled ||
      new Set(rows.map(row => row.studentId)).size !== rows.length) {
    throw new TestEngineError('Final roster verification failed.', 409);
  }
  return rows;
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
    const frozen = await frozenRows(db, tx, snapshot);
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
    const relevantRows = onlyStudent ? frozen.filter(row => row.studentId === onlyStudent) : frozen;
    for (let first = 0; first < relevantRows.length; first += 100) {
      const batch = relevantRows.slice(first, first + 100);
      const resultRefs = batch.flatMap(row => row.required.map(test => db.doc(
        `academicResultsV2/${rewardDigest([row.studentId, test.testId])}`,
      )));
      const records = new Map<string, DocumentData>();
      for (let offset = 0; offset < resultRefs.length; offset += 300) {
        for (const doc of await tx.getAll(...resultRefs.slice(offset, offset + 300))) {
          if (doc.exists) records.set(doc.id, doc.data()!);
        }
      }
      for (const row of batch) {
        const latest = currentById.get(row.studentId);
        const changed = changedIds.has(row.studentId) || !latest || latest.medium !== row.medium || latest.parentId !== row.parentId ||
          latest.purchaseId !== row.purchaseId || latest.reason !== row.reason;
        if (changed && (row.reason !== 'NO_PAID_SUBSCRIPTION' || latest?.reason !== 'NO_PAID_SUBSCRIPTION') &&
            !blockers.includes('Student eligibility changed during the academic month.')) {
          blockers.push('Student eligibility changed during the academic month.');
        }
        if ((row.reason?.endsWith('_REVIEW') || row.reason === 'UNVERIFIED_PURCHASE' || row.reason === 'NO_VERIFIED_PAID_SCHEDULE') &&
            !blockers.includes('Some student eligibility evidence requires review.')) blockers.push('Some student eligibility evidence requires review.');
        const results = row.required.flatMap(test => {
          const data = records.get(rewardDigest([row.studentId, test.testId]));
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
    }
    const ranked = rankMonthly(candidates);
    if (ranked.unresolvedTie) blockers.push('Highest percentage and total duration are identical.');
    standards.push({ standard, blockers: [...new Set(blockers)].sort(), participants, ...ranked });
  }
  const payload = { board: window.board, academicYear: window.academicYear, month: window.month, standards,
    rewardPolicy: APPROVED_REWARD_POLICY, automaticSettlement: false, prizePaise: APPROVED_REWARD_POLICY.monthlyRewardPaise };
  return { ...payload, revision: rewardDigest(payload) };
}
