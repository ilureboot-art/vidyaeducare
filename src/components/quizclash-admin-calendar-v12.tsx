"use client";
import { useState, useRef, useEffect } from "react";
import type { quizClashCalendar } from "@/lib/quizclash-calendar-v12";
type Event = ReturnType<typeof quizClashCalendar>[number];
export function QuizClashAdminCalendarV12({
  getToken,
}: {
  getToken: () => Promise<string>;
}) {
  const [year, setYear] = useState(2026),
    [standard, setStandard] = useState(""),
    [events, setEvents] = useState<Event[] | null>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  async function load() {
    active.current?.abort();
    const c = new AbortController();
    active.current = c;
    setLoading(true);
    setError("");
    setEvents(null);
    try {
      const token = await getToken();
      const r = await fetch("/api/admin/quizclash-calendar?year=" + year, {
        headers: { Authorization: "Bearer " + token },
        cache: "no-store",
        signal: c.signal,
      });
      if (!r.ok) throw Error("Calendar unavailable");
      const d = await r.json();
      if (!c.signal.aborted) setEvents(d.events);
    } catch {
      if (!c.signal.aborted) setError("Unable to load calendar");
    } finally {
      if (!c.signal.aborted) setLoading(false);
    }
  }
  const rows =
    events?.filter((e) => !standard || String(e.standard) === standard) ?? [];
  return (
    <section className="space-y-4 rounded border p-4">
      <h2 className="text-xl font-bold">QuizClash annual calendar</h2>
      <p>Draft preview only. Free entry. No publication or cash settlement.</p>
      <label>
        Academic start year{" "}
        <input
          type="number"
          min={2000}
          max={2099}
          value={year}
          onChange={(e) => {
            active.current?.abort();
            setLoading(false);
            setEvents(null);
            setYear(Number(e.target.value));
          }}
        />
      </label>
      <label>
        {" "}
        Standard{" "}
        <select value={standard} onChange={(e) => setStandard(e.target.value)}>
          <option value="">All standards</option>
          {[4, 5, 6, 7, 8, 9, 10].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </label>
      <button
        disabled={
          loading || !Number.isInteger(year) || year < 2000 || year > 2099
        }
        onClick={() => void load()}
      >
        Preview calendar
      </button>
      {loading && <p role="status">Loading…</p>}
      {error && <p role="alert">{error}</p>}
      {events && (
        <>
          <p>
            {rows.length} of {events.length} draft events
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr>
                  <th>Date (IST)</th>
                  <th>Standard</th>
                  <th>Time (IST)</th>
                  <th>Questions</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((e) => (
                  <tr key={e.id}>
                    <td>{e.localDate}</td>
                    <td>{e.standard}</td>
                    <td>19:00–19:15</td>
                    <td>{e.questionCount}</td>
                    <td>{e.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
