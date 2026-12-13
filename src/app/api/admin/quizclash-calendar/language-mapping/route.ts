import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { adminDb } from "@/firebase/admin-init";
import { verifyRequester, RequestAuthError } from "@/lib/server-auth";
export const runtime = "nodejs";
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
      !["MockArena", "QuizClash"].includes(b.product) ||
      typeof b.scopeId !== "string" ||
      !/^[A-Za-z0-9_-]{1,120}$/.test(b.scopeId) ||
      !["MR", "EN"].includes(b.language) ||
      !["request", "approve"].includes(b.action) ||
      typeof b.reason !== "string" ||
      !b.reason.trim() ||
      b.reason.length > 2000
    )
      return NextResponse.json(
        { error: "Invalid mapping" },
        { status: 400, headers },
      );
    if (
      b.product === "QuizClash" &&
      !/^QC-20\d{2}-\d{2}-\d{2}-STD(?:[4-9]|10)$/.test(b.scopeId)
    )
      return NextResponse.json(
        { error: "Invalid competition" },
        { status: 400, headers },
      );
    const revision = createHash("sha256")
      .update(JSON.stringify([b.product, b.scopeId, b.language]))
      .digest("hex");
    const ref = adminDb
      .collection("academicLanguageMappingsV1")
      .doc(b.product + "-" + b.scopeId);
    const result = await adminDb.runTransaction(async (tx) => {
      const prior = (await tx.get(ref)).data();
      if (b.action === "request") {
        if (prior) return null;
        tx.create(ref, {
          product: b.product,
          scopeId: b.scopeId,
          language: b.language,
          revision,
          approved: false,
          requestedBy: actor.uid,
          requestReason: b.reason.trim(),
          requestedAtMs: Date.now(),
        });
        return { status: "PENDING", revision };
      }
      if (
        !prior ||
        prior.approved !== false ||
        prior.requestedBy === actor.uid ||
        prior.revision !== revision ||
        b.revision !== revision ||
        prior.product !== b.product ||
        prior.scopeId !== b.scopeId ||
        prior.language !== b.language
      )
        return null;
      tx.update(ref, {
        approved: true,
        approvedBy: actor.uid,
        approvalReason: b.reason.trim(),
        approvedAtMs: Date.now(),
      });
      return { status: "APPROVED", revision };
    });
    return NextResponse.json(
      result ?? { error: "Mapping unavailable or already recorded" },
      { status: result ? 200 : 409, headers },
    );
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof RequestAuthError ? e.message : "Mapping failed" },
      { status: e instanceof RequestAuthError ? e.status : 500, headers },
    );
  }
}
