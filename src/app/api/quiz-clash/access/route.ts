import { activeParent } from "@/lib/quiz-clash-access-policy";
import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/firebase/admin-init";
import { FieldValue } from "firebase-admin/firestore";
import { accessRecord } from "@/lib/quiz-clash-access-policy";

export const dynamic = "force-dynamic";
const config = adminDb.collection("quizClashAccessConfig").doc("policy");
const approvals = adminDb.collection("quizClashAccessApprovals");
const history = adminDb.collection("quizClashAccessHistory");
const modes = ["ALLOW_ALL", "RESTRICT_ALL", "SELECTED_STUDENTS"];
const validId = (v: unknown): v is string =>
  typeof v === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(v);
const reply = (data: unknown, status = 200) =>
  NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
async function authenticate(request: NextRequest) {
  const token = request.headers.get("authorization");
  if (!token?.startsWith("Bearer ")) return null;
  try {
    return await adminAuth.verifyIdToken(token.slice(7), true);
  } catch {
    return null;
  }
}
function authorized(data: FirebaseFirestore.DocumentData | undefined) {
  return (
    data?.status === "Active" && ["Head Admin", "Sub-admin"].includes(data.role)
  );
}
export async function GET(request: NextRequest) {
  const user = await authenticate(request);
  if (!user) return reply({ error: "Unauthorized" }, 401);
  try {
    if (request.nextUrl.searchParams.has("manage")) {
      if (
        !authorized(
          (await adminDb.collection("admins").doc(user.uid).get()).data(),
        )
      )
        return reply({ error: "Forbidden" }, 403);
      const [settings, students, log] = await Promise.all([
        config.get(),
        adminDb.collection("students").get(),
        history.orderBy("createdAt", "desc").limit(100).get(),
      ]);
      const now = Date.now(),
        mode = settings.get("mode");
      const rows = [];
      for (let i = 0; i < students.size; i += 100) {
        const group = students.docs.slice(i, i + 100);
        const grants = await adminDb.getAll(
          ...group.map((d) => approvals.doc(d.id)),
        );
        for (const [j, d] of group.entries()) {
          const s = d.data(),
            a = grants[j].data();
          rows.push({
            id: d.id,
            name: String(s.name || ""),
            standard: String(s.academic?.standard || ""),
            medium: String(s.academic?.language || ""),
            ...accessRecord(d.id, s, mode, a, now),
            approval:
              a?.active === true
                ? a.expiresAtMs === null || a.expiresAtMs > now
                  ? "Approved"
                  : "Expired"
                : a
                  ? "Revoked"
                  : "None",
            expires: a?.expiresAtMs ?? null,
          });
        }
      }
      return reply({
        mode: modes.includes(mode) ? mode : "RESTRICT_ALL",
        rows,
        history: log.docs.map((d) => {
          const {
            action,
            studentIds,
            mode,
            adminUid,
            createdAt,
            reason,
            expiresAtMs,
          } = d.data();
          return {
            action,
            studentIds,
            mode,
            adminUid,
            at: createdAt.toMillis(),
            reason,
            expiresAtMs,
          };
        }),
      });
    }
    const id = request.nextUrl.searchParams.get("studentId");
    if (!validId(id)) return reply({ error: "Invalid student ID" }, 400);
    const result = await adminDb.runTransaction(async (tx) => {
      const parent = (
        await tx.get(adminDb.collection("users").doc(user.uid))
      ).data();
      const student = (
        await tx.get(adminDb.collection("students").doc(id))
      ).data();
      if (!student || !activeParent(parent) || student.parentId !== user.uid)
        return null;
      const policy = (await tx.get(config)).data();
      const approval = (await tx.get(approvals.doc(id))).data();
      return accessRecord(id, student, policy?.mode, approval, Date.now())
        .decision;
    });
    return result === null
      ? reply({ error: "Student not found" }, 404)
      : reply({
          decision: result,
          registrationEnabled: false,
          publicationEnabled: false,
        });
  } catch {
    return reply({ error: "Eligibility unavailable" }, 503);
  }
}
export async function POST(request: NextRequest) {
  const user = await authenticate(request);
  if (!user) return reply({ error: "Unauthorized" }, 401);
  try {
    const body = await request.json();
    const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
    if (!reason || reason.length > 500)
      return reply({ error: "Valid reason required" }, 400);
    const action = body.action;
    const ids: string[] = action === "MODE" ? [] : body.studentIds;
    if (
      action === "MODE"
        ? !modes.includes(body.mode)
        : !["GRANT", "REVOKE"].includes(action) ||
          !Array.isArray(ids) ||
          !ids.length ||
          ids.length > 100 ||
          !ids.every(validId) ||
          new Set(ids).size !== ids.length
    )
      return reply({ error: "Invalid access update" }, 400);
    const expiry = action === "GRANT" ? (body.expiresAtMs ?? null) : null;
    if (
      expiry !== null &&
      (typeof expiry !== "number" ||
        !Number.isSafeInteger(expiry) ||
        expiry > 8640000000000000 ||
        expiry <= Date.now())
    )
      return reply({ error: "Invalid expiry" }, 400);
    const outcome = await adminDb.runTransaction(async (tx) => {
      const admin = await tx.get(adminDb.collection("admins").doc(user.uid));
      if (!authorized(admin.data())) return 403;
      const old =
        action === "MODE"
          ? [(await tx.get(config)).data() || null]
          : await Promise.all(
              ids.map(
                async (id) => (await tx.get(approvals.doc(id))).data() || null,
              ),
            );
      if (action !== "MODE") {
        const students = await Promise.all(
          ids.map((id) => tx.get(adminDb.collection("students").doc(id))),
        );
        if (students.some((s) => !s.exists)) return 404;
      }
      const stamp = FieldValue.serverTimestamp();
      if (action === "MODE")
        tx.set(config, {
          mode: body.mode,
          updatedBy: user.uid,
          updatedAt: stamp,
        });
      else
        ids.forEach((id) =>
          tx.set(approvals.doc(id), {
            studentId: id,
            active: action === "GRANT",
            expiresAtMs: expiry,
            updatedBy: user.uid,
            updatedAt: stamp,
          }),
        );
      tx.create(history.doc(), {
        action,
        studentIds: ids,
        mode: action === "MODE" ? body.mode : null,
        expiresAtMs: expiry,
        reason,
        adminUid: user.uid,
        createdAt: stamp,
        previous: old,
      });
      return 200;
    });
    return outcome === 200
      ? reply({ ok: true })
      : reply(
          { error: outcome === 403 ? "Forbidden" : "Student not found" },
          outcome,
        );
  } catch {
    return reply({ error: "Access update failed" }, 500);
  }
}
