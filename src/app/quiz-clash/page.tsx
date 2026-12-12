"use client";
import { useAuth, useDb } from "@/firebase";
import { useEffect, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { QuizClashStudentV12 } from "@/components/quizclash-student-v12";
import { quizNotice } from "@/lib/quizclash-prize-policy-v12";
export default function Competition() {
  const { user } = useAuth(),
    db = useDb();
  const [rows, setRows] = useState<{ id: string; name: string }[]>([]),
    [id, select] = useState(""),
    [message, status] = useState("Loading students…");
  useEffect(() => {
    let current = true;
    select("");
    setRows([]);
    if (!db || !user) return;
    getDocs(
      query(collection(db, "students"), where("parentId", "==", user.uid)),
    )
      .then((s) => {
        if (!current) return;
        const list = s.docs
          .filter((d) => !d.get("archived"))
          .map((d) => ({ id: d.id, name: String(d.get("name")) }));
        setRows(list);
        status(list.length ? "" : "No active students found.");
      })
      .catch(
        () => current && status("Unable to load students. Please refresh."),
      );
    return () => {
      current = false;
    };
  }, [db, user]);
  return (
    <main className="max-w-3xl mx-auto space-y-5 p-5">
      <h1 className="text-3xl font-bold">QuizClash</h1>
      <p>{quizNotice}</p>
      {!user
        ? "Sign in to continue."
        : message || (
            <>
              <label>
                Student{" "}
                <select
                  className="border rounded p-2 bg-background"
                  value={id}
                  onChange={(e) => select(e.target.value)}
                >
                  <option value="">Choose student</option>
                  {rows.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </label>
              {id && (
                <QuizClashStudentV12
                  studentId={id}
                  getToken={() => user.getIdToken()}
                />
              )}
            </>
          )}
    </main>
  );
}
