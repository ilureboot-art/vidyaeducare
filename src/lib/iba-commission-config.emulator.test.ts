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
  verifyRequester: async (request: NextRequest) => ({
    uid: "synthetic-admin",
    permissions: request.headers.get("authorization") === "Bearer test-config" ? ["configuration"] : ["payments"],
  }),
}));
import { POST } from "@/app/api/admin/iba/commission/route";

function save(body: object, token = "test-config") {
  return POST(new NextRequest("http://localhost/api/admin/iba/commission", {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  }));
}

describe.skipIf(!enabled)("IBA commission configuration transactions", () => {
  const app = initializeApp({ projectId: "demo-iba-config" }, "iba-commission-config");
  const db = getFirestore(app, "vidyaeducaredatabase");
  beforeAll(() => { handles.db = db; });
  afterAll(async () => { await db.terminate(); await deleteApp(app); });

  it("validates, deduplicates and audits default changes", async () => {
    await db.doc("configs/store").set({ ibaCommissionRate: 10, unrelated: "preserved" });
    const operationId = "1f7cc023-2143-4237-a56f-18c957d859ab";
    const valid = { operationId, paidRate: 12, freeRate: 5, primaryShare: 70 };
    expect((await save(valid, "finance-only")).status).toBe(403);
    for (const primaryShare of [-1, 101, null, "70"]) {
      expect((await save({ ...valid, primaryShare })).status).toBe(400);
    }
    expect((await db.doc(`ibaCommissionConfigHistory/${operationId}`).get()).exists).toBe(false);
    expect((await save(valid)).status).toBe(200);
    expect((await save(valid)).status).toBe(200);
    expect((await save({ ...valid, primaryShare: 50 })).status).toBe(409);
    expect((await db.doc("configs/store").get()).data()).toMatchObject({
      ibaCommissionRate: 12, ibaPrimarySplitPercentage: 70, unrelated: "preserved",
    });
    expect((await db.doc(`ibaCommissionConfigHistory/${operationId}`).get()).data()).toMatchObject({
      adminId: "synthetic-admin", operationId, target: "configs/store",
      previous: { ibaCommissionRate: 10 }, next: { ibaCommissionRate: 12, ibaPrimarySplitPercentage: 70 },
    });
  });

  it("distinguishes zero rate from resetting to default", async () => {
    const ibaUid = "synthetic-iba";
    const target = db.doc(`users/${ibaUid}`);
    await target.set({ commission_rate: 14 });
    expect((await save({ operationId: "1f7cc023-2143-4237-a56f-18c957d859ac", ibaUid, rate: 0 })).status).toBe(200);
    expect((await target.get()).get("commission_rate")).toBe(0);
    expect((await save({ operationId: "1f7cc023-2143-4237-a56f-18c957d859ad", ibaUid, rate: null })).status).toBe(200);
    expect((await target.get()).get("commission_rate")).toBeUndefined();
  });
});
