import { describe, expect, it } from 'vitest';
import { legacyQuestionVersion } from './legacy-question-version';

const fixture = { id: 'q1', text: { en: 'Fixture', mr: 'चाचणी' }, options: { en: ['A', 'B'], mr: ['अ', 'ब'] }, correctAnswer: { en: 'B', mr: 'ब' } };

describe('legacy question snapshots', () => {
  it('uses stable version IDs and separates student questions from private answer data', () => {
    const version = legacyQuestionVersion('set', [{ ...fixture, answerKey: 'hidden' }]);
    expect(legacyQuestionVersion('set', [fixture]).digest).toBe(version.digest);
    expect(legacyQuestionVersion('set', [{ ...fixture, correctAnswer: { en: 'A', mr: 'अ' } }]).digest).not.toBe(version.digest);
    expect(version.record.publicQuestions).toEqual([{ id: fixture.id, text: fixture.text, options: fixture.options }]);
  });

  it('rejects invalid translated keys and duplicate questions', () => {
    expect(() => legacyQuestionVersion('set', [{ ...fixture, correctAnswer: { en: 'A', mr: 'ब' } }])).toThrow();
    expect(() => legacyQuestionVersion('set', [fixture, fixture])).toThrow();
  });
});
