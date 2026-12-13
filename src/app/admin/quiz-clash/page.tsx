"use client";
import { QuizLedger } from "@/components/quizclash-ledger";
import { useEffect, useState } from "react";
import { useAuth } from "@/firebase";
import { Button } from "@/components/ui/button";
import { QuizClashAdminCalendarV12 } from "@/components/quizclash-admin-calendar-v12";
import { QuizClashQuestionManagementV12 } from "@/components/quizclash-question-management-v12";
import { QuizClashAdminRankingV12 } from "@/components/quizclash-admin-ranking-v12";
import { quizNotice } from "@/lib/quizclash-prize-policy-v12";
type Row = {
  id: string;
  name: string;
  standard: string;
  medium: string;
  paid: boolean;
  decision: string;
  approval: string;
  expires: number | null;
};
type Log = {
  action: string;
  mode: string;
  studentIds: string[];
  adminUid: string;
  reason: string;
  at: number;
  expiresAtMs: number | null;
};
type Data = { mode: string; rows: Row[]; history: Log[] };
const time = (n: number) =>
  new Date(n).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) + " IST";
export default function Admin() {
  const { user } = useAuth();
  if (!user) return <p>Sign in as an administrator.</p>;
  return <Dashboard key={user.uid} getToken={() => user.getIdToken()} />;
}
function Dashboard({ getToken }: { getToken: () => Promise<string> }) {
  const [data, set] = useState<Data>(),
    [mode, M] = useState("RESTRICT_ALL"),
    [busy, B] = useState(true),
    [msg, J] = useState(""),
    [reason, R] = useState(""),
    [expiry, X] = useState(""),
    [ids, S] = useState<string[]>([]),
    [page, P] = useState(0);
  const [filters, F] = useState({
    standard: "",
    medium: "",
    payment: "",
    search: "",
  });
  async function load(action?: string) {
    if (
      action &&
      (!reason.trim() ||
        !confirm(
          action === "MODE"
            ? "Set unpaid access to " + mode + "?"
            : action + " approval for " + ids.length + " selected students?",
        ))
    )
      return;
    B(true);
    J("");
    try {
      const headers = {
        Authorization: "Bearer " + (await getToken()),
        "Content-Type": "application/json",
      };
      const url = "/api/quiz-clash/access";
      if (action) {
        const r = await fetch(url, {
          method: "POST",
          headers,
          body: JSON.stringify({
            action,
            mode,
            studentIds: ids,
            reason,
            expiresAtMs: expiry ? Date.parse(expiry + ":00+05:30") : null,
          }),
        });
        if (!r.ok) throw Error((await r.json()).error);
        S([]);
        R("");
        X("");
        J("Change recorded.");
      }
      const res = await fetch(url + "?manage=1", {
        headers,
        cache: "no-store",
      });
      const d = await res.json();
      if (!res.ok) throw Error(d.error);
      set(d);
      M(d.mode);
    } catch (e) {
      J(e instanceof Error ? e.message : "Request failed");
    } finally {
      B(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  const rows = (data?.rows || []).filter(
    (r) =>
      (!filters.standard || filters.standard === r.standard) &&
      (!filters.medium || filters.medium === r.medium) &&
      (!filters.payment || filters.payment === (r.paid ? "Paid" : "Unpaid")) &&
      (r.name + " " + r.id)
        .toLowerCase()
        .includes(filters.search.toLowerCase()),
  );
  const visible = rows.slice(page * 20, page * 20 + 20);
  function filter(k: string, v: string) {
    F({ ...filters, [k]: v });
    P(0);
    S([]);
  }
  return (
    <main className="space-y-6 p-4 max-w-6xl mx-auto [&_select]:border [&_input]:border [&_select]:p-2 [&_input]:p-2 [&_button]:underline">
      <h1 className="text-3xl font-bold">QuizClash management</h1>
      <p>{quizNotice}</p>
      <p role="status">{busy ? "Loading…" : msg}</p>
      <Button disabled={busy} onClick={() => load()}>
        Refresh
      </Button>
      {data && (
        <>
          <fieldset disabled={busy} className="space-y-4 rounded-xl border p-4">
            <legend>Unpaid access · {data.mode}</legend>
            <div className="flex flex-wrap gap-3">
              <select
                aria-label="Unpaid mode"
                value={mode}
                onChange={(e) => M(e.target.value)}
              >
                {["RESTRICT_ALL", "SELECTED_STUDENTS", "ALLOW_ALL"].map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
              <input
                required
                maxLength={500}
                placeholder="Required reason"
                value={reason}
                onChange={(e) => R(e.target.value)}
              />
              <Button
                disabled={!reason.trim() || mode === data.mode}
                onClick={() => load("MODE")}
              >
                Apply mode
              </Button>
            </div>
            <div className="flex gap-2 flex-wrap">
              <input
                placeholder="Student name or ID"
                value={filters.search}
                onChange={(e) => filter("search", e.target.value)}
              />
              {(["standard", "medium", "payment"] as const).map((k) => (
                <select
                  key={k}
                  aria-label={k}
                  value={filters[k]}
                  onChange={(e) => filter(k, e.target.value)}
                >
                  <option value="">All · {k}</option>
                  {(k === "payment"
                    ? ["Paid", "Unpaid"]
                    : Array.from(new Set(data.rows.map((r) => r[k]))).filter(
                        Boolean,
                      )
                  ).map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              ))}
            </div>
            <p>
              {rows.filter((r) => r.decision === "ELIGIBLE").length} eligible of{" "}
              {rows.length} matching · {ids.length} selected
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Class</th>
                    <th>Subscription</th>
                    <th>Approval</th>
                    <th>Access</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((r) => (
                    <tr key={r.id} className="border-t">
                      <td>
                        <label>
                          <input
                            type="checkbox"
                            checked={ids.includes(r.id)}
                            onChange={(e) =>
                              S(
                                e.target.checked
                                  ? [...ids, r.id]
                                  : ids.filter((x) => x !== r.id),
                              )
                            }
                          />{" "}
                          {r.name} · {r.id}
                        </label>
                      </td>
                      <td>
                        {r.standard} {r.medium}
                      </td>
                      <td>{r.paid ? "Paid" : "Unpaid"}</td>
                      <td>
                        {r.approval} {r.expires && time(r.expires)}
                      </td>
                      <td>{r.decision}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex gap-3 flex-wrap">
              <Button disabled={!page} onClick={() => P(page - 1)}>
                Previous
              </Button>
              <Button
                disabled={(page + 1) * 20 >= rows.length}
                onClick={() => P(page + 1)}
              >
                Next
              </Button>
              <Button onClick={() => S(visible.map((r) => r.id))}>
                Select this page
              </Button>
              <label>
                Grant expiry (optional, IST){" "}
                <input
                  type="datetime-local"
                  value={expiry}
                  onChange={(e) => X(e.target.value)}
                />
              </label>
              {["GRANT", "REVOKE"].map((a) => (
                <Button
                  key={a}
                  disabled={!reason.trim() || !ids.length || ids.length > 100}
                  onClick={() => load(a)}
                >
                  {a}
                </Button>
              ))}
            </div>
          </fieldset>
          <details>
            <summary>Access history · latest 100</summary>
            {data.history.map((h, i) => (
              <p className="border-b py-2" key={i}>
                {time(h.at)} · {h.adminUid} · {h.action}{" "}
                {h.mode || h.studentIds.join(", ")} · {h.reason}{" "}
                {h.expiresAtMs && "until " + time(h.expiresAtMs)}
              </p>
            ))}
          </details>
        </>
      )}
      <QuizLedger getToken={getToken} />
      <QuizClashAdminCalendarV12 getToken={getToken} />
      <QuizClashQuestionManagementV12 getToken={getToken} />
      <QuizClashAdminRankingV12 getToken={getToken} />
    </main>
  );
}
