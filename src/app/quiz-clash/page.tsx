"use client";

import { useEffect, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import ProtectedRoute from "@/components/ProtectedRoute";
import UserLayout from "@/components/UserLayout";
import { useAuth, useDb } from "@/firebase";
import { quizNotice } from "@/lib/academic-hold";

type Score = { id: string; student: string; score: number; date: string };

function History({ uid }: { uid: string }) {
  const db = useDb();
  const { user } = useAuth();
  const [scores, setScores] = useState<Score[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!db) return;
    let active = true;
    async function load() {
      if (!db || user?.uid !== uid) return;
      const token = await user.getIdToken();
      const children = await getDocs(
        query(collection(db, "students"), where("parentId", "==", uid)),
      );
      const rows = await Promise.all(
        children.docs.map(async (child) => {
          const student =
            typeof child.get("name") === "string"
              ? child.get("name")
              : "Student";
          const scores: Score[] = [];
          let after = "";
          do {
            const params = new URLSearchParams({ studentId: child.id, after });
            const res = await fetch(
              "/api/student/quizclash-v12/history?" + params,
              {
                headers: { Authorization: "Bearer " + token },
                cache: "no-store",
              },
            );
            if (!res.ok) throw Error("History unavailable");
            const page = await res.json();
            for (const row of page.rows)
              if (Number.isFinite(row.score))
                scores.push({
                  id: row.id,
                  score: row.score,
                  date: row.date,
                  student,
                });
            after = page.after;
          } while (active && after);
          return scores;
        }),
      );
      if (active) setScores(rows.flat());
    }
    load().catch(() => {
      if (active) setFailed(true);
    });
    return () => {
      active = false;
    };
  }, [db, uid, user]);

  return (
    <section className="mx-auto max-w-2xl space-y-4 p-6">
      <h1 className="text-2xl font-bold">QuizClash history</h1>
      <p>{quizNotice}</p>
      <h2 className="font-semibold">Previous scores</h2>
      <p className="text-sm text-muted-foreground">
        These legacy scores are unverified and do not determine prizes.
      </p>
      {failed ? (
        <p role="alert">History could not be loaded. Please try again later.</p>
      ) : !scores ? (
        <p role="status">Loading history…</p>
      ) : !scores.length ? (
        <p>No results linked to your student profiles.</p>
      ) : (
        <ul className="divide-y">
          {scores.map((row) => (
            <li key={row.id} className="flex justify-between py-3">
              <span>
                {row.student} {row.date}
              </span>
              <strong>Score {row.score}</strong>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function QuizClashPage() {
  const { user } = useAuth();
  return (
    <ProtectedRoute>
      <UserLayout>
        {user && <History key={user.uid} uid={user.uid} />}
      </UserLayout>
    </ProtectedRoute>
  );
}
