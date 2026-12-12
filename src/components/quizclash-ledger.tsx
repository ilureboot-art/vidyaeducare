"use client";
import { useState } from "react";
import type { Contribution, reconcileCycle } from "@/lib/quizclash-ledger";
type Report = {
  report: ReturnType<typeof reconcileCycle> & { lockedAt?: number };
  records: Contribution[];
  history: {
    actor: string;
    reason: string;
    action: string;
    at: number;
    digest?: string;
  }[];
};
export function QuizLedger({ getToken }: { getToken: () => Promise<string> }) {
  const [cycle, C] = useState(""),
    [data, D] = useState<Report>(),
    [msg, M] = useState(""),
    [busy, B] = useState(false),
    [kind, K] = useState("SPONSOR"),
    [digest, H] = useState(""),
    [sponsor, S] = useState(""),
    [standard, T] = useState(4),
    [paise, P] = useState(""),
    [reason, R] = useState("");
  async function run(action?: string, id = digest) {
    if (
      action &&
      (!reason.trim() ||
        !confirm(
          action === "VERIFY"
            ? "Confirm independent review of the evidence, cycle, amount and eligibility?"
            : action +
                " reporting record for " +
                cycle +
                "? No money will move.",
        ))
    )
      return;
    B(true);
    M("");
    try {
      const headers = {
        Authorization: "Bearer " + (await getToken()),
        "Content-Type": "application/json",
      };
      const url = "/api/admin/payments/quizclash-ledger";
      if (action) {
        const res = await fetch(url, {
          method: "POST",
          headers,
          body: JSON.stringify({
            cycle,
            action,
            digest: id,
            sponsor,
            paise: Number(paise),
            standard,
            kind,
            reason,
            evidenceChecked: action === "VERIFY",
          }),
        });
        if (!res.ok) throw Error((await res.json()).error);
        R("");
        H("");
        P("");
      }
      const res = await fetch(url + "?cycle=" + encodeURIComponent(cycle), {
        headers,
        cache: "no-store",
      });
      const d = await res.json();
      if (!res.ok) throw Error(d.error);
      D(d);
    } catch (e) {
      D(undefined);
      M(e instanceof Error ? e.message : "Request failed");
    } finally {
      B(false);
    }
  }
  const report = data?.report;
  return (
    <details className="border rounded p-4">
      <summary>Sponsor reports and reconciliation</summary>
      <p>
        Reporting only. No payment, wallet credit or deduction. Enter amounts in
        paise. Use voluntary, settled, tax-exclusive sponsor evidence or
        separately approved carry records. Exclude student contributions. Assign
        receipts after the 10 am IST cutoff to the next cycle.
      </p>
      <fieldset disabled={busy} className="space-y-4">
        <label>
          Competition date (IST){" "}
          <input
            type="date"
            onChange={(e) => {
              C("QC-" + e.target.value);
              D(undefined);
            }}
          />
        </label>
        <button disabled={!cycle} onClick={() => run()}>
          Load cycle
        </button>
        <p role="status">{busy ? "Loading…" : msg}</p>
        {report && data && (
          <>
            <p>
              {report.lockedAt ? "Locked" : "Preview"} · Receipts{" "}
              {report.receiptsPaise} · Carry {report.carryPaise} · Platform{" "}
              {report.platformPaise} · Cycle reserve {report.cycleReservePaise}{" "}
              · Proposed awards {report.allocatedPaise} · Unallocated{" "}
              {report.unallocatedPaise}
            </p>
            {report.sponsors.map((s) => (
              <p key={s.sponsor}>
                {s.sponsor} · {s.paise} paise
              </p>
            ))}
            <div className="overflow-auto">
              <table className="w-full text-left">
                <thead>
                  <tr>
                    {[
                      "Std",
                      "Carry",
                      "Pool",
                      "Proposed",
                      "Unallocated",
                      "Rounding",
                      "Ranking",
                    ].map((v) => (
                      <th key={v}>{v}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {report.allocations.map((a) => (
                    <tr key={a.eventId}>
                      <td>{a.standard}</td>
                      <td>{a.carryPaise}</td>
                      <td>{a.poolPaise}</td>
                      <td>{a.allocatedPaise}</td>
                      <td>{a.preview.unallocatedPaise}</td>
                      <td>{a.preview.roundingPaise}</td>
                      <td>
                        {a.revision ? a.preview.status : "Awaiting final"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!report.lockedAt && (
              <div className="flex flex-wrap gap-3">
                <label>
                  Administrative reason{" "}
                  <input
                    value={reason}
                    onChange={(e) => R(e.target.value)}
                    maxLength={500}
                  />
                </label>
                <select
                  aria-label="Record type"
                  value={kind}
                  onChange={(e) => K(e.target.value)}
                >
                  <option>SPONSOR</option>
                  <option>CARRY</option>
                </select>
                {kind === "CARRY" ? (
                  <label>
                    Standard{" "}
                    <input
                      type="number"
                      min={4}
                      max={10}
                      value={standard}
                      onChange={(e) => T(Number(e.target.value))}
                    />
                  </label>
                ) : (
                  <label>
                    Sponsor reference{" "}
                    <input
                      value={sponsor}
                      onChange={(e) => S(e.target.value)}
                    />
                  </label>
                )}
                <label>
                  Paise{" "}
                  <input
                    type="number"
                    min={1}
                    value={paise}
                    onChange={(e) => P(e.target.value)}
                  />
                </label>
                <label>
                  Evidence SHA-256{" "}
                  <input
                    value={digest}
                    onChange={(e) => H(e.target.value.trim())}
                  />
                </label>
                <button
                  disabled={!reason.trim() || !digest || !paise}
                  onClick={() => run("SUBMIT")}
                >
                  Submit evidence
                </button>
                <button
                  disabled={
                    !reason.trim() || !report.canLock || !report.evidence.length
                  }
                  onClick={() => run("LOCK")}
                >
                  Lock report
                </button>
              </div>
            )}
            <h3>Contributions and carry</h3>
            {data.records.map((r) => (
              <div key={r.digest} className="break-all">
                {r.sponsor || "Carry for standard " + r.standard} · {r.paise} ·{" "}
                {r.status} · {r.digest}{" "}
                {r.status === "PENDING" &&
                  ["VERIFY", "REJECT"].map((a) => (
                    <button
                      className="mx-2"
                      key={a}
                      disabled={!reason.trim()}
                      onClick={() => run(a, r.digest)}
                    >
                      {a}
                    </button>
                  ))}
              </div>
            ))}
            <details>
              <summary>Audit history</summary>
              {data.history.map((h, i) => (
                <p className="break-all" key={i}>
                  {new Date(h.at).toLocaleString("en-IN", {
                    timeZone: "Asia/Kolkata",
                  })}{" "}
                  IST · {h.actor} · {h.action} · {h.reason} · {h.digest}
                </p>
              ))}
            </details>
          </>
        )}
      </fieldset>
    </details>
  );
}
