"use client";
import { useState, useEffect, useRef } from "react";
type Event = {
  id: string;
  startsAt: string;
  endsAt: string;
  status: string;
  medium: string;
};
type Attempt = {
  state: {
    deadline: number;
    revision: number;
    answers: Record<string, number>;
  };
  questions: { id: string; prompt: string; options: string[] }[];
};
export function QuizClashStudentV12(props: {
  studentId: string;
  getToken: () => Promise<string>;
}) {
  return <StudentCompetition key={props.studentId} {...props} />;
}
function StudentCompetition({
  studentId,
  getToken,
}: {
  studentId: string;
  getToken: () => Promise<string>;
}) {
  const [year, Y] = useState(() => {
      const d = new Date();
      return d.getMonth() < 5 ? d.getFullYear() - 1 : d.getFullYear();
    }),
    [events, E] = useState<Event[]>([]),
    [selected, S] = useState(""),
    [attempt, A] = useState<Attempt | null>(null),
    [index, I] = useState(0),
    [now, N] = useState(Date.now()),
    [offset, O] = useState(0),
    [busy, B] = useState(false),
    [error, J] = useState(""),
    [result, R] = useState<{ score: number; max: number } | null>(null);
  const [ranking, setRanking] = useState<{
    eventId: string;
    revision: string;
    serverNow: number;
    objectionClosesAtMs: number | null;
    status: string;
    ownScore: number | null;
    rows: {
      rank: number;
      medium: string;
      score: number;
      durationMs: number;
      isSelf: boolean;
    }[];
    canObject: boolean;
    objection: {
      status: string;
      reason: string;
      reviewReason: string | null;
    } | null;
  } | null>(null);
  const [reason, setReason] = useState("");
  const lock = useRef(false);
  async function loadRanking(eventId: string, submit = false) {
    if (lock.current) return;
    lock.current = true;
    B(true);
    J("");
    try {
      if (submit) {
        if (
          !ranking ||
          ranking.eventId !== eventId ||
          !ranking.canObject ||
          !ranking.objectionClosesAtMs ||
          Date.now() + offset >= ranking.objectionClosesAtMs
        )
          throw Error("Refresh ranking before submitting an objection");
        await request("/objection", {
          studentId,
          eventId,
          revision: ranking.revision,
          reason: reason.trim(),
        });
        setReason("");
      }
      const next = await request(
        "/ranking?studentId=" +
          encodeURIComponent(studentId) +
          "&eventId=" +
          encodeURIComponent(eventId),
      );
      if (
        !/^[a-f0-9]{64}$/.test(next.revision) ||
        !Number.isFinite(next.serverNow)
      )
        throw Error("Invalid ranking response");
      if (ranking?.revision !== next.revision) setReason("");
      O(next.serverNow - Date.now());
      setRanking(next);
    } catch (e) {
      setRanking(null);
      J(e instanceof Error ? e.message : "Ranking unavailable");
    } finally {
      lock.current = false;
      B(false);
    }
  }
  useEffect(() => {
    const t = setInterval(() => N(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  async function request(path: string, body?: object) {
    const r = await fetch("/api/student/quizclash-v12" + path, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + (await getToken()),
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
    const d = await r.json();
    if (!r.ok) throw Error(d.error || "Request failed");
    return d;
  }
  async function load() {
    const d = await request(
      "/events?studentId=" + encodeURIComponent(studentId) + "&year=" + year,
    );
    E(d.events);
    O(d.serverNow - Date.now());
  }
  async function run(action: string, eventId: string, extra: object = {}) {
    if (lock.current) return;
    lock.current = true;
    B(true);
    J("");
    try {
      if (action === "list") {
        await load();
        return;
      }
      const d = await request("", { studentId, eventId, action, ...extra });
      if (action === "register") {
        await load();
      } else if (action === "start") {
        S(eventId);
        A(d);
        I(0);
        R(null);
      } else if (action === "save") {
        A((a) => (a ? { ...a, state: d.state } : null));
      } else if (action === "submit") {
        A(null);
        R(d.result);
        await load();
      }
    } catch (e) {
      J(e instanceof Error ? e.message : "Request failed");
    } finally {
      lock.current = false;
      B(false);
    }
  }
  const seconds = attempt
    ? Math.max(0, Math.ceil((attempt.state.deadline - now - offset) / 1000))
    : 0;
  const q = attempt?.questions[index];
  return (
    <section className="space-y-4 rounded border p-4">
      <h2 className="text-xl font-bold">QuizClash FREE competitions</h2>
      <p>Registration and start require eligible access.</p>
      {!attempt && (
        <>
          <label>
            Academic start year{" "}
            <input
              type="number"
              value={year}
              disabled={busy}
              onChange={(e) => {
                Y(Number(e.target.value));
                E([]);
                setRanking(null);
                setReason("");
              }}
            />
          </label>
          <button disabled={busy} onClick={() => void run("list", "")}>
            Load competitions / history
          </button>
          {events.map((e) => (
            <div key={e.id} className="rounded border p-3">
              <p>
                {e.id} · {e.medium} · {e.status}
              </p>
              <p>
                {new Date(e.startsAt).toLocaleString("en-IN", {
                  timeZone: "Asia/Kolkata",
                })}{" "}
                IST
              </p>
              {e.status === "FINALIZED" && (
                <button
                  disabled={busy}
                  onClick={() => {
                    setRanking(null);
                    setReason("");
                    void loadRanking(e.id);
                  }}
                >
                  Ranking and objection status
                </button>
              )}
              {e.status === "UNREGISTERED" &&
                now + offset < Date.parse(e.startsAt) && (
                  <button
                    disabled={busy}
                    onClick={() => void run("register", e.id)}
                  >
                    Register FREE
                  </button>
                )}
              {["REGISTERED", "ACTIVE"].includes(e.status) &&
                now + offset >= Date.parse(e.startsAt) &&
                now + offset < Date.parse(e.endsAt) && (
                  <button
                    disabled={busy}
                    onClick={() => void run("start", e.id)}
                  >
                    Start / Resume
                  </button>
                )}
              {(e.status === "FINALIZED" ||
                (e.status === "ACTIVE" &&
                  now + offset >= Date.parse(e.endsAt))) && (
                <button
                  disabled={busy}
                  onClick={() => void run("submit", e.id)}
                >
                  Retrieve / finalize result
                </button>
              )}
            </div>
          ))}
        </>
      )}
      {!attempt && ranking && (
        <section className="rounded border p-3 space-y-2">
          <h3>Competition ranking: {ranking.eventId}</h3>
          <p>
            {ranking.status} · Score: {ranking.ownScore ?? "Unavailable"}
          </p>
          <p>Ranking revision: {ranking.revision}</p>
          {ranking.status === "PROVISIONAL" &&
            ranking.objectionClosesAtMs !== null && (
              <p>
                Objection deadline:{" "}
                {new Date(ranking.objectionClosesAtMs).toLocaleString("en-IN", {
                  timeZone: "Asia/Kolkata",
                })}{" "}
                IST · Remaining:{" "}
                {Math.max(
                  0,
                  Math.ceil(
                    (ranking.objectionClosesAtMs - now - offset) / 60000,
                  ),
                )}{" "}
                minutes
              </p>
            )}
          <p>
            Your rank:{" "}
            {ranking.rows.find((r) => r.isSelf)?.rank ?? "Not ranked"}
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Medium</th>
                  <th>Score</th>
                  <th>Duration (sec)</th>
                </tr>
              </thead>
              <tbody>
                {ranking.rows.map((r, i) => (
                  <tr key={i} className={r.isSelf ? "font-bold" : ""}>
                    <td>
                      {r.rank}
                      {r.isSelf ? " (You)" : ""}
                    </td>
                    <td>{r.medium}</td>
                    <td>{r.score}/25</td>
                    <td>{(r.durationMs / 1000).toFixed(3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {ranking.objection && (
            <>
              <p>Objection status: {ranking.objection.status}</p>
              <p>{ranking.objection.reason}</p>
              <p>
                Review reason:{" "}
                {ranking.objection.reviewReason ?? "Awaiting review"}
              </p>
            </>
          )}
          {ranking.canObject &&
            ranking.objectionClosesAtMs !== null &&
            now + offset < ranking.objectionClosesAtMs && (
              <>
                <label>
                  Objection reason
                  <textarea
                    className="block w-full border bg-background"
                    maxLength={2000}
                    disabled={busy}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </label>
                <button
                  disabled={busy || !reason.trim()}
                  onClick={() => {
                    if (window.confirm("Submit objection for academic review?"))
                      void loadRanking(ranking.eventId, true);
                  }}
                >
                  Submit objection
                </button>
              </>
            )}
          <button
            disabled={busy}
            onClick={() => void loadRanking(ranking.eventId)}
          >
            Refresh status
          </button>
        </section>
      )}
      {attempt && q && (
        <>
          <p role="status">
            Remaining: {Math.floor(seconds / 60)}:
            {String(seconds % 60).padStart(2, "0")}
          </p>
          <p>
            Question {index + 1} of 25 · Saved{" "}
            {Object.keys(attempt.state.answers).length}
          </p>
          <p>{q.prompt}</p>
          {q.options.map((o, i) => (
            <label key={i} className="block">
              <input
                type="radio"
                name="quiz-answer"
                checked={attempt.state.answers[q.id] === i}
                disabled={busy || seconds === 0}
                onChange={() =>
                  void run("save", selected, {
                    revision: attempt.state.revision,
                    questionId: q.id,
                    optionIndex: i,
                  })
                }
              />
              {o}
            </label>
          ))}
          <div className="flex flex-wrap gap-2">
            {attempt.questions.map((x, i) => (
              <button
                key={x.id}
                disabled={busy}
                onClick={() => I(i)}
                aria-current={i === index ? "step" : undefined}
              >
                {i + 1}
                {Object.prototype.hasOwnProperty.call(
                  attempt.state.answers,
                  x.id,
                )
                  ? " ✓"
                  : ""}
              </button>
            ))}
          </div>
          <button disabled={busy} onClick={() => void run("start", selected)}>
            Reload saved answers
          </button>
          <button
            disabled={busy}
            onClick={() => {
              if (seconds === 0 || window.confirm("Submit final answers?"))
                void run("submit", selected);
            }}
          >
            Final submit
          </button>
        </>
      )}
      {result && (
        <p role="status">
          Final score: {result.score}/{result.max}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {busy && <p role="status">Processing…</p>}
    </section>
  );
}
