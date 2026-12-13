import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const rules = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8');
const results = rules.split('match /testResults/{id} {')[1].split('match /leaderboard/{id} {')[0];
const leaderboard = rules.split('match /leaderboard/{id} {')[1].split('match /quizClashTournaments/{id} {')[0];

describe('MockArena IPR-01 monetary hold safeguards', () => {
  it('blocks new client leaderboard entries while preserving historical reads', () => {
    expect(leaderboard).toContain('allow create: if false;');
    expect(leaderboard).toContain('allow read, list: if true;');
  });

  it('requires owned student results with all monetary eligibility markers false', () => {
    expect(results).toContain('ownsStudent(request.resource.data.studentId)');
    expect(results).toContain('isScheduledTestLive(request.resource.data.testId)');
    for (const field of ['rankingEligible', 'perTestCashPrizeEligible', 'monthlyCashPrizeEligible']) {
      expect(results).toContain('request.resource.data.' + field + ' == false');
      expect(results).not.toContain('request.resource.data.' + field + ' == true');
    }
  });
});
