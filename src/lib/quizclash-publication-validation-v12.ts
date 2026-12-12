import { quizClashCalendar } from "./quizclash-calendar-v12";
import { validateQuizQuestions } from "./quizclash-assessment-v12";
export type PrivateQuestion = {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
};
export function validatePublication(
  year: number,
  eventId: string,
  questions: PrivateQuestion[],
  evidence: {
    sourceRevision: string;
    reviewed: boolean;
    equivalenceApproved: boolean;
  },
) {
  const event = quizClashCalendar(year).find((e) => e.id === eventId);
  if (!event) throw Error("Invalid calendar event");
  if (
    !evidence.reviewed ||
    !evidence.equivalenceApproved ||
    !evidence.sourceRevision.trim()
  )
    throw Error("Verified academic evidence required");
  if (
    !Array.isArray(questions) ||
    questions.some(
      (q) =>
        typeof q.id !== "string" ||
        !/^[A-Za-z0-9_-]{1,100}$/.test(q.id) ||
        typeof q.prompt !== "string" ||
        !q.prompt.trim() ||
        !Array.isArray(q.options) ||
        q.options.some((o) => typeof o !== "string" || !o.trim()) ||
        new Set(q.options.map((o) => o.trim())).size !== q.options.length,
    )
  )
    throw Error("Invalid private question content");
  validateQuizQuestions(
    questions.map((q) => ({
      id: q.id,
      optionCount: q.options.length,
      correctIndex: q.correctIndex,
    })),
  );
  return {
    event,
    questionCount: 25,
    sourceRevision: evidence.sourceRevision,
    validated: true,
    previewOnly: true,
  };
}
