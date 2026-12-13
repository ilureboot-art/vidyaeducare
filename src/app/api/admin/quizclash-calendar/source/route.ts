import { NextRequest, NextResponse } from "next/server";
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
      typeof b.sha256 !== "string" ||
      !/^[a-f0-9]{64}$/.test(b.sha256) ||
      !["register", "verify"].includes(b.action)
    )
      return NextResponse.json(
        { error: "Invalid source scope" },
        { status: 400, headers },
      );
    const result = await adminDb.runTransaction(async (tx) => {
      const ref = adminDb
        .collection("quizClashSourceRegistryV12")
        .doc(b.sha256);
      const prior = await tx.get(ref);
      if (b.action === "register") {
        if (
          prior.exists ||
          typeof b.title !== "string" ||
          !b.title.trim() ||
          b.title.length > 300 ||
          typeof b.url !== "string" ||
          b.url.length > 2000 ||
          !Array.isArray(b.references) ||
          !b.references.length ||
          b.references.length > 500 ||
          b.references.some(
            (r: unknown) =>
              typeof r !== "string" || !r.trim() || r.length > 300,
          )
        )
          return null;
        const url = new URL(b.url);
        if (url.protocol !== "https:" || url.username || url.password)
          return null;
        tx.create(ref, {
          sha256: b.sha256,
          title: b.title.trim(),
          url: url.href,
          references: [...new Set(b.references)],
          status: "DRAFT",
          registeredBy: actor.uid,
          registeredAt: new Date().toISOString(),
        });
        return { status: "DRAFT" };
      }
      const d = prior.data();
      if (
        !d ||
        d.status !== "DRAFT" ||
        !d.registeredBy ||
        d.registeredBy === actor.uid ||
        typeof b.reason !== "string" ||
        !b.reason.trim() ||
        b.reason.length > 2000 ||
        b.observedSha256 !== b.sha256
      )
        return null;
      tx.update(ref, {
        status: "VERIFIED",
        verifiedBy: actor.uid,
        verifiedAt: new Date().toISOString(),
        verificationReason: b.reason.trim(),
      });
      return { status: "VERIFIED" };
    });
    return NextResponse.json(
      result ?? {
        error: "Source registration or independent verification rejected",
      },
      { status: result ? 200 : 409, headers },
    );
  } catch (e) {
    return NextResponse.json(
      {
        error:
          e instanceof RequestAuthError
            ? e.message
            : "Unable to process source",
      },
      { status: e instanceof RequestAuthError ? e.status : 400, headers },
    );
  }
}
