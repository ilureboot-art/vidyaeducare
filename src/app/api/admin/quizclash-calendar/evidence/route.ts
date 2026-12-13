import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/firebase/admin-init";
import { verifyRequester, RequestAuthError } from "@/lib/server-auth";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const actor = await verifyRequester(request, true, true);
    if (!actor.permissions.includes("academic"))
      return NextResponse.json(
        { error: "Academic permission required" },
        { status: 403, headers },
      );
    const id = request.nextUrl.searchParams.get("id") ?? "",
      kind = request.nextUrl.searchParams.get("kind");
    if (
      !/^[a-f0-9]{64}$/.test(id) ||
      !["source", "revision"].includes(kind ?? "")
    )
      return NextResponse.json(
        { error: "Invalid evidence scope" },
        { status: 400, headers },
      );
    const result = await adminDb.runTransaction(
      async (tx) => {
        const d = (
          await tx.get(
            adminDb
              .collection(
                kind === "source"
                  ? "quizClashSourceRegistryV12"
                  : "quizClashQuestionApprovalsV12",
              )
              .doc(id),
          )
        ).data();
        if (!d) return null;
        if (kind === "source") return { record: d };
        const event = (
          await tx.get(adminDb.collection("quizClashEventsV12").doc(d.eventId))
        ).data();
        return {
          record: d,
          publicationStatus:
            event?.questionRevision === id && event.status === "PUBLISHED"
              ? "PUBLISHED"
              : event
                ? "OTHER_REVISION_PUBLISHED"
                : "NOT_PUBLISHED",
        };
      },
      { readOnly: true },
    );
    return NextResponse.json(result ?? { error: "Evidence not found" }, {
      status: result ? 200 : 404,
      headers,
    });
  } catch (e) {
    return NextResponse.json(
      {
        error:
          e instanceof RequestAuthError ? e.message : "Unable to load evidence",
      },
      { status: e instanceof RequestAuthError ? e.status : 500, headers },
    );
  }
}
