// Run only inside the isolated Firebase CLI emulators after next build.
const assert = require("node:assert/strict");
const { createServer } = require("node:http");
const { once } = require("node:events");
const { initializeApp, deleteApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { randomUUID } = require("node:crypto");
const next = require("next");
const projectId = "demo-vidya-quiz";
async function main() {
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, "127.0.0.1:9082");
  assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, "127.0.0.1:9099");
  assert.equal(process.env.GCLOUD_PROJECT, projectId);
  const app = initializeApp({ projectId });
  const db = getFirestore(app, "vidyaeducaredatabase");
  const web = next({ dev: false, hostname: "127.0.0.1" });
  await web.prepare();
  const server = createServer(web.getRequestHandler());
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const origin = "http://127.0.0.1:" + server.address().port;
    async function identity() {
      const body = JSON.stringify({
        email: randomUUID() + "@example.invalid",
        password: randomUUID(),
        returnSecureToken: true,
      });
      let actor;
      for (const method of ["signUp", "signInWithPassword"]) {
        const res = await fetch(
          "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:" +
            method +
            "?key=demo",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body,
          },
        );
        assert.equal(res.status, 200);
        actor = await res.json();
      }
      return actor;
    }
    const [admin, parent, other] = await Promise.all([
      identity(),
      identity(),
      identity(),
    ]);
    const studentId = randomUUID();
    await Promise.all([
      db
        .doc("admins/" + admin.localId)
        .set({ role: "Head Admin", status: "Active" }),
      ...[parent, other].map((a) =>
        db.doc("users/" + a.localId).set({ status: "Active" }),
      ),
      db
        .doc("students/" + studentId)
        .set({
          name: "HTTP fixture",
          parentId: parent.localId,
          academic: { board: "SSC", language: "English", standard: "4th" },
        }),
    ]);
    const access = "/api/quiz-clash/access";
    async function request(path, actor, status, body) {
      const res = await fetch(origin + path, {
        method: body ? "POST" : "GET",
        headers: {
          ...(actor ? { authorization: "Bearer " + actor.idToken } : {}),
          "Content-Type": "application/json",
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      assert.equal(res.status, status, path + " HTTP " + res.status);
      return res.json();
    }
    const check = access + "?studentId=" + studentId;
    await request(check, null, 401);
    await request(check, other, 404);
    const change = {
      action: "MODE",
      mode: "SELECTED_STUDENTS",
      reason: "HTTP acceptance",
    };
    await request(access, parent, 403, change);
    await request(access, admin, 200, change);
    assert.equal(
      (await request(check, parent, 200)).decision,
      "APPROVAL_REQUIRED",
    );
    await request(access, admin, 200, {
      ...change,
      action: "GRANT",
      studentIds: [studentId],
    });
    assert.equal((await request(check, parent, 200)).decision, "ELIGIBLE");
    const dashboard = await request(access + "?manage=1", admin, 200);
    assert.ok(
      dashboard.rows.some(
        (row) => row.id === studentId && row.decision === "ELIGIBLE",
      ),
    );
    await request(
      "/api/student/quizclash-v12/history?studentId=" + studentId,
      parent,
      200,
    );
    await request(
      "/api/student/quizclash-v12/history?studentId=" + studentId,
      other,
      404,
    );
    const held = await fetch(origin + "/api/internal/quizclash-expiry", {
      method: "POST",
    });
    assert.equal(held.status, 404);
    console.log(
      "PASS built Next HTTP, emulator password sign-in, admin grant, access, history, role and ownership denial, scheduler hold",
    );
  } finally {
    server.closeAllConnections();
    server.close();
    await web.close();
    await db.terminate();
    await deleteApp(app);
  }
}
main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
