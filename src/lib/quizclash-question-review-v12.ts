import { createHash } from "node:crypto";
import {
  validatePublication,
  type PrivateQuestion,
} from "./quizclash-publication-validation-v12";
export const MEDIA = ["Marathi", "English", "Semi-English"] as const;
export type Medium = (typeof MEDIA)[number];
export type Variant = {
  medium: Medium;
  questions: (PrivateQuestion & { familyId: string; sourceRef: string })[];
};
export function prepareQuestionReview(
  year: number,
  eventId: string,
  sourceRevision: string,
  variants: Variant[],
) {
  if (
    !/^[a-f0-9]{64}$/.test(sourceRevision) ||
    !Array.isArray(variants) ||
    variants.length !== 3 ||
    new Set(variants.map((v) => v.medium)).size !== 3 ||
    variants.some((v) => !MEDIA.includes(v.medium))
  )
    throw Error("Invalid source or medium inventory");
  const normalized = MEDIA.map((m) => {
    const v = variants.find((v) => v.medium === m)!;
    if (
      !Array.isArray(v.questions) ||
      v.questions.some(
        (q) =>
          typeof q.familyId !== "string" ||
          !q.familyId.trim() ||
          typeof q.sourceRef !== "string" ||
          !q.sourceRef.trim(),
      )
    )
      throw Error("Missing question mapping");
    const questions = v.questions
      .map((q) => ({
        id: q.id,
        prompt: q.prompt,
        options: q.options,
        correctIndex: q.correctIndex,
        familyId: q.familyId,
        sourceRef: q.sourceRef,
      }))
      .sort((a, b) => a.familyId.localeCompare(b.familyId));
    if (new Set(questions.map((q) => q.familyId)).size !== 25)
      throw Error("Duplicate question family");
    validatePublication(year, eventId, questions, {
      sourceRevision,
      reviewed: true,
      equivalenceApproved: true,
    });
    return { medium: m, questions };
  });
  const families = JSON.stringify(
    normalized[0].questions.map((q) => q.familyId),
  );
  if (
    normalized.some(
      (v) => JSON.stringify(v.questions.map((q) => q.familyId)) !== families,
    )
  )
    throw Error("Cross-medium family mismatch");
  const revision = createHash("sha256")
    .update(JSON.stringify([year, eventId, sourceRevision, normalized]))
    .digest("hex");
  return {
    year,
    eventId,
    sourceRevision,
    variants: normalized,
    revision,
    status: "DRAFT" as const,
    reviewed: false,
    equivalenceApproved: false,
  };
}
