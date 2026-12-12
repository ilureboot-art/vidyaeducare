import {
  validateBilingualBanks,
  resolveContentLanguage,
  type LanguageBank,
  type ApprovedLanguageMapping,
} from "./unified-bilingual-academic-v1";
import {
  prepareQuestionReview,
  MEDIA,
  type Variant,
} from "./quizclash-question-review-v12";
export function prepareBilingualQuizReview(
  year: number,
  eventId: string,
  sourceRevision: string,
  banks: readonly LanguageBank[],
  mapping: ApprovedLanguageMapping,
) {
  const normalized = validateBilingualBanks(banks, 25);
  const variants: Variant[] = MEDIA.map((medium) => {
    const language = resolveContentLanguage(
      medium,
      "QuizClash",
      eventId,
      mapping,
    );
    const bank = normalized.banks.find((b) => b.language === language);
    if (!bank) throw Error("Missing language bank");
    return {
      medium,
      questions: bank.questions.map((q) => ({
        id: q.id,
        familyId: q.familyId,
        prompt: q.prompt,
        options: [...q.options],
        correctIndex: q.correctIndex,
        sourceRef: q.sourceRef,
      })),
    };
  });
  return {
    review: prepareQuestionReview(year, eventId, sourceRevision, variants),
    languageBanks: normalized.banks,
    mappingRevision: mapping.revision,
  };
}
