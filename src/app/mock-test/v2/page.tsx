'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/firebase';
import ProtectedRoute from '@/components/ProtectedRoute';
import { Button } from '@/components/ui/button';

type Session = { deadline: number; serverNow: number; questions: { text: string; options: string[] }[]; choices: number[] };
type Result = { percentage: number; correct: number; incorrect: number; unanswered: number; seconds: number; completedAt: string; testId: string };
type PerformanceRow = { id: string; correct: number; incorrect: number; unanswered: number; accuracy: number | null };
type Catalog = { performance?: Record<string, PerformanceRow[]>; tests: { id: string; startsAt: string; subjectId: string }[]; results: Result[] };

function AssessmentHub() {
  const { user } = useAuth();
  const [studentId, setStudent] = useState('');
  const [students, setStudents] = useState<{ id: string; name: string }[]>([]);
  const [catalog, setCatalog] = useState<Catalog>();
  const [active, setActive] = useState<{ id: string; value: Session; localDeadline: number }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Result>();
  const [seconds, setSeconds] = useState(0);

  async function send(path = '', body?: object) {
    if (!user) throw new Error('Sign in to continue.');
    const response = await fetch(`/api/mock-test/v2${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${await user.getIdToken()}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    return data;
  }

  useEffect(() => {
    if (!user) return;
    let current = true;
    send(studentId ? `?studentId=${encodeURIComponent(studentId)}` : '').then(data => {
      if (!current) return;
      if (studentId) setCatalog(data);
      else setStudents(data.students);
    }).catch(error => { if (current) setError(error.message); });
    return () => { current = false; };
  }, [user, studentId, result]);

  async function action(id: string, kind: 'start' | 'save' | 'submit', choices?: number[]) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const data = await send('', { studentId, testId: id, action: kind, choices });
      if (data.result) { setResult(data.result); setActive(undefined); }
      else if (kind === 'start') {
        const localDeadline = Date.now() + data.deadline - data.serverNow;
        setSeconds(Math.ceil((localDeadline - Date.now()) / 1000));
        setActive({ id, value: data, localDeadline });
      } else if (active && choices) {
        setActive({ ...active, value: { ...active.value, choices } });
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Assessment request failed.');
    } finally { setBusy(false); }
  }

  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((active.localDeadline - Date.now()) / 1000));
      setSeconds(remaining);
      if (!remaining && !busy) {
        clearInterval(timer);
        void action(active.id, 'submit');
      }
    }, 500);
    return () => clearInterval(timer);
  }, [active, busy]);

  return <main className="mx-auto max-w-3xl space-y-5 p-6">
    <h1 className="text-2xl font-bold">MockArena assessments</h1>
    {error && <p role="alert">{error}</p>}
    {!active && <>
      <label htmlFor="v2-student">Student</label>
      <select id="v2-student" className="block rounded border bg-background p-2" value={studentId} disabled={busy}
        onChange={event => { setStudent(event.target.value); setCatalog(undefined); setResult(undefined); }}>
        <option value="">Choose a student</option>
        {students.map(student => <option key={student.id} value={student.id}>{student.name}</option>)}
      </select>
      {catalog && <ul className="space-y-3">
        {catalog.tests.map(test => <li key={test.id}>
          {test.subjectId} · {new Date(test.startsAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST{' '}
          <Button disabled={busy} onClick={() => void action(test.id, 'start')}>Open assessment</Button>
        </li>)}
      </ul>}
      {catalog && !catalog.tests.length && <p>No upcoming assessments for this student’s standard and medium.</p>}
      {result && <p role="status">Submitted. Score {result.percentage}%.</p>}
      {catalog && <section>
        <h2 className="text-lg font-semibold">Assessment history</h2>
        <ul>{catalog.results.map(row => <li key={row.testId}>
          {row.percentage}% · {row.correct} correct · {row.incorrect} incorrect · {row.unanswered} unanswered · {row.seconds} seconds
        </li>)}</ul>
      </section>}
      {catalog?.performance && Object.entries(catalog.performance).map(([scope, rows]) => <section key={scope}>
        <h2 className="text-lg font-semibold">Performance by {scope}</h2>
        <ul>{rows.map(row => <li key={row.id}>
          {row.id} · {row.correct} correct · {row.incorrect} incorrect · {row.unanswered} unanswered
          {row.accuracy !== null && ` · ${row.accuracy.toFixed(1)}% accuracy`}
          {scope === 'concept' && row.accuracy !== null && (row.accuracy >= 80 ? ' · Strong' : row.accuracy < 50 ? ' · Needs practice' : '')}
        </li>)}</ul>
      </section>)}
    </>}
    {active && <>
      <p>{seconds} seconds remaining</p>
      {active.value.questions.map((question, index) => <fieldset key={index} disabled={busy || !seconds} className="space-y-2">
        <legend>{index + 1}. {question.text}</legend>
        {question.options.map((option, choice) => <label key={choice} className="block">
          <input type="radio" name={`question-${index}`} checked={active.value.choices[index] === choice}
            onChange={() => {
              const answers = [...active.value.choices];
              answers[index] = choice;
              void action(active.id, 'save', answers);
            }} />{' '}{option}
        </label>)}
      </fieldset>)}
      <Button disabled={busy} onClick={() => void action(active.id, 'submit', active.value.choices)}>Submit assessment</Button>
    </>}
  </main>;
}

export default function AssessmentPage() {
  return <ProtectedRoute><AssessmentHub /></ProtectedRoute>;
}
