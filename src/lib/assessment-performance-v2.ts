import type { DocumentData } from 'firebase-admin/firestore';

function publicRewardPolicy(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const source = value as Record<string, unknown>;
  const keys = ['policyVersion', 'approvedOn', 'mediumRewardPool', 'monthlyParticipationMode',
    'requiredParticipationPercent', 'negativeMarking', 'correctAnswerMarks', 'incorrectAnswerMarks',
    'unansweredAnswerMarks', 'questionsPerTest', 'testDurationSeconds', 'cashThresholdPercent',
    'cashThresholdOperator', 'monthlyRankingScope', 'monthlyTieBreaker', 'timeZone'] as const;
  return Object.fromEntries(keys.flatMap(key => {
    const field = source[key];
    return typeof field === 'string' || typeof field === 'boolean' ||
      (typeof field === 'number' && Number.isFinite(field)) ? [[key, field]] : [];
  }));
}

export function publicAssessmentResult(result: DocumentData) {
  return {
    testId: result.testId, standard: result.standard, correct: result.correct,
    incorrect: result.incorrect, unanswered: result.unanswered, score: result.score, max: result.max,
    percentage: result.percentage, accuracy: result.accuracy, seconds: result.seconds,
    completedAt: result.completedAt, rewardPolicy: publicRewardPolicy(result.rewardPolicy), competitionId: result.competitionId, rankingEligible: result.rankingEligible, cashEligible: result.cashEligible,
  };
}

type Totals = { correct: number; incorrect: number; unanswered: number };

export function assessmentPerformance(records: DocumentData[], now = Date.now()) {
  const buckets = new Map<string, Map<string, Totals>>();
  function add(scope: string, id: string, totals: Totals) {
    const group = buckets.get(scope) ?? new Map<string, Totals>();
    const value = group.get(id) ?? { correct: 0, incorrect: 0, unanswered: 0 };
    group.set(id, {
      correct: value.correct + totals.correct,
      incorrect: value.incorrect + totals.incorrect,
      unanswered: value.unanswered + totals.unanswered,
    });
    buckets.set(scope, group);
  }
  const format = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit' });
  for (const record of records) {
    const start = Date.parse(record.scheduledAt);
    if (!Number.isFinite(start) || start + 900_000 > now) continue;
    const month = format.format(start);
    add('month', month, record as Totals);
    add('year', month.slice(0, 4), record as Totals);
    if (record.standard) add("standard", String(record.standard), record as Totals);
    if (record.medium) add("medium", record.medium, record as Totals);
    if (record.parentSubjectId) add('subject', record.parentSubjectId, record as Totals);
    if (record.access) add('access', record.access, record as Totals);
    for (const response of record.responses ?? []) {
      const totals = { correct: Number(response.outcome === 'correct'), incorrect: Number(response.outcome === 'incorrect'), unanswered: Number(response.outcome === 'unanswered') };
      if (response.chapterId) add('chapter', response.chapterId, totals);
      if (response.topicId) add('topic', response.topicId, totals);
      if (response.conceptId) add('concept', response.conceptId, totals);
    }
  }
  return Object.fromEntries([...buckets].map(([scope, group]) => [scope, [...group].map(([id, totals]) => {
    const attempted = totals.correct + totals.incorrect;
    return { id, ...totals, accuracy: attempted ? totals.correct / attempted * 100 : null };
  }).sort((a, b) => a.id.localeCompare(b.id))]));
}
