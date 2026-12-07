import { describe, expect, it } from 'vitest';
import { APPROVED_REWARD_POLICY, above80 } from './academic-policy-v2';
import { competitionEntryId, competitionId } from './assessment-competition-v2';
import { academicMonth, monthlyCompletion, rankMonthly } from './monthly-participation-v2';
import { scoreAssessment } from './assessment-v2';
import type { DraftQuestion } from './question-import-v2';

describe('Approved policy 2.0', () => {
  const plan = [
    { testId: 'A', competitionId: 'eventA', startsAt: '2024-06-02T04:00:00.000Z', policyVersion: 0, approvalRevision: 'x' },
    { testId: 'B', competitionId: 'eventB', startsAt: '2024-06-09T04:00:00.000Z', policyVersion: 0, approvalRevision: 'y' },
  ];
  const result = (i: number, score: number, durationMs = 500_000) => ({
    ...plan[i], accessPolicyVersion: 0, score, max: 25, durationMs, access: 'PAID', verifiedPaid: true,
    scheduledAt: plan[i].startsAt, rankingEligible: true, rewardPolicy: APPROVED_REWARD_POLICY,
  });
  it('preserves a 25-mark test with no negative marking and strict cash eligibility', () => {
    expect(scoreAssessment(Array.from({ length: 25 }, () => ({ correctIndex: 1 }) as DraftQuestion),
      [...Array(21).fill(1), 0, 0, -1, -1])).toMatchObject({ score: 21, max: 25, incorrect: 2, unanswered: 2 });
    expect([20, 21, 25].map(score => above80(score, 25))).toEqual([false, true, true]);
    expect(APPROVED_REWARD_POLICY.perTestRewardPoolPaise).toBe(75000);
  });
  it('keys entry and pool by student and event, independent of medium', () => {
    const id = competitionId('SSC', 2027, 4, 'maths', 1);
    expect(competitionEntryId(id, 'student')).toBe(competitionEntryId(competitionId('SSC', 2027, 4, 'maths', 1), 'student'));
    expect(competitionId('SSC', 2027, 4, 'maths', 2)).not.toBe(id);
  });
  it('keeps missed tests visible and counts valid lower scores in the denominator', () => {
    expect(monthlyCompletion(plan, [result(0, 25)])).toMatchObject({ eligible: false, missingTestIds: ['B'] });
    expect(monthlyCompletion(plan, [result(0, 25), result(1, 17)])).toMatchObject({
      eligible: true, score: 42, max: 50, durationMs: 1_000_000,
    });
    expect(monthlyCompletion(plan, [result(0, 25), { ...result(1, 25), access: 'FREE' }])).toMatchObject({
      eligible: false, invalidTestIds: ['B'],
    });
    expect(monthlyCompletion(plan, [result(0, 25), result(1, 15)]).eligible).toBe(false);
  });
  it('orders exact percentages before time and blocks identical leaders', () => {
    const a = { studentId: 'a', score: 22, max: 25, durationMs: 600000 };
    const b = { studentId: 'b', score: 44, max: 50, durationMs: 590000 };
    const c = { studentId: 'c', score: 43, max: 50, durationMs: 1 };
    expect(rankMonthly([a, b, c]).rankings.map(row => row.studentId)).toEqual(['b', 'a', 'c']);
    expect(rankMonthly([a, { ...b, durationMs: a.durationMs }]).unresolvedTie).toBe(true);
    expect(academicMonth('2027-01').academicYear).toBe(2026);
  });
});
