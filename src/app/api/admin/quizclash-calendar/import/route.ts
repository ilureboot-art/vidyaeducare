import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/firebase/admin-init";
import { verifyRequester, RequestAuthError } from "@/lib/server-auth";
import { prepareBilingualQuizReview } from "@/lib/quizclash-bilingual-adapter-v1";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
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
      typeof b.eventId !== "string" ||
      !/^QC-20\d{2}-\d{2}-\d{2}-STD(?:[4-9]|10)$/.test(b.eventId)
    )
      return NextResponse.json(
        { error: "Invalid event" },
        { status: 400, headers },
      );
    const result = await adminDb.runTransaction(async (tx) => {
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
        typeof mapping.approvedBy !== "string" ||
        mapping.approvedBy === actor.uid ||
        !Array.isArray(b.banks) ||
        b.variants !== undefined
      )
        return null;
      const bilingual = prepareBilingualQuizReview(
        b.year,
        b.eventId,
        b.sourceRevision,
        b.banks,
        mapping as Parameters<typeof prepareBilingualQuizReview>[4],
      );
      const draft = bilingual.review;
      const source = (
        await tx.get(
          adminDb
            .collection("quizClashSourceRegistryV12")
            .doc(draft.sourceRevision),
        )
      ).data();
      if (
        !source ||
        source.status !== "VERIFIED" ||
        source.sha256 !== draft.sourceRevision ||
        !Array.isArray(source.references) ||
        draft.variants.some((v) =>
          v.questions.some((q) => !source.references.includes(q.sourceRef)),
        )
      )
        return null;
      const ref = adminDb
        .collection("quizClashQuestionApprovalsV12")
        .doc(draft.revision);
      const prior = await tx.get(ref);
      if (prior.exists)
        return { revision: draft.revision, status: prior.data()?.status };
      tx.create(ref, {
        ...draft,
        languageMappingRevision: bilingual.mappingRevision,
        contentLanguages: ["MR", "EN"],
        importedBy: actor.uid,
        importedAt: new Date().toISOString(),
      });
      return { revision: draft.revision, status: "DRAFT" };
    });
    return NextResponse.json(result ?? { error: "Verified source required" }, {
      status: result ? 200 : 409,
      headers,
    });
  } catch (e) {
    return NextResponse.json(
      {
        error:
          e instanceof RequestAuthError
            ? e.message
            : "Unable to import question revision",
      },
      { status: e instanceof RequestAuthError ? e.status : 400, headers },
    );
  }
}
