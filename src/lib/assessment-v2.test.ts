import { describe, expect, it } from 'vitest';
import { assessmentDeadline, assessmentPolicy, perTestCash, scoreAssessment, validateAnnualQuestionIds } from './assessment-v2';
import type { DraftQuestion } from './question-import-v2';

describe('V2 assessment policy', () => {
  const start = '2027-06-01T03:30:00.000Z';
  it('requires paid access for June non-language assessments and excludes subscribed language attempts from cash', () => {
    expect(assessmentPolicy(null, [], start, false).allowed).toBe(false);
    const free = assessmentPolicy('mr', [], start, true);
    expect(free.allowed).toBe(true);
    const evidence = { studentId: 'student', standard: 4, testId: 'slot', verifiedPaid: true, live: true, valid: true, score: 25, max: 25 };
    expect(perTestCash({ ...evidence, access: free.access })).toBe(false);
    expect(perTestCash({ ...evidence, access: 'PAID', score: 20 })).toBe(false);
    expect(perTestCash({ ...evidence, access: 'PAID', score: 21 })).toBe(true);
  });
  it('closes the session after 900 seconds and rejects early starts', () => {
    const ms = Date.parse(start);
    expect(assessmentDeadline(start, ms)).toBe(ms + 900_000);
    expect(() => assessmentDeadline(start, ms + 900_000)).toThrow();
    expect(() => assessmentDeadline(start, ms - 1)).toThrow();
  });
  it('scores 25 answer indices on the server', () => {
    const questions = Array.from({ length: 25 }, () => ({ correctIndex: 1 }) as DraftQuestion);
    const answers = [...Array(21).fill(1), -1, 0, -1, 2];
    expect(scoreAssessment(questions, answers)).toMatchObject({ percentage: 84, correct: 21, incorrect: 2, unanswered: 2 });
    expect(() => scoreAssessment(questions, answers.slice(1))).toThrow();
    expect(() => scoreAssessment(questions, [...answers.slice(1), 4])).toThrow();
  });
  it('requires 500 unique question IDs across 20 slots', () => {
    const slots = Array.from({ length: 20 }, (_, slot) => Array.from({ length: 25 }, (_, index) =>
      (slot * 25 + index).toString(16).padStart(64, '0')));
    expect(validateAnnualQuestionIds(slots)).toHaveLength(20);
    slots[1][0] = slots[0][0];
    expect(() => validateAnnualQuestionIds(slots)).toThrow('500 unique');
  });
});
