import { it, expect, vi } from "vitest";
import { NextRequest } from "next/server";
import { quizClashCalendar } from "./quizclash-calendar-v12";
import { prepareBilingualQuizReview } from "./quizclash-bilingual-adapter-v1";
import { sweepQuizExpiry } from "./quizclash-expiry";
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
  "authenticates parents and admins through access, scoring, recovery, corrections and final lock",
  async () => {
    const { adminDb: db } = await import("@/firebase/admin-init");
    expect(
      (await import("firebase-admin/app")).getApp().options.projectId,
    ).toBe("demo-vidya-quiz");
    const access = await import("@/app/api/quiz-clash/access/route");
    const play = await import("@/app/api/student/quizclash-v12/route");
    const ledger =
      await import("@/app/api/admin/payments/quizclash-ledger/route");
    const rank =
      await import("@/app/api/admin/quizclash-calendar/ranking/route");
    const history =
      await import("@/app/api/student/quizclash-v12/history/route");
    const standings =
      await import("@/app/api/student/quizclash-v12/ranking/route");
    const object =
      await import("@/app/api/student/quizclash-v12/objection/route");
    const review =
      await import("@/app/api/admin/quizclash-calendar/objections/route");
    const key =
      await import("@/app/api/admin/quizclash-calendar/corrected-key/route");
    const stage =
      await import("@/app/api/admin/quizclash-calendar/correction-stage/route");
    const [parent, foreign, admin, second] = await Promise.all(
      ["parent", "foreign", "manager", "reviewer"].map(login),
    );
    const event = quizClashCalendar(2026)[0],
      eventId = event.id,
      start = Date.parse(event.startsAt),
      end = Date.parse(event.endsAt);
    const mapping = {
      language: "EN" as const,
      revision: "a".repeat(64),
      scopeId: eventId,
      product: "QuizClash" as const,
      approved: true as const,
    };
    const banks = (answer: number) =>
      (["MR", "EN"] as const).map((language) => ({
        language,
        questions: Array.from({ length: 25 }, (_, i) => ({
          id: language + i,
          familyId: "f" + i,
          prompt: "Fixture " + i,
          sourceRef: "demo",
          options: ["a", "b", "c", "d"],
          correctIndex: i === 0 ? answer : 0,
        })),
      }));
    const bank = prepareBilingualQuizReview(
      2026,
      eventId,
      mapping.revision,
      banks(0),
      mapping,
    ).review;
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
      write("quizClashEventsV12/" + eventId, {
        ...event,
        status: "PUBLISHED",
        mediums: ["English"],
        questionRevision: bank.revision,
        approvalId: bank.revision,
        languageMapping: mapping,
      }),
      write("quizClashQuestionApprovalsV12/" + bank.revision, {
        eventId,
        revision: bank.revision,
        status: "APPROVED",
        comparableDifficulty: true,
        comparableLearningOutcomes: true,
        equivalenceApproved: true,
      }),
      write("quizClashPrivateQuestionsV12/" + eventId, {
        ...bank,
        languageMapping: mapping,
      }),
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
        (fn === ledger.POST || fn === ledger.GET
          ? "http://localhost/api/admin/payments/quizclash-ledger?cycle=" +
            event.cycleId +
            "&eventId="
          : "http://localhost/api/admin/quizclash-calendar?eventId=") +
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
      await call(play.POST, foreign, { action: "register" }, 409);
      await call(play.POST, parent, { action: "start" }, 409);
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
      const attempt = (action: string, id = "s", extra = {}, status = 200) =>
        call(play.POST, parent, { action, studentId: id, ...extra }, status);
      await Promise.all([
        attempt("register"),
        attempt("register"),
        attempt("register", "t"),
        attempt("register", "paid"),
      ]);
      clock.mockReturnValue(start + 100);
      const opened = await attempt("start");
      expect(JSON.stringify(opened)).not.toContain("correctIndex");
      await attempt("start", "t");
      await attempt("start", "paid");
      await mode("RESTRICT_ALL");
      for (let i = 0; i < 22; i++)
        await attempt("save", "s", {
          revision: i,
          questionId: "EN" + i,
          optionIndex: 0,
        });
      await attempt("save", "t", {
        revision: 0,
        questionId: "EN1",
        optionIndex: 0,
      });
      clock.mockReturnValue(start + 20000);
      expect((await attempt("submit")).result.score).toBe(22);
      clock.mockReturnValue(end + 1);
      await attempt(
        "save",
        "t",
        { revision: 1, questionId: "EN1", optionIndex: 1 },
        409,
      );
      await Promise.all([
        sweepQuizExpiry(db),
        sweepQuizExpiry(db),
        attempt("submit", "paid"),
      ]);
      expect((await attempt("submit", "t")).result.score).toBe(1);
      expect((await sweepQuizExpiry(db)).finalized).toBe(0);
      expect((await db.collection("quizClashResultsV12").get()).size).toBe(3);
      const preview = await call(rank.POST, admin, { action: "preview" });
      expect(
        preview.prizePreview.awards.map(
          (a: { studentId: string }) => a.studentId,
        ),
      ).toEqual(["s"]);
      const revision = preview.revision;
      await call(rank.POST, admin, { action: "publish", revision });
      const objection = await call(object.POST, parent, { revision });
      await call(review.POST, admin, {
        action: "review",
        id: objection.id,
        revision,
        decision: "CORRECTION_REQUIRED",
      });
      const corrected = await call(key.POST, admin, {
        action: "request",
        banks: banks(1),
      });
      const approve = {
        action: "approve",
        revision: corrected.revision,
        academicAccuracyVerified: true,
        crossMediumEquivalenceVerified: true,
      };
      await call(key.POST, admin, approve, 409);
      await call(key.POST, second, approve);
      await call(stage.POST, second, { revision: corrected.revision });
      const revise = () =>
        call(rank.POST, second, {
          action: "revise",
          revision,
          correctedRevision: corrected.revision,
        });
      const published = await revise();
      expect(published.revision).not.toBe(revision);
      expect((await revise()).revision).toBe(published.revision);
      expect((await call(standings.GET, parent)).ownScore).toBe(21);
      expect((await attempt("submit")).result.score).toBe(21);
      expect(
        (await db.doc("quizClashRankingRevisionsV12/" + revision).get()).get(
          "ranked",
        )[0].score,
      ).toBe(22);
      const final = { action: "finalize", revision: published.revision };
      await call(rank.POST, admin, final, 409);
      clock.mockReturnValue(end + 86400010);
      await Promise.all([
        call(rank.POST, admin, final),
        call(rank.POST, second, final),
      ]);
      expect(
        (await db.doc("quizClashAllocationsV12/" + eventId).get()).get(
          "revision",
        ),
      ).toBe(published.revision);
      const cycle = event.cycleId,
        digest = "c".repeat(64);
      const record = {
        cycle,
        digest,
        kind: "SPONSOR",
        sponsor: "demo",
        paise: 701,
        action: "SUBMIT",
      };
      await call(ledger.POST, parent, record, 403);
      await call(ledger.POST, admin, record);
      await call(ledger.POST, admin, record, 409);
      const verify = { cycle, digest, action: "VERIFY", evidenceChecked: true };
      await call(ledger.POST, admin, verify, 409);
      await call(ledger.POST, second, verify);
      const lock = { cycle, action: "LOCK" };
      await call(ledger.POST, admin, lock, 409);
      const { policy } = await import("./quizclash-prize-policy-v12");
      for (let standard = 5; standard <= 10; standard++) {
        const id = cycle + "-STD" + standard;
        await write("quizClashRankingsV12/" + id, {
          eventId: id,
          status: "FINAL",
          revision: "demo-final",
          ranked: [],
          prizePreview: { policy },
        });
      }
      const locked = await Promise.all([
        call(ledger.POST, admin, lock),
        call(ledger.POST, second, lock),
      ]);
      expect(locked[0]).toEqual(locked[1]);
      expect(locked[0].allocations[0].preview.awards[0].amountPaise).toBe(28);
      expect((await call(ledger.GET, admin)).history).toHaveLength(3);
      await call(
        ledger.POST,
        admin,
        { ...record, digest: "d".repeat(64) },
        409,
      );
      expect((await db.collection("transactions").get()).empty).toBe(true);
      expect((await db.collection("wallets").get()).empty).toBe(true);
    } finally {
      clock.mockRestore();
      await db.terminate();
    }
  },
  120000,
);
