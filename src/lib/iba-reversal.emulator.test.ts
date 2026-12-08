import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { initializeApp, deleteApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";

const enabled = process.env.RUN_PROFILE_RULES_EMULATOR === "1" &&
  process.env.FIRESTORE_EMULATOR_HOST === "127.0.0.1:9081";
const handles = vi.hoisted(() => ({ db: null as Firestore | null }));
vi.mock("@/firebase/admin-init", () => ({ get adminDb() { return handles.db; } }));
vi.mock("@/lib/server-auth", () => ({
  RequestAuthError: class extends Error {},
  verifyRequester: async () => ({ uid: "synthetic-finance" }),
}));
import { POST } from "@/app/api/admin/iba/management/route";

function action(body: object) {
  return POST(new NextRequest("http://localhost/api/admin/iba/management", {
    method: "POST",
    body: JSON.stringify(body),
  }));
}

describe.skipIf(!enabled)("IBA sale reversal transactions", () => {
  const app = initializeApp({ projectId: "demo-iba-reversal" }, "iba-reversal-tests");
  const db = getFirestore(app, "vidyaeducaredatabase");
  beforeAll(() => { handles.db = db; });
  afterAll(async () => { await db.terminate(); await deleteApp(app); });

  it("creates one adjustment from the captured rate under refund contention", async () => {
    const saleId = "captured-reversal-fixture";
    await db.doc(`ibaSales/${saleId}`).set({
      ibaUid: "synthetic-iba", status: "COMPLETED", eligible: true,
      baseAmount: 1000, splitFactor: 0.75, rateOverride: 20,
    });
    const paid = { status: "PAID", saleIds: [saleId], commissionPercentage: 5, commissionAmount: 150 };
    await db.doc("ibaPayouts/captured-paid-fixture").set(paid);
    await db.doc("wallets/synthetic-iba").set({ balance: 900, reservedBalance: 25 });

    const body = { action: "UPDATE_SALE_STATUS", saleId, status: "REFUNDED" };
    expect((await action({ ...body, refundAmount: 50 })).status).toBe(422);
    const responses = await Promise.all([action(body), action(body)]);
    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    const results = await Promise.all(responses.map((response) => response.json()));
    expect(results.filter((result) => result.replayed)).toHaveLength(1);
    expect((await action({ ...body, status: "CANCELLED" })).status).toBe(409);

    const adjustments = await db.collection("ibaPayoutHistory").where("saleId", "==", saleId).get();
    expect(adjustments.size).toBe(1);
    expect(adjustments.docs[0].get("adjustmentAmount")).toBe(-150);
    expect((await db.doc("ibaPayouts/captured-paid-fixture").get()).data()).toEqual(paid);
    expect((await db.doc("wallets/synthetic-iba").get()).data()).toEqual({ balance: 900, reservedBalance: 25 });
  }, 30000);

  it("holds a pending historical payout and rejects its subsequent approval", async () => {
    const saleId = "legacy-reversal-fixture";
    const payoutId = "legacy-pending-fixture";
    await db.doc(`ibaSales/${saleId}`).set({
      ibaUid: "synthetic-iba", status: "COMPLETED", eligible: true,
      baseAmount: 1000, splitFactor: 0.5,
    });
    await db.doc(`ibaPayouts/${payoutId}`).set({ status: "PENDING_REVIEW", saleIds: [saleId] });
    expect((await action({ action: "UPDATE_SALE_STATUS", saleId, status: "REFUNDED" })).status).toBe(200);
    expect((await action({ action: "UPDATE_PAYOUT", payoutId, status: "APPROVED" })).status).toBe(409);
    expect((await db.doc(`ibaPayouts/${payoutId}`).get()).get("status")).toBe("ON_HOLD");
  });
});
