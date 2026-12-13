"use client";
import { useState, useRef } from "react";
export function QuizClashQuestionManagementV12({
  getToken,
}: {
  getToken: () => Promise<string>;
}) {
  const [sha, S] = useState(""),
    [title, T] = useState(""),
    [url, U] = useState(""),
    [refs, F] = useState(""),
    [observed, O] = useState(""),
    [reason, R] = useState(""),
    [year, Y] = useState(2026),
    [event, E] = useState(""),
    [variants, V] = useState(""),
    [revision, Q] = useState(""),
    [outcome, A] = useState(false),
    [difficulty, D] = useState(false),
    [status, H] = useState(""),
    [error, J] = useState(""),
    [busy, B] = useState(false),
    [evidence, K] = useState<unknown>(null);
  const [language, L] = useState<"MR" | "EN">("MR"),
    [mappingRevision, M] = useState("");
  const lock = useRef(false);
  async function run(path: string, body?: object) {
    if (lock.current) return;
    lock.current = true;
    B(true);
    J("");
    H("");
    K(null);
    try {
      const r = await fetch("/api/admin/quizclash-calendar/" + path, {
        method: body ? "POST" : "GET",
        headers: {
          Authorization: "Bearer " + (await getToken()),
          "Content-Type": "application/json",
        },
        body: body ? JSON.stringify(body) : undefined,
        cache: "no-store",
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error || "Request failed");
      if (body) {
        H(data.status || "Saved");
        if (data.revision) {
          if (path === "language-mapping") M(data.revision);
          else Q(data.revision);
        }
        if (path === "import") V("");
      } else K(data);
    } catch (e) {
      J(e instanceof Error ? e.message : "Request failed");
    } finally {
      lock.current = false;
      B(false);
    }
  }
  const field = (label: string, value: string, set: (s: string) => void) => (
    <label className="block">
      {label}
      <input
        className="block w-full rounded border bg-background p-2"
        value={value}
        onChange={(e) => set(e.target.value)}
      />
    </label>
  );
  const button = (label: string, fn: () => void) => (
    <button
      type="button"
      className="rounded border px-3 py-2"
      disabled={busy}
      onClick={fn}
    >
      {label}
    </button>
  );
  return (
    <section className="space-y-4 rounded border p-4">
      <h2 className="text-xl font-bold">Academic question bank management</h2>
      <p>
        Private academic evidence. Independent reviewers must sign in
        separately.
      </p>
      <fieldset disabled={busy} className="space-y-2">
        <legend>Source registry</legend>
        {field("Source SHA-256", sha, S)}
        {field("Source title", title, T)}
        {field("HTTPS source URL", url, U)}
        <label>
          Source references (one per line)
          <textarea
            className="block w-full border bg-background"
            value={refs}
            onChange={(e) => F(e.target.value)}
          />
        </label>
        {button(
          "Register source",
          () =>
            void run("source", {
              action: "register",
              sha256: sha,
              title,
              url,
              references: refs
                .split("\n")
                .map((s) => s.trim())
                .filter(Boolean),
            }),
        )}
        {button(
          "Load source evidence",
          () => void run("evidence?kind=source&id=" + encodeURIComponent(sha)),
        )}
        {field("Independently observed SHA-256", observed, O)}
        {field("Verification or review reason", reason, R)}
        {button(
          "Verify source",
          () =>
            void run("source", {
              action: "verify",
              sha256: sha,
              observedSha256: observed,
              reason,
            }),
        )}
      </fieldset>
      <fieldset disabled={busy} className="space-y-2">
        <legend>Bilingual import</legend>
        <label>
          Academic start year
          <input
            type="number"
            value={year}
            onChange={(e) => Y(Number(e.target.value))}
          />
        </label>
        {field("Calendar event ID", event, (s) => {
          E(s);
          M("");
          Q("");
        })}
        <label>
          Semi-English assessment language
          <select
            value={language}
            onChange={(e) => {
              L(e.target.value as "MR" | "EN");
              M("");
            }}
          >
            <option value="MR">Marathi</option>
            <option value="EN">English</option>
          </select>
        </label>
        {field("Mapping revision", mappingRevision, M)}
        {button(
          "Request language mapping",
          () =>
            void run("language-mapping", {
              action: "request",
              product: "QuizClash",
              scopeId: event,
              language,
              reason,
            }),
        )}
        {button(
          "Approve language mapping",
          () =>
            void run("language-mapping", {
              action: "approve",
              product: "QuizClash",
              scopeId: event,
              language,
              revision: mappingRevision,
              reason,
            }),
        )}
        <label>
          Private JSON banks (MR and EN; 25 questions each)
          <textarea
            rows={8}
            className="block w-full border bg-background"
            value={variants}
            onChange={(e) => V(e.target.value)}
          />
        </label>
        {button("Import draft", () => {
          try {
            void run("import", {
              year,
              eventId: event,
              sourceRevision: sha,
              banks: JSON.parse(variants),
            });
          } catch {
            J("Invalid JSON");
          }
        })}
      </fieldset>
      <fieldset disabled={busy} className="space-y-2">
        <legend>Review and publication</legend>
        {field("Question revision", revision, Q)}
        {button(
          "Load revision and approval history",
          () =>
            void run(
              "evidence?kind=revision&id=" + encodeURIComponent(revision),
            ),
        )}
        {button(
          "Accept academic review",
          () => void run("review", { revision, decision: "ACCEPT", reason }),
        )}
        {button(
          "Reject academic review",
          () => void run("review", { revision, decision: "REJECT", reason }),
        )}
        <label className="block">
          <input
            type="checkbox"
            checked={outcome}
            onChange={(e) => A(e.target.checked)}
          />{" "}
          Comparable learning outcomes independently verified
        </label>
        <label className="block">
          <input
            type="checkbox"
            checked={difficulty}
            onChange={(e) => D(e.target.checked)}
          />{" "}
          Comparable difficulty independently verified
        </label>
        <button
          type="button"
          disabled={busy || !outcome || !difficulty}
          onClick={() =>
            void run("equivalence", {
              revision,
              reason,
              comparableLearningOutcomes: outcome,
              comparableDifficulty: difficulty,
            })
          }
        >
          Approve equivalence
        </button>
        {button("Publish approved free competition", () => {
          if (window.confirm("Publish this approved immutable revision?"))
            void run("publish", { year, eventId: event, approvalId: revision });
        })}
      </fieldset>
      {busy && <p role="status">Processing…</p>}
      {status && <p role="status">{status}</p>}
      {error && <p role="alert">{error}</p>}
      {evidence !== null && (
        <>
          <button type="button" onClick={() => K(null)}>
            Hide private evidence
          </button>
          <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-all">
            {JSON.stringify(evidence, null, 2)}
          </pre>
        </>
      )}
    </section>
  );
}
