import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/firebase/admin-init";
import { verifyRequester, RequestAuthError } from "@/lib/server-auth";
import {
  cycleEvents,
  LedgerError,
  reconcileCycle,
  type Contribution,
} from "@/lib/quizclash-ledger";
export const dynamic = "force-dynamic";
const reply = (body: unknown, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
async function handle(request: NextRequest, read: boolean) {
  try {
    const actor = await verifyRequester(request, true, true);
    if (!actor.permissions.includes("payments"))
      return reply({ error: "Finance access required" }, 403);
    const b = read
      ? { cycle: request.nextUrl.searchParams.get("cycle"), action: "REPORT" }
      : await request.json();
    const events = cycleEvents(b.cycle);
    const reason = typeof b.reason === "string" ? b.reason.trim() : "";
    if (
      !read &&
      (!reason ||
        reason.length > 500 ||
        !["SUBMIT", "VERIFY", "REJECT", "LOCK"].includes(b.action))
    )
      return reply({ error: "Action and reason required" }, 400);
    const entries = adminDb.collection("quizClashContributionReportsV12"),
      audit = adminDb.collection("quizClashLedgerAuditV12"),
      lock = adminDb.collection("quizClashCycleReportsV12").doc(b.cycle);
    const data = await adminDb.runTransaction(async (tx) => {
      const frozen = (await tx.get(lock)).data();
      if (frozen && !read) {
        if (b.action === "LOCK") return frozen;
        throw new LedgerError("Report already locked");
      }
      const records = (
        await tx.get(entries.where("cycle", "==", b.cycle).limit(501))
      ).docs.map((d) => d.data() as Contribution);
      if (records.length > 500)
        throw new LedgerError("Cycle requires manual reconciliation");
      const now = Date.now(),
        stamp = {
          cycle: b.cycle,
          reason,
          action: b.action,
          actor: actor.uid,
          at: now,
        };
      if (read || b.action === "LOCK") {
        const rankings = frozen
          ? []
          : await tx.getAll(
              ...events.map((e) =>
                adminDb.collection("quizClashRankingsV12").doc(e.id),
              ),
            );
        const report =
          frozen ??
          reconcileCycle(
            b.cycle,
            records,
            rankings.map(
              (d) => d.data() as Parameters<typeof reconcileCycle>[2][number],
            ),
          );
        if (read) {
          const logs = await tx.get(audit.where("cycle", "==", b.cycle));
          return {
            report,
            records,
            history: logs.docs.map((d) => d.data()).sort((a, b) => b.at - a.at),
          };
        }
        if (!report.canLock || !report.evidence.length)
          throw new LedgerError(
            "Verified evidence, all final rankings and resolved prize ties required",
          );
        const snapshot = { ...report, lockedAt: now, lockedBy: actor.uid };
        tx.create(lock, snapshot);
        tx.create(audit.doc(), stamp);
        return snapshot;
      }
      if (typeof b.digest !== "string" || !/^[a-f0-9]{64}$/.test(b.digest))
        throw new LedgerError("Expected SHA-256 of unique source evidence");
      const ref = entries.doc(b.digest),
        prior = (await tx.get(ref)).data();
      if (b.action === "SUBMIT") {
        if (prior || records.length >= 500)
          throw new LedgerError("Duplicate evidence or full cycle");
        if (
          !Number.isSafeInteger(b.paise) ||
          b.paise < 1 ||
          b.paise > Math.floor(Number.MAX_SAFE_INTEGER / 500) ||
          !["SPONSOR", "CARRY"].includes(b.kind)
        )
          throw new LedgerError("Invalid amount or record type");
        const carry = b.kind === "CARRY";
        if (
          carry
            ? !Number.isInteger(b.standard) || b.standard < 4 || b.standard > 10
            : typeof b.sponsor !== "string" || !/^[\w-]{1,64}$/.test(b.sponsor)
        )
          throw new LedgerError("Invalid standard or sponsor reference");
        const record: Contribution = {
          cycle: b.cycle,
          digest: b.digest,
          kind: b.kind,
          paise: b.paise,
          sponsor: carry ? "" : b.sponsor,
          standard: carry ? b.standard : 0,
          status: "PENDING",
          submittedBy: actor.uid,
          submittedAt: now,
        };
        tx.create(ref, record);
      } else {
        if (
          !prior ||
          prior.cycle !== b.cycle ||
          prior.status !== "PENDING" ||
          prior.submittedBy === actor.uid
        )
          throw new LedgerError(
            "Independent reviewer and pending evidence required",
          );
        if (b.action === "VERIFY" && b.evidenceChecked !== true)
          throw new LedgerError("Evidence attestation required");
        tx.update(ref, {
          status: b.action === "VERIFY" ? "VERIFIED" : "REJECTED",
          verifiedBy: actor.uid,
          reviewedAt: now,
        });
      }
      tx.create(audit.doc(), { ...stamp, digest: b.digest });
      return { ok: true, cashSettlementEnabled: false };
    });
    return reply(data);
  } catch (e) {
    return reply(
      {
        error:
          e instanceof LedgerError ? e.message : "Ledger request unavailable",
      },
      e instanceof RequestAuthError
        ? e.status
        : e instanceof LedgerError
          ? 409
          : 503,
    );
  }
}
export function GET(req: NextRequest) {
  return handle(req, true);
}
export function POST(req: NextRequest) {
  return handle(req, false);
}
