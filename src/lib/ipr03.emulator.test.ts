import { it, expect, vi } from "vitest";
import { NextRequest } from "next/server";
const enabled =
  process.env.FIRESTORE_EMULATOR_HOST === "127.0.0.1:9082" &&
  process.env.FIREBASE_AUTH_EMULATOR_HOST === "127.0.0.1:9099" &&
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID === "demo-vidya-quiz";
async function login(name: string) {
  const body = {
    email: name + "@demo.invalid",
    password: crypto.randomUUID(),
    returnSecureToken: true,
  };
  async function auth(action: string) {
    const res = await fetch(
      "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:" +
        action +
        "?key=demo",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    );
    expect(res.status).toBe(200);
    return res.json();
  }
  await auth("signUp");
  return auth("signInWithPassword");
}
it.skipIf(!enabled)(
  "enforces family history, role checks, audited access and registration hold",
  async () => {
    const { adminDb: db } = await import("@/firebase/admin-init");
    expect(
      (await import("firebase-admin/app")).getApp().options.projectId,
    ).toBe("demo-vidya-quiz");
    const access = await import("@/app/api/quiz-clash/access/route");
    const play = await import("@/app/api/student/quizclash-v12/route");
    const history =
      await import("@/app/api/student/quizclash-v12/history/route");
    const [parent, foreign, admin, second] = await Promise.all(
      ["parent", "foreign", "manager", "reviewer"].map(login),
    );
    const start = Date.now() + 50000,
      end = start + 900000,
      eventId = "held";
    const write = (path: string, data: object) => db.doc(path).set(data);
    const student = {
      parentId: parent.localId,
      academic: { board: "SSC", standard: "4th", language: "English" },
    };
    const entitlement = {
      status: "ACTIVE",
      accessType: "PAID_SUBSCRIPTION",
      verifiedPaid: true,
      startsAt: new Date(start - 100000).toISOString(),
      expiresAt: new Date(end).toISOString(),
    };
    await Promise.all([
      ...[parent, foreign].map((p) =>
        write("users/" + p.localId, { status: "Active" }),
      ),
      ...[admin, second].map((p) =>
        write("admins/" + p.localId, { role: "Head Admin", status: "Active" }),
      ),
      write("students/s", student),
      write("students/t", student),
      write("students/paid", { ...student, mockTestEntitlement: entitlement }),
      write("quizClashResults/old", {
        studentId: "s",
        userId: parent.localId,
        tournamentId: "legacy",
        score: 12,
      }),
      write("quizClashResults/foreign", {
        studentId: "s",
        userId: foreign.localId,
        tournamentId: "private",
        score: 14,
      }),
    ]);
    const clock = vi.spyOn(Date, "now").mockReturnValue(start - 50000);
    type Handler = (r: NextRequest) => Promise<Response>;
    async function call(
      fn: Handler,
      user: { idToken: string },
      body?: object,
      status = 200,
      studentId = "s",
    ) {
      const req = new NextRequest(
        "http://localhost/api/test?eventId=" +
          eventId +
          "&studentId=" +
          studentId,
        {
          headers: { authorization: "Bearer " + user.idToken },
          method: body ? "POST" : "GET",
          body: body
            ? JSON.stringify({
                eventId,
                studentId,
                reason: "Demo review",
                ...body,
              })
            : undefined,
        },
      );
      const res = await fn(req),
        data = await res.json();
      expect(res.status, JSON.stringify([body, data.error])).toBe(status);
      return data;
    }
    try {
      const mode = (mode: string) =>
        call(access.POST, admin, { action: "MODE", mode });
      const decide = async (id = "s") =>
        (await call(access.GET, parent, undefined, 200, id)).decision;
      expect(await decide()).toBe("ACCESS_RESTRICTED");
      expect(await decide("paid")).toBe("ELIGIBLE");
      await call(
        access.POST,
        parent,
        { action: "MODE", mode: "ALLOW_ALL" },
        403,
      );
      await call(play.POST, foreign, { action: "register" }, 404);
      await call(play.POST, parent, { action: "start" }, 423);
      await call(history.GET, foreign, undefined, 404);
      expect((await call(history.GET, parent)).rows).toHaveLength(1);
      await mode("ALLOW_ALL");
      expect(await decide()).toBe("ELIGIBLE");
      await mode("RESTRICT_ALL");
      expect(await decide()).toBe("ACCESS_RESTRICTED");
      await mode("SELECTED_STUDENTS");
      await call(access.POST, admin, {
        action: "GRANT",
        studentIds: ["s"],
        expiresAtMs: start - 40000,
      });
      expect(await decide()).toBe("ELIGIBLE");
      clock.mockReturnValue(start - 30000);
      expect(await decide()).toBe("APPROVAL_EXPIRED");
      const bulk = (action: string) =>
        call(access.POST, admin, { action, studentIds: ["s", "t"] });
      await bulk("GRANT");
      expect(await decide("t")).toBe("ELIGIBLE");
      await bulk("REVOKE");
      expect(await decide()).toBe("APPROVAL_REQUIRED");
      await bulk("GRANT");
      await call(play.POST, parent, { action: "register" }, 423);
      await call(history.GET, admin, undefined, 404);
      expect(
        (await call(history.GET, admin, undefined, 200, "s&review=1")).rows,
      ).toHaveLength(1);
      await call(history.GET, foreign, undefined, 404, "s&review=1");
      await write("admins/" + second.localId, {
        status: "Active",
        role: "Finance Admin",
      });
      await call(history.GET, second, undefined, 404, "s&review=1");
      await call(
        access.POST,
        second,
        { action: "MODE", mode: "ALLOW_ALL" },
        403,
      );
      await call(
        access.POST,
        admin,
        { action: "GRANT", studentIds: ["s", "s"] },
        400,
      );
      await call(
        access.POST,
        admin,
        { action: "MODE", mode: "ALLOW_ALL", reason: "" },
        400,
      );
      await call(history.GET, { idToken: "invalid" }, undefined, 401);
      expect(
        (await db.collection("quizClashAccessHistory").get()).size,
      ).toBeGreaterThanOrEqual(6);
    } finally {
      clock.mockRestore();
    }
  },
  60000,
);
