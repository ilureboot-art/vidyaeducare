import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/firebase/admin-init";
import { verifyRequester, RequestAuthError } from "@/lib/server-auth";
import { prepareQuestionReview } from "@/lib/quizclash-question-review-v12";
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
      typeof b.revision !== "string" ||
      !/^[a-f0-9]{64}$/.test(b.revision) ||
      !["ACCEPT", "REJECT"].includes(b.decision) ||
      typeof b.reason !== "string" ||
      !b.reason.trim() ||
      b.reason.length > 2000
    )
      return NextResponse.json(
        { error: "Invalid review" },
        { status: 400, headers },
      );
    const result = await adminDb.runTransaction(async (tx) => {
      const ref = adminDb
        .collection("quizClashQuestionApprovalsV12")
        .doc(b.revision);
      const d = (await tx.get(ref)).data();
      if (
        !d ||
        d.status !== "DRAFT" ||
        d.importedBy === actor.uid ||
        !d.importedBy
      )
        return null;
      const rebuilt = prepareQuestionReview(
        d.year,
        d.eventId,
        d.sourceRevision,
        d.variants,
      );
      if (rebuilt.revision !== b.revision) return null;
      const source = (
        await tx.get(
          adminDb
            .collection("quizClashSourceRegistryV12")
            .doc(d.sourceRevision),
        )
      ).data();
      if (
        !source ||
        source.status !== "VERIFIED" ||
        source.sha256 !== d.sourceRevision ||
        !Array.isArray(source.references) ||
        rebuilt.variants.some((v) =>
          v.questions.some((q) => !source.references.includes(q.sourceRef)),
        )
      )
        return null;
      const status = b.decision === "ACCEPT" ? "REVIEWED" : "REJECTED";
      tx.update(ref, {
        status,
        reviewed: b.decision === "ACCEPT",
        reviewedBy: actor.uid,
        reviewedAt: new Date().toISOString(),
        reviewReason: b.reason.trim(),
        equivalenceApproved: false,
      });
      return { revision: b.revision, status };
    });
    return NextResponse.json(
      result ?? { error: "Independent review or valid source required" },
      { status: result ? 200 : 409, headers },
    );
  } catch (e) {
    return NextResponse.json(
      {
        error:
          e instanceof RequestAuthError ? e.message : "Unable to record review",
      },
      { status: e instanceof RequestAuthError ? e.status : 500, headers },
    );
  }
}
