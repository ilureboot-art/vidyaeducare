import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { rankQuizResults, type QuizResult } from './quizclash-ranking-v12';
import { getMockTestRewardEligibility } from './mock-test-rewards';
import { scoreMock, type MockQuestion } from './mock-runtime-security';

const rules = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8');
function ruleBlock(path: string): string {
  const pos = rules.indexOf('match /' + path + '/{id} {');
  if (pos < 0) throw Error('Rules collection missing: ' + path);
  const next = rules.indexOf('\n    match /', pos + 1);
  return rules.slice(pos, next < 0 ? undefined : next);
}
const event = { id: 'approved-competition', standard: 4, approvedMedia: ['MARATHI'] as const, equivalenceApproved: true, version: 'V12.2' as const };
function row(studentId: string, score: number, durationMs: number): QuizResult {
  return { studentId, eventId: event.id, standard: 4, medium: 'MARATHI', score, durationMs, finalized: true, valid: true };
}

describe('Server-authoritative MockArena ranking and reward safeguards', () => {
  it('denies every browser leaderboard write, even for paid or admin users', () => {
    const block = ruleBlock('leaderboard');
    expect(block).toMatch(/allow\s+write:\s*if\s+false\s*;/);
    expect(block).not.toMatch(/allow\s+(create|update|delete)\s*:/);
  });

  it('denies client-authored scores, reward flags, and private session mutations', () => {
    expect(ruleBlock('testResults')).toMatch(/allow\s+write:\s*if\s+false\s*;/);
    expect(ruleBlock('mockAttemptsV122')).toMatch(/allow\s+read,\s*write:\s*if\s+false\s*;/);
    const scored = scoreMock([{
      id: 'q1', text: { en: 'Test', mr: 'प्रश्न' },
      options: { en: ['Wrong', 'Correct'], mr: ['चूक', 'बरोबर'] },
      correctAnswer: { en: 'Correct', mr: 'बरोबर' },
    } satisfies MockQuestion], { q1: 1 }, 'en');
    expect(scored).toMatchObject({
      rawScore: 1, rankingEligible: false,
      perTestCashPrizeEligible: false, monthlyCashPrizeEligible: false,
    });
  });

  it('ranks only server-valid finalized results by score and duration, without cash settlement', () => {
    const ranked = rankQuizResults([
      row('slow', 21, 800000), row('fast', 21, 600000),
      row('best', 25, 900000),
      { ...row('invalid', 25, 300000), valid: false },
      { ...row('unfinished', 25, 100000), finalized: false },
    ], event);
    expect(ranked.map(r => r.studentId)).toEqual(['best', 'fast', 'slow']);
    expect(ranked.map(r => r.rank)).toEqual([1, 2, 3]);
    expect(ranked.every(r => r.cashSettlementEnabled === false)).toBe(true);
    expect(() => rankQuizResults([row('duplicate', 21, 500000), row('duplicate', 22, 400000)], event)).toThrow();
  });

  it('holds monetary eligibility for paid live tests and excludes free access', () => {
    const test = { dateTime: '2026-12-20T05:30:00.000Z', duration: 20 };
    const now = new Date('2026-12-20T05:35:00.000Z');
    const paid = getMockTestRewardEligibility({ accessType: 'PAID_SUBSCRIPTION', test, now });
    const free = getMockTestRewardEligibility({ accessType: 'JUNE_FREE_PROMOTION', test, now });
    expect(paid.testWindowStatus).toBe('LIVE');
    expect(paid.reasonCode).toBe('MONETARY_RELEASE_HOLD');
    for (const candidate of [paid, free]) {
      expect(candidate.rankingEligible).toBe(false);
      expect(candidate.perTestCashPrizeEligible).toBe(false);
      expect(candidate.monthlyCashPrizeEligible).toBe(false);
    }
  });
});
