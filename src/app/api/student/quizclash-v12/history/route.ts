import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/firebase/admin-init";
import { verifyRequester, RequestAuthError } from "@/lib/server-auth";
import { activeParent } from "@/lib/quiz-clash-access-policy";
import { adminPermissions } from "@/lib/admin-permissions";
import { FieldPath, Timestamp } from "firebase-admin/firestore";
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  const reply = (data: unknown, status = 200) =>
    NextResponse.json(data, {
      status,
      headers: { "Cache-Control": "private, no-store" },
    });
  try {
    const { uid } = await verifyRequester(req);
    const id = req.nextUrl.searchParams.get("studentId") || "",
      after = req.nextUrl.searchParams.get("after");
    if (!/^[\w-]{1,128}$/.test(id) || (after && !/^[\w-]{1,256}$/.test(after)))
      return reply({ error: "Invalid request" }, 400);
    const page = await adminDb.runTransaction(
      async (tx) => {
        const review = req.nextUrl.searchParams.get("review") === "1";
        if (review) {
          const record = (
            await tx.get(adminDb.collection("admins").doc(uid))
          ).data();
          if (
            !adminPermissions(record?.role, record?.status).includes("academic")
          )
            return null;
        }
        const s = (await tx.get(adminDb.collection("students").doc(id))).data();
        const owner = s?.parentId;
        if (typeof owner !== "string" || !owner || (!review && owner !== uid))
          return null;
        if (
          !review &&
          !activeParent(
            (await tx.get(adminDb.collection("users").doc(uid))).data(),
          )
        )
          return null;
        let query = adminDb
          .collection("quizClashResults")
          .where("studentId", "==", id)
          .where("userId", "==", owner)
          .orderBy(FieldPath.documentId())
          .limit(50);
        if (after) query = query.startAfter(after);
        const results = await tx.get(query);
        const rows = results.docs
          .filter((d) => d.get("userId") === owner)
          .map((d) => ({
            id: d.id,
            date:
              d.get("timestamp") instanceof Timestamp
                ? d
                    .get("timestamp")
                    .toDate()
                    .toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })
                : "",
            event:
              typeof d.get("tournamentId") === "string"
                ? d.get("tournamentId").slice(0, 128)
                : "Unknown",
            score: Number.isSafeInteger(d.get("score")) ? d.get("score") : null,
            seconds: Number.isFinite(d.get("timeTaken"))
              ? d.get("timeTaken")
              : null,
          }));
        return {
          rows,
          after: results.size === 50 ? results.docs[49].id : null,
          verified: false,
          cashSettlementEnabled: false,
        };
      },
      { readOnly: true },
    );
    return page ? reply(page) : reply({ error: "Not found" }, 404);
  } catch (e) {
    return reply(
      { error: "History unavailable" },
      e instanceof RequestAuthError ? e.status : 503,
    );
  }
}
