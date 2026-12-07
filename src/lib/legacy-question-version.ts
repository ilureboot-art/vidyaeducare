import { createHash } from 'node:crypto';
import { publicQuestions, validateQuestionSet } from './server-test-engine';

export function legacyQuestionVersion(sourceId: string, input: unknown) {
  const questions = validateQuestionSet(input);
  const digest = createHash('sha256').update(JSON.stringify([sourceId, questions])).digest('hex');
  return {
    digest,
    record: { sourceId, schemaVersion: 1, questions, publicQuestions: publicQuestions(questions) },
  };
}
