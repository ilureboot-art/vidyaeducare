"use client";
import { useState } from "react";
import {
  cyclePreview,
  QUIZCLASH_POOL_GROUPS,
  type QuizClashPoolGroup,
  policy,
  previewQuizClashPrizes,
} from "@/lib/quizclash-prize-policy-v12";
import { rankQuizResults } from "@/lib/quizclash-ranking-v12";

function simulate(
  amount: string,
  carry: string,
  group: QuizClashPoolGroup,
  boundary: boolean,
) {
  if (!/^\d+$/.test(amount) || !/^\d+$/.test(carry)) return null;
  try {
    const cycle = cyclePreview(
      Number(amount),
      Object.fromEntries(QUIZCLASH_POOL_GROUPS.map(entry =>
        [entry.id, entry.id === group.id ? Number(carry) : 0],
      )),
    );
    const rows = rankQuizResults(
      [25, 24, 23, 22, 21, 21].map((score, i) => ({
        studentId: String(i + 1),
        eventId: `example-${group.id}`,
        standard: group.standard,
        stream: group.stream,
        medium: "ENGLISH",
        score,
        durationMs: boundary && i === 5 ? 64000 : 60000 + i * 1000,
        finalized: true,
        valid: true,
      })),
      {
        id: `example-${group.id}`,
        standard: group.standard,
        stream: group.stream,
        approvedMedia: ["ENGLISH"],
        equivalenceApproved: false,
        version: "V12.2",
      },
    );
    return {
      cycle,
      allocation: previewQuizClashPrizes(
        rows,
        cycle.groups.find((entry) => entry.id === group.id)!.poolPaise,
        "V12.2",
      ),
    };
  } catch {
    return null;
  }
}

export function QuizPreview({
  getToken,
  selected,
}: {
  getToken: () => Promise<string>;
  selected: string[];
}) {
  const [amount, A] = useState("0"),
    [carry, C] = useState("0"),
    [groupId, S] = useState<QuizClashPoolGroup["id"]>("4"),
    [tie, T] = useState(false);
  const group = QUIZCLASH_POOL_GROUPS.find(entry => entry.id === groupId)!;
  const report = simulate(amount, carry, group, tie);
  return (
    <>
      {selected.length === 1 && (
        <Review key={selected[0]} id={selected[0]} getToken={getToken} />
      )}
      <details className="rounded-xl border p-4 space-y-3">
        <summary>Top 5 sponsorship preview · disabled</summary>
        <p>
          Illustration only. No collection, allocation or payment is saved. At
          least {policy.minScore}/25 is required. Scores rank first, then
          shorter verified times. Exact prize ties require review.
        </p>
        <div className="flex flex-wrap gap-4">
          <label>
            Example receipts (paise){" "}
            <input
              inputMode="numeric"
              value={amount}
              onChange={(e) => A(e.target.value)}
            />
          </label>
          <label>
            Prize pool group{" "}
            <select
              value={groupId}
              onChange={(e) => {
                const next = QUIZCLASH_POOL_GROUPS.find(entry => entry.id === e.target.value);
                if (next) { S(next.id); C("0"); }
              }}
            >
              {QUIZCLASH_POOL_GROUPS.map((entry) => (
                <option key={entry.id} value={entry.id}>{entry.label}</option>
              ))}
            </select>
          </label>
          <label>
            Carry for this group (paise){" "}
            <input
              inputMode="numeric"
              value={carry}
              onChange={(e) => C(e.target.value)}
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={tie}
              onChange={(e) => T(e.target.checked)}
            />{" "}
            Simulate a fifth-place tie
          </label>
        </div>
        {report ? (
          <div aria-live="polite">
            <p>
              80% prize fund split equally across 13 groups: seven standards (4–10) and six HSC standard-and-stream groups (Arts, Commerce, Science in each of 11th and 12th). Carry remains in its own group. All amounts in paise.
            </p>
            <p>
              Platform (20%) {report.cycle.platformPaise} · Split remainder{" "}
              {report.cycle.roundingPaise} · {group.label} pool including
              carry {report.allocation.poolPaise}
            </p>
            {report.allocation.status === "TIE_REVIEW_REQUIRED" ? (
              <strong>All awards held for tie review.</strong>
            ) : (
              report.allocation.awards.map((a) => (
                <p key={a.rank}>
                  Rank {a.rank} · {a.share}% · {a.amountPaise}
                </p>
              ))
            )}
            <p>
              Unallocated including rounding{" "}
              {report.allocation.unallocatedPaise}
            </p>
          </div>
        ) : (
          <p>Enter valid whole amounts in paise.</p>
        )}
      </details>
    </>
  );
}
function Review({
  id,
  getToken,
}: {
  id: string;
  getToken: () => Promise<string>;
}) {
  const [info, set] = useState("");
  async function review() {
    set("Loading…");
    try {
      const res = await fetch(
        "/api/student/quizclash-v12/history?review=1&studentId=" +
          encodeURIComponent(id),
        {
          headers: { Authorization: "Bearer " + (await getToken()) },
          cache: "no-store",
        },
      );
      if (!res.ok) throw Error();
      const data = await res.json();
      set(
        data.rows
          .map(
            (r: { date: string; score: number | null }) =>
              r.date + " · score " + (r.score ?? "unavailable"),
          )
          .join(" | ") + (data.after ? " (first 50)" : "") ||
          "No linked scores.",
      );
    } catch {
      set("History unavailable.");
    }
  }
  return (
    <div>
      <button onClick={review}>
        Review selected student’s unverified legacy scores
      </button>
      <p>{info}</p>
    </div>
  );
}
