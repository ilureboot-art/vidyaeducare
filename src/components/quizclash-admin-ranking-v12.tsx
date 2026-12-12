"use client";
import { useState, useRef } from "react";
import {
  cyclePreview,
  previewQuizClashPrizes,
  policy,
} from "@/lib/quizclash-prize-policy-v12";
type Snapshot = {
  prizePreview?: { status: string; policy: { version: string } };
  eventId: string;
  revision: string;
  status: string;
  registeredCount: number;
  finalizedCount: number;
  ranked: {
    studentId: string;
    medium: string;
    score: number;
    durationMs: number;
    rank: number;
  }[];
};
export function QuizClashAdminRankingV12({
  getToken,
}: {
  getToken: () => Promise<string>;
}) {
  const [event, E] = useState(""),
    [snapshot, S] = useState<Snapshot | null>(null),
    [busy, B] = useState(false),
    [error, J] = useState("");
  const [objections, setObjections] = useState<
      {
        id: string;
        studentId: string;
        reason: string;
        status: string;
        reviewReason?: string;
      }[]
    >([]),
    [reason, setReason] = useState("");
  const [correctedRevision, setCorrectedRevision] = useState(""),
    [correctionStatus, setCorrectionStatus] = useState("");
  const lock = useRef(false);
  async function review(id?: string, decision?: string) {
    if (lock.current) return;
    lock.current = true;
    B(true);
    J("");
    try {
      const token = await getToken();
      const call = async (body: object) => {
        const r = await fetch("/api/admin/quizclash-calendar/objections", {
          method: "POST",
          headers: {
            Authorization: "Bearer " + token,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            eventId: event,
            revision: snapshot?.revision,
            ...body,
          }),
          cache: "no-store",
        });
        const d = await r.json();
        if (!r.ok) throw Error(d.error || "Review failed");
        return d;
      };
      if (id) {
        await call({ action: "review", id, decision, reason });
        setReason("");
      }
      setObjections((await call({ action: "list" })).objections);
    } catch (e) {
      J(e instanceof Error ? e.message : "Review failed");
    } finally {
      lock.current = false;
      B(false);
    }
  }
  async function stageCorrection(action: "stage" | "revise") {
    if (
      lock.current ||
      !snapshot ||
      snapshot.status !== "PROVISIONAL" ||
      !/^[a-f0-9]{64}$/.test(correctedRevision)
    )
      return;
    lock.current = true;
    B(true);
    J("");
    try {
      const r = await fetch(
        "/api/admin/quizclash-calendar/" +
          (action === "stage" ? "correction-stage" : "ranking"),
        {
          method: "POST",
          headers: {
            Authorization: "Bearer " + (await getToken()),
            "Content-Type": "application/json",
          },
          cache: "no-store",
          body: JSON.stringify(
            action === "stage"
              ? { eventId: event, revision: correctedRevision }
              : {
                  eventId: event,
                  action: "revise",
                  revision: snapshot.revision,
                  correctedRevision,
                },
          ),
        },
      );
      const d = await r.json();
      if (!r.ok) throw Error(d.error || "Correction staging failed");
      if (action === "revise") S(d);
      setCorrectionStatus(
        d.status +
          (action === "revise"
            ? " — corrected ranking published"
            : " — corrected results"),
      );
    } catch (e) {
      J(e instanceof Error ? e.message : "Correction staging failed");
    } finally {
      lock.current = false;
      B(false);
    }
  }
  async function run(action: "preview" | "publish" | "finalize") {
    if (lock.current) return;
    lock.current = true;
    B(true);
    J("");
    try {
      const r = await fetch("/api/admin/quizclash-calendar/ranking", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + (await getToken()),
          "Content-Type": "application/json",
        },
        cache: "no-store",
        body: JSON.stringify({
          eventId: event,
          action,
          revision: snapshot?.revision,
        }),
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.error || "Ranking unavailable");
      S(d);
    } catch (e) {
      S(null);
      J(e instanceof Error ? e.message : "Ranking unavailable");
    } finally {
      lock.current = false;
      B(false);
    }
  }
  return (
    <section className="space-y-3 rounded border p-4">
      <h2 className="text-xl font-bold">QuizClash academic ranking</h2>
      <p>
        Non-cash combined medium ranking. All started attempts must be
        finalized.
      </p>
      <label>
        Competition ID
        <input
          className="block w-full rounded border bg-background p-2"
          disabled={busy}
          value={event}
          onChange={(e) => {
            E(e.target.value);
            S(null);
            J("");
            setObjections([]);
            setReason("");
            setCorrectedRevision("");
            setCorrectionStatus("");
          }}
        />
      </label>
      <button
        type="button"
        disabled={busy || !event.trim()}
        onClick={() => void run("preview")}
      >
        Preview ranking
      </button>
      {snapshot && (
        <>
          <p>
            Status: {snapshot.status} · Registered: {snapshot.registeredCount} ·
            Finalized: {snapshot.finalizedCount} · Ranked:{" "}
            {snapshot.ranked.length}
          </p>
          {snapshot.prizePreview?.policy?.version === policy.version && (
            <PoolPreview key={snapshot.revision} snapshot={snapshot} />
          )}
          <p className="break-all">Revision: {snapshot.revision}</p>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Student ID</th>
                  <th>Medium</th>
                  <th>Score</th>
                  <th>Duration (ms)</th>
                </tr>
              </thead>
              <tbody>
                {snapshot.ranked.map((r) => (
                  <tr key={r.studentId}>
                    <td>{r.rank}</td>
                    <td>{r.studentId}</td>
                    <td>{r.medium}</td>
                    <td>{r.score}/25</td>
                    <td>{r.durationMs}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            type="button"
            disabled={
              busy ||
              snapshot.status !== "PREVIEW" ||
              snapshot.eventId !== event
            }
            onClick={() => {
              if (window.confirm("Publish provisional academic ranking?"))
                void run("publish");
            }}
          >
            Publish provisional ranking
          </button>
          <button
            disabled={busy || snapshot.status !== "PROVISIONAL"}
            onClick={() => {
              if (window.confirm("Lock final ranking?")) void run("finalize");
            }}
          >
            Finalize ranking
          </button>
          <button
            disabled={busy || snapshot.status === "PREVIEW"}
            onClick={() => void review()}
          >
            Load objections
          </button>
          <label>
            Review reason
            <textarea
              value={reason}
              disabled={busy}
              onChange={(e) => setReason(e.target.value)}
              maxLength={2000}
            />
          </label>
          {objections.map((o) => (
            <article key={o.id} className="rounded border p-2">
              <p>
                {o.studentId} · {o.status}
              </p>
              <p>{o.reason}</p>
              <p>{o.reviewReason}</p>
              {o.status === "OPEN" && snapshot.status === "PROVISIONAL" && (
                <>
                  <button
                    disabled={busy || !reason.trim()}
                    onClick={() => void review(o.id, "REJECTED")}
                  >
                    Reject
                  </button>
                  <button
                    disabled={busy || !reason.trim()}
                    onClick={() => void review(o.id, "CORRECTION_REQUIRED")}
                  >
                    Require correction
                  </button>
                </>
              )}
            </article>
          ))}
        </>
      )}
      {snapshot?.status === "PROVISIONAL" && (
        <section className="space-y-2 rounded border p-3">
          <h3>Academic correction staging</h3>
          <label>
            Approved corrected key revision
            <input
              value={correctedRevision}
              disabled={busy}
              onChange={(e) => {
                setCorrectedRevision(e.target.value);
                setCorrectionStatus("");
              }}
            />
          </label>
          <button
            type="button"
            disabled={busy || !/^[a-f0-9]{64}$/.test(correctedRevision)}
            onClick={() => void stageCorrection("stage")}
          >
            Stage corrected results
          </button>
          <button
            type="button"
            disabled={busy || !/^[a-f0-9]{64}$/.test(correctedRevision)}
            onClick={() => {
              if (
                window.confirm(
                  "Publish this corrected ranking and reopen objections for 24 hours?",
                )
              )
                void stageCorrection("revise");
            }}
          >
            Publish corrected ranking
          </button>
          <p role="status">{correctionStatus}</p>
        </section>
      )}
      {busy && <p role="status">Processing…</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
function PoolPreview({ snapshot }: { snapshot: Snapshot }) {
  const [receipts, setReceipts] = useState("0"),
    [carry, setCarry] = useState("0");
  const standard = Number(snapshot.eventId.split("-STD")[1]);
  function calculate() {
    try {
      if (!/^\d+$/.test(receipts) || !/^\d+$/.test(carry)) return null;
      const cycle = cyclePreview(
        Number(receipts),
        Array.from({ length: 7 }, (_, i) =>
          i + 4 === standard ? Number(carry) : 0,
        ),
      );
      const pool = cycle.standards[standard - 4];
      return {
        cycle,
        preview: previewQuizClashPrizes(snapshot.ranked, pool.poolPaise),
      };
    } catch {
      return null;
    }
  }
  const result = calculate();
  return (
    <details className="rounded border p-4">
      <summary>
        Top {policy.shares.length} sponsorship simulation · no payments
      </summary>
      <p>
        Use eligible tax-exclusive receipts for the full cycle and carry for
        standard {standard} only. All amounts in paise. These inputs are never
        saved.
      </p>
      <label>
        Cycle receipts{" "}
        <input
          inputMode="numeric"
          value={receipts}
          onChange={(e) => setReceipts(e.target.value)}
        />
      </label>
      <label>
        Carry{" "}
        <input
          inputMode="numeric"
          value={carry}
          onChange={(e) => setCarry(e.target.value)}
        />
      </label>
      {result ? (
        <>
          <p>
            Platform {result.cycle.platformPaise} · Cycle rounding reserve{" "}
            {result.cycle.roundingPaise} · Standard pool{" "}
            {result.preview.poolPaise} · Unallocated{" "}
            {result.preview.unallocatedPaise} (includes rounding{" "}
            {result.preview.roundingPaise})
          </p>
          <p>{result.preview.status}</p>
          {result.preview.awards.map((a) => (
            <p key={a.studentId}>
              Rank {a.rank} · {a.studentId} · {a.share}% · {a.amountPaise} paise
            </p>
          ))}
        </>
      ) : (
        <p role="alert">Check amounts and ranking evidence.</p>
      )}
    </details>
  );
}
