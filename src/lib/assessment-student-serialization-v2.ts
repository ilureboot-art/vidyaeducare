export function serializeStudentAssessment(questions: unknown, choices: unknown, deadline: unknown, serverNow: unknown) {
  if (typeof deadline !== 'number' || typeof serverNow !== 'number' || !Number.isSafeInteger(deadline) || !Number.isSafeInteger(serverNow) || serverNow <= 0 || deadline <= 0 || deadline - serverNow > 900000) throw new Error('Invalid assessment timing.');
  if (!Array.isArray(choices) || choices.length !== 25 || !Array.from(choices).every(x => Number.isInteger(x) && x >= -1 && x <= 3)) throw new Error('Invalid saved answers.');
  if (!Array.isArray(questions) || questions.length !== 25) throw new Error('Invalid assessment question count.');
  const publicQuestions = Array.from(questions, (q: unknown) => {
    if (!q || typeof q !== 'object' || Array.isArray(q)) throw new Error('Invalid assessment question.');
    const { text, options, correctIndex } = q as Record<string, unknown>;
    if (typeof text !== 'string' || !text.trim() || !Array.isArray(options) || options.length !== 4 || !Array.from(options).every(x => typeof x === 'string' && x.trim()) || typeof correctIndex !== 'number' || !Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex > 3) throw new Error('Invalid assessment question.');
    return { text, options: [...options] as string[] };
  });
  return { deadline, serverNow, choices: [...choices] as number[], questions: publicQuestions };
}
