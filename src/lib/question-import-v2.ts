import Papa from 'papaparse';
import { ACADEMIC_MEDIA, type AcademicMedium } from './academic-policy-v2';
import { validId } from './server-test-engine';

const difficulties = ['EASY', 'MEDIUM', 'HARD'] as const;
type Difficulty = typeof difficulties[number];
export type DraftQuestion = {
  medium: AcademicMedium;
  chapterId: string;
  conceptId: string;
  topicId?: string;
  text: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  difficulty: Difficulty;
  type: 'MCQ';
  sourceUrl: string;
  sourcePage: number;
};

function requiredText(value: unknown, label: string, max = 3000) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw new Error(`Invalid ${label}`);
  }
  return value.trim().normalize('NFC');
}

export function questionFingerprint(row: DraftQuestion) {
  const canonical = row.text.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim();
  return JSON.stringify([row.medium, row.chapterId, canonical]);
}

export function parseQuestionImport(input: string, format: 'csv' | 'json'): DraftQuestion[] {
  let rows: unknown;
  if (format === 'csv') {
    const parsed = Papa.parse(input, { header: true, skipEmptyLines: 'greedy' });
    if (parsed.errors.length) throw new Error('CSV has malformed rows');
    rows = parsed.data;
  } else {
    rows = JSON.parse(input);
  }
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > 100) {
    throw new Error('Import 1–100 questions at a time');
  }
  const seen = new Set<string>();
  return rows.map((row, index) => {
    try {
      const medium = row.medium;
      const difficulty = row.difficulty;
      if (!ACADEMIC_MEDIA.includes(medium) || !difficulties.includes(difficulty)) {
        throw new Error('Invalid medium or difficulty');
      }
      const rawOptions = format === 'csv' ? [row.option1, row.option2, row.option3, row.option4] : row.options;
      if (!Array.isArray(rawOptions) || rawOptions.length !== 4) throw new Error('Four options are required');
      const options = rawOptions.map(option => requiredText(option, 'option', 1000));
      if (new Set(options.map(option => option.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' '))).size !== 4) {
        throw new Error('Answer options must be distinct');
      }
      if (!(typeof row.correctIndex === 'number' || /^[0-3]$/.test(row.correctIndex ?? ''))) {
        throw new Error('Correct index must be 0–3');
      }
      const correctIndex = Number(row.correctIndex);
      const sourcePage = Number(row.sourcePage);
      if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex > 3 ||
          !Number.isInteger(sourcePage) || sourcePage < 1) {
        throw new Error('Invalid correct answer or source page');
      }
      const sourceUrl = new URL(requiredText(row.sourceUrl, 'source URL', 1000));
      if (sourceUrl.protocol !== 'https:' || sourceUrl.username || sourceUrl.password ||
          !['ebalbharati.in', 'balbharati.in'].some(domain => sourceUrl.hostname === domain || sourceUrl.hostname.endsWith(`.${domain}`))) {
        throw new Error('Use an official Balbharati source URL');
      }
      const question: DraftQuestion = {
        medium, difficulty, options, correctIndex, sourcePage, type: 'MCQ',
        chapterId: validId(row.chapterId), conceptId: validId(row.conceptId),
        ...(row.topicId ? { topicId: validId(row.topicId) } : {}),
        text: requiredText(row.text, 'question'), explanation: requiredText(row.explanation, 'explanation'),
        sourceUrl: sourceUrl.href,
      };
      const fingerprint = questionFingerprint(question);
      if (seen.has(fingerprint)) throw new Error('Duplicate question in this import');
      seen.add(fingerprint);
      return question;
    } catch (error) {
      throw new Error(`Question ${index + 1}: ${error instanceof Error ? error.message : 'Invalid row'}`);
    }
  });
}
