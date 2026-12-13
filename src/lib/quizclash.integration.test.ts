import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const state = vi.hoisted(() => ({
  documents: new Map<string, any>(),
  sequence: 0,
  queue: Promise.resolve(),
  allowed: true,
}));
vi.mock("@/firebase/admin-init", () => {
  const ref = (path: string): any => ({
    path,
    get: async () => ({ data: () => state.documents.get(path) }),
    id: path.split("/").pop(),
  });
  const db = {
    collection: (name: string) => ({
      collection: name,
      doc: (id?: string) => ref(`${name}/${id || `auto${++state.sequence}`}`),
      where: (field: string, op: string, value: unknown) => ({
        collection: name,
        field,
        value,
      }),
    }),
    runTransaction: async (callback: any) => {
      const previous = state.queue;
      let release!: () => void;
      state.queue = new Promise((resolve) => {
        release = resolve;
      });
      await previous;
      const staged = new Map(state.documents);
      const snapshot = (path: string, data: any) => ({
        id: path.split("/").pop(),
        exists: data !== undefined,
        data: () => data,
      });
      try {
        const result = await callback({
          get: async (target: any) =>
            target.collection
              ? {
                  docs: [...staged.entries()]
                    .filter(
                      ([path, data]) =>
                        path.startsWith(target.collection + "/") &&
                        (!target.field || data[target.field] === target.value),
                    )
                    .map(([path, data]) => snapshot(path, data)),
                }
              : snapshot(target.path, staged.get(target.path)),
          set: (target: any, data: any, options: any) =>
            staged.set(
              target.path,
              options?.merge ? { ...staged.get(target.path), ...data } : data,
            ),
          update: (target: any, data: any) =>
            staged.set(target.path, { ...staged.get(target.path), ...data }),
          create: (target: any, data: any) => {
            if (staged.has(target.path)) throw new Error("Already exists");
            staged.set(target.path, data);
          },
        });
        state.documents = staged;
        return result;
      } finally {
        release();
      }
    },
  };
  return {
    adminDb: db,
    adminAuth: { verifyIdToken: vi.fn(async () => ({ uid: "actor" })) },
  };
});
import { POST } from "@/app/api/student/quizclash-v12/route";
import { POST as manage } from "@/app/api/quiz-clash/access/route";
import { quizClashCalendar } from "./quizclash-calendar-v12";
import { MEDIA, prepareQuestionReview } from "./quizclash-question-review-v12";
import { accessRecord } from "./quiz-clash-access-policy";
import { afterEach } from "vitest";
const event = quizClashCalendar(2026)[0];
const start = Date.parse(event.startsAt);
const mapping = { language: "EN", revision: "a".repeat(64) };
const bank = prepareQuestionReview(
  2026,
  event.id,
  mapping.revision,
  MEDIA.map((medium) => ({
    medium,
    questions: Array.from({ length: 25 }, (_, i) => ({
      id: "q" + i,
      familyId: "f" + i,
      prompt: "Demo " + i,
      sourceRef: "demo",
      options: ["A", "B"],
      correctIndex: 0,
    })),
  })),
);
const request = (body: object) =>
  new NextRequest("https://example.test/api/student/quizclash-v12", {
    method: "POST",
    headers: { authorization: "Bearer demo" },
    body: JSON.stringify(body),
  });
const run = (action: string, extra = {}) =>
  POST(request({ action, eventId: event.id, studentId: "s", ...extra }));
const change = (action: string) =>
  manage(request({ action, studentIds: ["s", "t"], reason: "demo" }));
const docs = () => state.documents;
beforeEach(() => {
  state.documents.clear();
  docs().set("users/actor", { status: "Active" });
  vi.spyOn(Date, "now").mockReturnValue(start - 1000);
  docs().set("students/s", {
    parentId: "actor",
    academic: { board: "SSC", standard: "4th", language: "English" },
  });
  docs().set("students/t", { parentId: "other" });
  docs().set("quizClashEventsV12/" + event.id, {
    ...event,
    status: "PUBLISHED",
    mediums: MEDIA,
    languageMapping: mapping,
    questionRevision: bank.revision,
  });
  docs().set("quizClashPrivateQuestionsV12/" + event.id, {
    ...bank,
    languageMapping: mapping,
  });
  docs().set("quizClashAccessConfig/policy", { mode: "ALLOW_ALL" });
});
afterEach(() => {
  vi.restoreAllMocks();
});
it("denies direct start, foreign ownership and restricted registration", async () => {
  expect((await run("start")).status).toBe(409);
  expect((await run("register", { studentId: "t" })).status).toBe(409);
  docs().delete("quizClashAccessConfig/policy");
  expect((await run("register")).status).toBe(409);
});
it("requires active admin and audits bulk grants and revocations", async () => {
  expect((await change("GRANT")).status).toBe(403);
  docs().set("admins/actor", { status: "Active", role: "Head Admin" });
  for (const action of ["GRANT", "REVOKE"]) {
    expect((await change(action)).status).toBe(200);
    for (const id of ["s", "t"])
      expect(docs().get("quizClashAccessApprovals/" + id).active).toBe(
        action === "GRANT",
      );
  }
  expect(
    [...docs().keys()].filter((x) => x.startsWith("quizClashAccessHistory/")),
  ).toHaveLength(2);
});
it("serializes registration, rechecks starts, snapshots access and prevents replay", async () => {
  const registrations = await Promise.all([run("register"), run("register")]);
  expect(registrations.map((x) => x.status)).toEqual([200, 200]);
  expect(
    [...docs().keys()].filter((x) => x.startsWith("quizClashAttempts")),
  ).toHaveLength(1);
  vi.mocked(Date.now).mockReturnValue(start + 100);
  const key = "quizClashAccessConfig/policy";
  docs().delete(key);
  expect((await run("start")).status).toBe(409);
  docs().set(key, { mode: "ALLOW_ALL" });
  const response = await run("start");
  expect(response.status).toBe(200);
  expect(await response.text()).not.toContain("correctIndex");
  docs().delete(key);
  const answer = { revision: 0, questionId: "q0", optionIndex: 0 };
  expect((await run("save", answer)).ok).toBe(true);
  expect((await run("save", answer)).status).toBe(409);
  const results = await Promise.all([run("submit"), run("submit")]);
  for (const res of results) expect((await res.json()).result.score).toBe(1);
  expect(
    [...docs().keys()].filter((x) => x.startsWith("quizClashResults")),
  ).toHaveLength(1);
});
it.each([-1, 0, 100])("enforces paid expiry %s", (offset) => {
  const mockTestEntitlement = {
    status: "ACTIVE",
    accessType: "PAID_SUBSCRIPTION",
    verifiedPaid: true,
    startsAt: new Date(start - 10).toISOString(),
    expiresAt: new Date(start + offset).toISOString(),
  };
  expect(
    accessRecord("s", { mockTestEntitlement }, null, undefined, start)
      .decision === "ELIGIBLE",
  ).toBe(offset > 0);
});
it("blocks an inactive parent before registration", async () => {
  docs().set("users/actor", { status: "Inactive" });
  expect((await run("register")).status).toBe(409);
});
