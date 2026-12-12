import { NextRequest, NextResponse } from "next/server";
import { prepareQuestionReview } from "@/lib/quizclash-question-review-v12";
import { adminDb } from "@/firebase/admin-init";
import { verifyRequester, RequestAuthError } from "@/lib/server-auth";
import { validatePublication } from "@/lib/quizclash-publication-validation-v12";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
class Conflict extends Error {}
export async function POST(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const actor = await verifyRequester(request, true, true);
    if (!actor.permissions.includes("academic"))
      return NextResponse.json(
        { error: "Academic permission required" },
        { status: 403, headers },
      );
    const b = await request.json();
    if (
      !Number.isInteger(b.year) ||
      b.year < 2000 ||
      b.year > 2098 ||
      typeof b.eventId !== "string" ||
      !/^QC-20\d{2}-\d{2}-\d{2}-STD(?:[4-9]|10)$/.test(b.eventId) ||
      typeof b.approvalId !== "string" ||
      !/^[a-f0-9]{64}$/.test(b.approvalId)
    )
      return NextResponse.json(
        { error: "Invalid publication scope" },
        { status: 400, headers },
      );
    const result = await adminDb.runTransaction(async (tx) => {
      const approval = (
        await tx.get(
          adminDb.collection("quizClashQuestionApprovalsV12").doc(b.approvalId),
        )
      ).data();
      if (
        !approval ||
        approval.status !== "APPROVED" ||
        approval.eventId !== b.eventId ||
        approval.year !== b.year ||
        approval.reviewed !== true ||
        approval.equivalenceApproved !== true ||
        typeof approval.reviewedBy !== "string" ||
        !approval.reviewedBy ||
        typeof approval.sourceRevision !== "string" ||
        !Array.isArray(approval.variants)
      )
        throw new Conflict("Approved question evidence unavailable");
      const rebuilt = prepareQuestionReview(
        b.year,
        b.eventId,
        approval.sourceRevision,
        approval.variants,
      );
      const revision = rebuilt.revision;
      if (
        revision !== b.approvalId ||
        revision !== approval.revision ||
        !approval.importedBy ||
        !approval.equivalenceApprovedBy ||
        new Set([
          approval.importedBy,
          approval.reviewedBy,
          approval.equivalenceApprovedBy,
        ]).size !== 3 ||
        approval.comparableLearningOutcomes !== true ||
        approval.comparableDifficulty !== true
      )
        throw new Conflict("Question revision or approval mismatch");
      const source = (
        await tx.get(
          adminDb
            .collection("quizClashSourceRegistryV12")
            .doc(approval.sourceRevision),
        )
      ).data();
      if (
        !source ||
        source.status !== "VERIFIED" ||
        source.sha256 !== approval.sourceRevision ||
        !Array.isArray(source.references) ||
        rebuilt.variants.some((v) =>
          v.questions.some((q) => !source.references.includes(q.sourceRef)),
        )
      )
        throw new Conflict("Source unavailable");
      const mapping = (
        await tx.get(
          adminDb
            .collection("academicLanguageMappingsV1")
            .doc("QuizClash-" + b.eventId),
        )
      ).data();
      if (
        !mapping ||
        mapping.approved !== true ||
        mapping.product !== "QuizClash" ||
        mapping.scopeId !== b.eventId ||
        !["MR", "EN"].includes(mapping.language) ||
        mapping.revision !== approval.languageMappingRevision ||
        !/^[a-f0-9]{64}$/.test(mapping.revision) ||
        !mapping.requestedBy ||
        !mapping.approvedBy ||
        mapping.requestedBy === mapping.approvedBy
      )
        throw new Conflict("Approved bilingual mapping unavailable");
      const base = rebuilt.variants.find(
        (v) => v.medium === (mapping.language === "MR" ? "Marathi" : "English"),
      );
      const semi = rebuilt.variants.find((v) => v.medium === "Semi-English");
      if (
        !base ||
        !semi ||
        JSON.stringify(base.questions) !== JSON.stringify(semi.questions)
      )
        throw new Conflict("Semi-English mapping mismatch");
      const languageMapping = {
        language: mapping.language,
        revision: mapping.revision,
      };
      const { event } = validatePublication(
        b.year,
        b.eventId,
        rebuilt.variants[0].questions,
        approval as {
          sourceRevision: string;
          reviewed: boolean;
          equivalenceApproved: boolean;
        },
      );
      const eventRef = adminDb.collection("quizClashEventsV12").doc(event.id),
        bankRef = adminDb
          .collection("quizClashPrivateQuestionsV12")
          .doc(event.id);
      const existing = await tx.get(eventRef),
        bank = await tx.get(bankRef);
      if (existing.exists || bank.exists) {
        if (
          existing.data()?.status === "PUBLISHED" &&
          existing.data()?.questionRevision === revision &&
          existing.data()?.approvalId === b.approvalId &&
          bank.data()?.revision === revision &&
          bank.data()?.languageMapping?.revision === mapping.revision &&
          existing.data()?.languageMapping?.revision === mapping.revision
        )
          return { eventId: event.id, status: "ALREADY_PUBLISHED" };
        throw new Conflict("Existing event or bank conflict");
      }
      if (Date.now() >= Date.parse(event.startsAt))
        throw new Conflict("Publication window closed");
      tx.create(bankRef, {
        languageMapping,
        revision,
        variants: rebuilt.variants,
        year: b.year,
        eventId: b.eventId,
        sourceRevision: approval.sourceRevision,
        approvalId: b.approvalId,
      });
      tx.create(eventRef, {
        ...event,
        languageMapping,
        status: "PUBLISHED",
        mediums: rebuilt.variants.map((v) => v.medium),
        questionRevision: revision,
        approvalId: b.approvalId,
        publishedBy: actor.uid,
        publishedAt: new Date().toISOString(),
      });
      return { eventId: event.id, status: "PUBLISHED" };
    });
    return NextResponse.json(result, { headers });
  } catch (e) {
    return NextResponse.json(
      {
        error:
          e instanceof RequestAuthError || e instanceof Conflict
            ? e.message
            : "Unable to publish verified event",
      },
      {
        status:
          e instanceof RequestAuthError
            ? e.status
            : e instanceof Conflict
              ? 409
              : 500,
        headers,
      },
    );
  }
}
