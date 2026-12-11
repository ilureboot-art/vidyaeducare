import { academicAccessSnapshot, perTestCash, competitive, POLICY, APPROVED_REWARD_POLICY, type AcademicPolicyVersion } from './academic-policy-v2';
import type { DraftQuestion } from './question-import-v2';

export function validateAnnualQuestionIds(slots: unknown): string[][] {
  if (!Array.isArray(slots) || slots.length !== POLICY.tests) throw new Error('Exactly 20 slots are required.');
  if (!slots.every(slot => Array.isArray(slot) && slot.length === POLICY.questions &&
    slot.every(id => typeof id === 'string' && /^[a-f0-9]{64}$/.test(id)))) {
    throw new Error('Each slot must specify exactly 25 question IDs.');
  }
  if (new Set(slots.flat()).size !== POLICY.tests * POLICY.questions) {
    throw new Error('The annual plan must contain 500 unique question IDs.');
  }
  return slots;
}

export function assessmentPolicy(language: string | null, versions: AcademicPolicyVersion[], startsAt: string, paid: boolean) {
  const snapshot = academicAccessSnapshot(language, versions, startsAt);
  return { ...snapshot, verifiedPaid: paid, allowed: snapshot.access === 'FREE' || paid };
}

export function assessmentDeadline(startsAt: string, now: number) {
  const start = Date.parse(startsAt);
  const deadline = start + POLICY.minutes * 60_000;
  if (!Number.isSafeInteger(now) || !Number.isFinite(start) || now < start || now >= deadline) throw new Error('Assessment session is closed.');
  return deadline;
}

export function scoreAssessment(questions: DraftQuestion[], choices: number[]) {
  if (!Array.isArray(questions) || !Array.isArray(choices) || questions.length !== POLICY.questions || choices.length !== POLICY.questions ||
    !Array.from(choices).every(choice => Number.isInteger(choice) && choice >= -1 && choice <= 3) ||
    !Array.from(questions).every(question => question && Number.isInteger(question.correctIndex) && question.correctIndex >= 0 && question.correctIndex <= 3)) {
    throw new Error('Provide 25 answers using -1 for unanswered or an index from 0 to 3.');
  }
  const correct = questions.filter((question, index) => question.correctIndex === choices[index]).length;
  const unanswered = choices.filter(choice => choice === -1).length;
  const incorrect = questions.length - correct - unanswered;
  return { correct, incorrect, unanswered, score: correct * APPROVED_REWARD_POLICY.correctAnswerMarks, max: POLICY.questions,
    percentage: correct / questions.length * 100,
    accuracy: correct + incorrect ? correct / (correct + incorrect) * 100 : 0 };
}

export { perTestCash, competitive };
