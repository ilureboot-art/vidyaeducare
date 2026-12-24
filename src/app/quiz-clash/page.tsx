"use client";

import { useEffect, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import {QuizAttempt} from '@/components/QuizAttempt';
import ProtectedRoute from "@/components/ProtectedRoute";
import UserLayout from "@/components/UserLayout";
import { useAuth, useDb } from "@/firebase";
import { quizNotice } from "@/lib/academic-hold";
import {gkCompetitionLabel,gkAccessLabel,type GKCompetitionMode} from "@/lib/season";

type Coverage={gk?:boolean;access?:string;competitionMode?:GKCompetitionMode;studentId:string;admission:boolean;end:number;id:string;student:string;start:number;revision:string;
  references:Array<{mock:string;set:string;date:string;title:string}>};
type Score = { id: string; student: string; score: number; date: string };

function History({ uid }: { uid: string }) {
  const db = useDb();
  const { user } = useAuth();
  const [coverage,setCoverage]=useState<Coverage[]>([]);
  const [coverageFailed,setCoverageFailed]=useState(false);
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
      const upcoming:Coverage[]=[];
      const rows = await Promise.all(
        children.docs.map(async (child) => {
          const student =
            typeof child.get("name") === "string"
              ? child.get("name")
              : "Student";
          const scores: Score[] = [];
          try{
            const response=await fetch('/api/student/quizclash-v12/curriculum?studentId='+encodeURIComponent(child.id),
              {headers:{Authorization:'Bearer '+token},cache:'no-store'});
            if(!response.ok) throw Error();
            const data=await response.json();
            upcoming.push(...data.rows.map((row:Coverage)=>({...row,student,studentId:child.id})));
          }catch{if(active)setCoverageFailed(true);}
          try{
            const res=await fetch('/api/student/gk?studentId='+encodeURIComponent(child.id),
              {headers:{Authorization:'Bearer '+token},cache:'no-store'});
            if(!res.ok)throw Error();
            const events:Coverage[]=await res.json();
            upcoming.push(...events.filter(e=>e.end>Date.now()).map(e=>({...e,gk:true,student,studentId:child.id,references:[]})));
          }catch{if(active)setCoverageFailed(true);}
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
      if (active) {setScores(rows.flat());setCoverage(upcoming);}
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
      {!coverage.some(c=>c.admission)&&<p>{quizNotice}</p>}
      {coverageFailed&&<p role="status">Upcoming curriculum is unavailable.</p>}
      {coverage.map((event,i)=><article key={event.id+":"+event.studentId} className="rounded border p-4">
        <h2 className="font-semibold">{event.student} · {new Date(event.start).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST</h2>
        {event.gk&&<p>{gkCompetitionLabel(event.competitionMode)} · {gkAccessLabel(event.access)} · Independent leaderboard · No annual championship impact</p>}
        <p>Competition {event.id} · Revision {event.revision}</p>
        {event.admission&&<QuizAttempt gk={event.gk} eventId={event.id} studentId={event.studentId} start={event.start} end={event.end}/>}
        <ul>{event.references.map(r=><li key={r.mock} className="mt-2">
          <strong>{r.title}</strong>
          <p>Mock {r.mock} · Set {r.set} · {new Date(r.date).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'})}</p>
        </li>)}</ul>
      </article>)}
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
