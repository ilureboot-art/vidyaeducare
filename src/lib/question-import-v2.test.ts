import { describe, expect, it } from 'vitest';
import { parseQuestionImport } from './question-import-v2';

const row = {
  medium: 'ENGLISH', chapterId: 'fixture_chapter', conceptId: 'fixture_concept',
  text: 'Which number is even?', options: ['1', '2', '3', '5'], correctIndex: 1,
  explanation: 'Two is divisible by two.', difficulty: 'EASY',
  sourceUrl: 'https://ebooks.ebalbharati.in/', sourcePage: 1,
};

describe('V2 question import', () => {
  it('parses JSON and CSV with explicit zero-based answers', () => {
    expect(parseQuestionImport(JSON.stringify([row]), 'json')).toEqual([{ ...row, type: 'MCQ' }]);
    const csv = [
      'medium,chapterId,conceptId,text,option1,option2,option3,option4,correctIndex,explanation,difficulty,sourceUrl,sourcePage',
      'ENGLISH,fixture_chapter,fixture_concept,Which number is even?,1,2,3,5,1,Two is divisible by two.,EASY,https://ebooks.ebalbharati.in/,1',
    ].join('\n');
    expect(parseQuestionImport(csv, 'csv')).toEqual([{ ...row, type: 'MCQ' }]);
  });

  it('rejects duplicate questions, ambiguous options, missing answers and lookalike sources', () => {
    const parse = (rows: unknown[]) => parseQuestionImport(JSON.stringify(rows), 'json');
    expect(() => parse([row, { ...row, text: '  WHICH  NUMBER IS EVEN? ' }])).toThrow('Duplicate');
    expect(() => parse([{ ...row, options: ['a', 'A', 'c', 'd'] }])).toThrow('distinct');
    expect(() => parse([{ ...row, correctIndex: '' }])).toThrow('Correct index');
    expect(() => parse([{ ...row, sourceUrl: 'https://ebalbharati.in.example.org/' }])).toThrow('official');
  });
});
