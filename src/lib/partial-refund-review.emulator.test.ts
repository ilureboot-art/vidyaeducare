import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { initializeApp, deleteApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";

const enabled = process.env.RUN_PROFILE_RULES_EMULATOR === "1" &&
  process.env.FIRESTORE_EMULATOR_HOST === "127.0.0.1:9081";
const handles = vi.hoisted(() => ({ db: null as Firestore | null }));
vi.mock("@/firebase/admin-init", () => ({ get adminDb() { return handles.db; } }));
vi.mock("@/lib/server-auth", () => {
  class RequestAuthError extends Error {
    constructor(message: string, readonly status: number) { super(message); }
  }
  return {
    RequestAuthError,
    verifyRequester: async (request: NextRequest) => {
      if (request.headers.get("authorization") !== "Bearer finance-test") throw new RequestAuthError("Forbidden", 403);
      return { uid: "finance-reviewer" };
    },
  };
});
import { GET, POST } from "@/app/api/admin/payments/refund-review/route";

const url = "http://localhost/api/admin/payments/refund-review";
function post(body: object, authorized = true) {
  return POST(new NextRequest(url, {
    method: "POST", headers: authorized ? { authorization: "Bearer finance-test" } : {},
    body: JSON.stringify(body),
  }));
}

describe.skipIf(!enabled)("partial refund review", () => {
  const app = initializeApp({ projectId: "demo-partial-refund" }, "refund-review-tests");
  const db = getFirestore(app, "vidyaeducaredatabase");
  beforeAll(() => { handles.db = db; });
  afterAll(async () => { await db.terminate(); await deleteApp(app); });

  it("serializes reservations, preserves snapshots and never executes a refund", async () => {
    const transactionId = "synthetic-refund-purchase";
    const purchase = { user: "parent", type: "Purchase", status: "Completed", amount: -1000, finalPrice: 1000 };
    const wallet = { balance: 900, reservedBalance: 25 };
    const sale = { buyerUid: "parent", ibaUid: "iba", purchaseTransactionId: transactionId, splitFactor: 0.5, rateOverride: 20 };
    await Promise.all([
      db.doc(`transactions/${transactionId}`).set(purchase),
      db.doc("wallets/parent").set(wallet),
      db.doc("ibaSales/test-sale").set(sale),
      db.doc("ibaPayouts/test-paid").set({ status: "PAID", commissionAmount: 100 }),
      db.doc("studentEntitlements/test-student").set({ parentId: "parent", purchaseTransactionId: transactionId }),
    ]);
    const create = { action: "CREATE", transactionId, reason: "Approved synthetic test fixture", amountPaise: 60000 };
    expect((await post({ ...create, operationId: "blocked" }, false)).status).toBe(403);
    expect((await post({ ...create, operationId: "oversized", amountPaise: 100001 })).status).toBe(409);
    const inputs = [{ ...create, operationId: "first" }, { ...create, operationId: "second" }];
    const outcomes = await Promise.all(inputs.map((input) => post(input)));
    expect(outcomes.map((outcome) => outcome.status).sort()).toEqual([200, 409]);
    const index = outcomes.findIndex((outcome) => outcome.status === 200);
    const { id } = await outcomes[index].json();
    expect((await (await post(inputs[index])).json()).id).toBe(id);
    expect((await post({ ...inputs[index], amountPaise: 50000 })).status).toBe(409);
    const pending = await GET(new NextRequest(url, { headers: { authorization: "Bearer finance-test" } }));
    expect((await pending.json()).rows).toHaveLength(1);
    expect((await db.doc(`partialRefundRequests/${id}`).get()).data()).toMatchObject({
      status: "PENDING", studentIds: ["test-student"], commissions: [{ ibaUid: "iba", rateOverride: 20 }],
    });
    expect((await post({ action: "PROCESS", id, reason: "Should fail" })).status).toBe(400);
    expect((await post({ action: "APPROVE", id, reason: "Reviewed only" })).status).toBe(200);
    expect((await post({ action: "REJECT", id, reason: "Already approved" })).status).toBe(409);
    const remaining = await post({ ...create, operationId: "balance", amountPaise: 40000 });
    expect(remaining.status).toBe(200);
    const pendingId = (await remaining.json()).id;
    expect((await post({ action: "REJECT", id: pendingId, reason: "Rejected fixture" })).status).toBe(200);
    expect((await post({ action: "REJECT", id: pendingId, reason: "Rejected fixture" })).status).toBe(200);
    expect((await db.doc(`partialRefundReviewTotals/${transactionId}`).get()).get("reservedPaise")).toBe(60000);
    expect((await db.doc(`adminAuditLogs/partial-refund-review-${id}`).get()).get("status")).toBe("APPROVED");
    expect((await db.doc(`transactions/${transactionId}`).get()).data()).toEqual(purchase);
    expect((await db.doc("wallets/parent").get()).data()).toEqual(wallet);
    expect((await db.doc("ibaSales/test-sale").get()).data()).toEqual(sale);
    expect((await db.doc("ibaPayouts/test-paid").get()).data()).toEqual({ status: "PAID", commissionAmount: 100 });
  }, 30000);
});
