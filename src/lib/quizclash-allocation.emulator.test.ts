import { it, vi, expect } from "vitest";
import { initializeApp, deleteApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { NextRequest } from "next/server";
import { quizClashCalendar } from "./quizclash-calendar-v12";
const context = vi.hoisted(() => ({ db: null as Firestore | null }));
vi.mock("@/firebase/admin-init", () => ({
  get adminDb() {
    return context.db;
  },
  adminAuth: { verifyIdToken: async () => ({ uid: "qc-admin" }) },
}));
import { POST } from "@/app/api/admin/quizclash-calendar/ranking/route";
const enabled =
  process.env.RUN_PROFILE_RULES_EMULATOR === "1" &&
  process.env.FIRESTORE_EMULATOR_HOST === "127.0.0.1:9081";
it.skipIf(!enabled)(
  "locks one allocation on concurrent finalization and preserves historical awards",
  async () => {
    const app = initializeApp(
      { projectId: "demo-vidya-profile-rules" },
      "qc-test",
    );
    const db = (context.db = getFirestore(app));
    try {
      const event = quizClashCalendar(2021)[0],
        eventId = event.id,
        revision = "b".repeat(64);
      const ranking = db.doc("quizClashRankingsV12/" + eventId);
      const allocation = db.doc("quizClashAllocationsV12/" + eventId);
      await Promise.all([
        db.doc("admins/qc-admin").set({ status: "Active", role: "Head Admin" }),
        db
          .doc("quizClashEventsV12/" + eventId)
          .set({
            ...event,
            status: "PUBLISHED",
            questionRevision: revision,
            approvalId: revision,
          }),
        db
          .doc("quizClashQuestionApprovalsV12/" + revision)
          .set({
            eventId,
            revision,
            status: "APPROVED",
            equivalenceApproved: true,
            comparableDifficulty: true,
            comparableLearningOutcomes: true,
          }),
      ]);
      const call = async (action: string, rev?: string) =>
        POST(
          new NextRequest(
            "https://example.test/api/admin/quizclash-calendar/ranking",
            {
              method: "POST",
              headers: { authorization: "Bearer demo" },
              body: JSON.stringify({ action, eventId, revision: rev }),
            },
          ),
        );
      const preview = await (await call("preview")).json();
      expect(preview.status).toBe("PREVIEW");
      expect((await call("publish", preview.revision)).status).toBe(200);
      const provisionalAtMs = Date.parse(event.endsAt) + 1000;
      await ranking.update({
        provisionalAtMs,
        objectionClosesAtMs: provisionalAtMs + 86400000,
      });
      const outcomes = await Promise.all([
        call("finalize", preview.revision),
        call("finalize", preview.revision),
      ]);
      expect(outcomes.map((r) => r.status)).toEqual([200, 200]);
      const record = await allocation.get();
      expect(record.data()).toMatchObject({
        poolPaise: 0,
        cashSettlementEnabled: false,
        policy: { version: "QC-12.1" },
      });
      await ranking.set({
        status: "FINAL",
        revision: "historic",
        awards: [{ rank: 7, amountPaise: 100 }],
      });
      expect(await (await call("finalize", preview.revision)).json()).toEqual(
        (await ranking.get()).data(),
      );
      expect(
        (await allocation.get()).updateTime?.isEqual(record.updateTime!),
      ).toBe(true);
    } finally {
      await db.terminate();
      await deleteApp(app);
    }
  },
  30000,
);
