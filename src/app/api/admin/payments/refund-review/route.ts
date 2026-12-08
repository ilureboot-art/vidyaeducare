import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { FieldPath, FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/firebase/admin-init";
import { RequestAuthError, verifyRequester } from "@/lib/server-auth";

const queue = "partialRefundRequests";
const reviewStatuses = ["PENDING", "APPROVED", "REJECTED", "PROCESSED"];
const validId = (value: unknown): value is string =>
  typeof value === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(value);

function paise(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  const minor = Math.round(value * 100);
  return Number.isSafeInteger(minor) ? minor : 0;
}

export async function GET(request: NextRequest) {
  try {
    await verifyRequester(request, true);
    const cursor = request.nextUrl.searchParams.get("cursor");
    if (cursor !== null && !validId(cursor)) return response(400, "Invalid cursor.");
    const status = request.nextUrl.searchParams.get("status") ?? "PENDING";
    if (!reviewStatuses.includes(status)) return response(400, "Invalid status.");
    let query = adminDb.collection(queue).where("status", "==", status).orderBy(FieldPath.documentId()).limit(26);
    if (cursor) query = query.startAfter(cursor);
    const page = await query.get();
    const items = page.docs.slice(0, 25);
    return NextResponse.json({
      rows: items.map((item) => ({ id: item.id, ...item.data() })),
      nextCursor: page.size > 25 ? items[24].id : null,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const finance = await verifyRequester(request, true);
    const body = await request.json().catch(() => null);
    const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
    if (!reason || reason.length > 1000) return response(400, "Provide a reason of up to 1,000 characters.");

    if (body.action === "CREATE") {
      const { transactionId, amountPaise, operationId } = body;
      if (!validId(transactionId) || !validId(operationId) || !Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
        return response(400, "Provide a transaction, operation ID and positive whole-paise amount.");
      }
      const id = createHash("sha256").update(transactionId + ":" + operationId).digest("hex");
      const entry = adminDb.collection(queue).doc(id);
      const lock = adminDb.collection("partialRefundReviewTotals").doc(transactionId);
      const ref = adminDb.collection("transactions").doc(transactionId);
      const match = (collection: string, field = "purchaseTransactionId") =>
        adminDb.collection(collection).where(field, "==", transactionId).limit(101);
      await adminDb.runTransaction(async (tx) => {
        const existing = await tx.get(entry);
        if (existing.exists) {
          if (existing.get("amountPaise") === amountPaise && existing.get("reason") === reason &&
              existing.get("requestedBy") === finance.uid) return;
          throw new RequestAuthError("Operation ID already used with different details.", 409);
        }
        const [payment, totals, purchases, students, sales, credits, refunds] = await Promise.all([
          tx.get(ref), tx.get(lock), tx.get(match("purchaseRequests")), tx.get(match("studentEntitlements")),
          tx.get(match("ibaSales")), tx.get(match("transactions")), tx.get(match("transactions", "originalTransactionId")),
        ]);
        const original = payment.data();
        const maximum = -paise(original?.amount);
        const confirmed = purchases.docs.some((record) => record.get("uid") === original?.user && record.get("status") === "COMPLETED") ||
          students.docs.some((record) => record.get("parentId") === original?.user) ||
          sales.docs.some((record) => record.get("buyerUid") === original?.user);
        if (!payment.exists || !confirmed || original?.type !== "Purchase" || original?.status !== "Completed" ||
            maximum <= 0 || amountPaise >= maximum || paise(original.finalPrice) !== maximum) {
          throw new RequestAuthError("A verified completed purchase and an amount below its original payment are required.", 409);
        }
        if ([purchases, students, sales, credits, refunds].some((result) => result.size > 100)) {
          throw new RequestAuthError("Purchase history exceeds the review limit. Reconcile the transaction manually.", 409);
        }
        // An external or legacy ledger refund requires reconciliation before reserving more review capacity.
        if (!refunds.empty || original.refundTransactionId) throw new RequestAuthError("An existing refund requires finance reconciliation.", 409);
        const reserved = totals.exists ? totals.get("reservedPaise") : 0;
        if (!Number.isSafeInteger(reserved) || reserved < 0 || amountPaise > maximum - reserved) {
          throw new RequestAuthError("Requested and reserved refunds exceed the original payment.", 409);
        }
        tx.set(lock, { reservedPaise: reserved + amountPaise });
        tx.create(entry, {
          transactionId, amountPaise, reason, status: "PENDING", requestedBy: finance.uid,
          createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
          payment: { originalPaise: maximum, buyerUid: original.user, invoiceNumber: original.invoiceNumber ?? null },
          studentIds: students.docs.filter((record) => record.get("parentId") === original.user).map((record) => record.id),
          commissions: [
            ...sales.docs.filter((record) => record.get("buyerUid") === original.user).map((record) => ({
              source: "weeklySale", recordId: record.id, ibaUid: record.get("ibaUid") ?? null,
              baseAmount: record.get("baseAmount") ?? null, splitFactor: record.get("splitFactor") ?? null,
              rateOverride: record.get("rateOverride") ?? null, policy: record.get("policySnapshot") ?? null,
            })),
            ...credits.docs.filter((record) => record.get("type") === "deposit" &&
              typeof record.get("ibaCommissionRate") === "number").map((record) => ({
              source: "commissionCredit", recordId: record.id, ibaUid: record.get("user") ?? null,
              amount: record.get("amount") ?? null, rate: record.get("ibaCommissionRate"), share: record.get("ibaCommissionShare") ?? null,
            })),
          ],
        });
        tx.create(adminDb.collection("adminAuditLogs").doc("partial-refund-create-" + id), {
          action: "PARTIAL_REFUND_REQUESTED", actorUid: finance.uid, refundRequestId: id,
          transactionId, amountPaise, reason, createdAt: FieldValue.serverTimestamp(),
        });
      });
      return NextResponse.json({ id });
    }

    if ((body.action === "APPROVE" || body.action === "REJECT") && validId(body.id)) {
      const entry = adminDb.collection(queue).doc(body.id);
      const status = body.action === "APPROVE" ? "APPROVED" : "REJECTED";
      await adminDb.runTransaction(async (tx) => {
        const item = await tx.get(entry);
        if (!item.exists) throw new RequestAuthError("Refund request not found.", 404);
        if (item.get("status") === status && item.get("reviewedBy") === finance.uid && item.get("reviewReason") === reason) return;
        if (item.get("status") !== "PENDING") throw new RequestAuthError("Only pending requests can be reviewed.", 409);
        if (status === "APPROVED") {
          const transactionId = item.get("transactionId");
          const [payment, refund] = await Promise.all([
            tx.get(adminDb.collection("transactions").doc(transactionId)),
            tx.get(adminDb.collection("transactions").where("originalTransactionId", "==", transactionId).limit(1)),
          ]);
          if (payment.get("status") !== "Completed" || payment.get("refundTransactionId") ||
              -paise(payment.get("amount")) !== item.get("payment.originalPaise") || !refund.empty) {
            throw new RequestAuthError("Purchase or refund history changed. Reconcile before approval.", 409);
          }
        }
        if (status === "REJECTED") {
          const lock = adminDb.collection("partialRefundReviewTotals").doc(item.get("transactionId"));
          const totals = await tx.get(lock);
          const reserved = totals.get("reservedPaise");
          const amount = item.get("amountPaise");
          if (!Number.isSafeInteger(reserved) || !Number.isSafeInteger(amount) || amount <= 0 || reserved < amount) {
            throw new RequestAuthError("Review capacity must be reconciled.", 409);
          }
          tx.update(lock, { reservedPaise: reserved - amount });
        }
        tx.update(entry, { status, reviewedBy: finance.uid, reviewReason: reason, updatedAt: FieldValue.serverTimestamp(), reviewedAt: FieldValue.serverTimestamp() });
        tx.create(adminDb.collection("adminAuditLogs").doc("partial-refund-review-" + entry.id), {
          action: "PARTIAL_REFUND_REVIEWED", actorUid: finance.uid, refundRequestId: entry.id,
          transactionId: item.get("transactionId"), status, reason, createdAt: FieldValue.serverTimestamp(),
        });
      });
      return NextResponse.json({ status });
    }

    return response(400, "Only request creation, approval or rejection is supported.");
  } catch (error) {
    return failure(error);
  }
}

function response(status: number, error: string) {
  return NextResponse.json({ error }, { status });
}

function failure(error: unknown) {
  return error instanceof RequestAuthError
    ? response(error.status, error.message)
    : response(500, "Unable to complete refund review.");
}
