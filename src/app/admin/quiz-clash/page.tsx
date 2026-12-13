import { quizNotice } from "@/lib/academic-hold";

export default function QuizClashHold() {
  return (
    <section className="mx-auto max-w-2xl space-y-4 p-8">
      <h1 className="text-2xl font-bold">QuizClash publication paused</h1>
      <p>{quizNotice}</p>
    </section>
  );
}
