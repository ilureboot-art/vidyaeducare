'use client';

import { useState } from 'react';
import { useAuth } from '@/firebase';
import { Button } from '@/components/ui/button';

const operations = {
  curriculum: { label: 'Verify curriculum', route: 'schedule/curriculum-v2', fields: 'planId, sourceUrl, languageCode, chapterIds, confirmedOfficialSource' },
  question: { label: 'Verify question', route: 'question-bank/verify-v2', fields: 'questionId, curriculumId (the annual plan ID)' },
  access: { label: 'Schedule access override', route: 'schedule/policy-v2', fields: 'planId, access, effectiveFrom' },
  publish: { label: 'Publish annual assessments', route: 'schedule/publish-v2', fields: 'planId, questionIds (20 arrays of 25 distinct question IDs)' },
  expiry: { label: 'Process expired assessments', route: 'schedule/expire-v2', fields: 'No input required' },
  perTest: { label: 'Preview per-test settlement', route: 'reward-eligibility/settle-v2', fields: 'Assessment ID' },
  monthly: { label: 'Preview Monthly Topper', route: 'reward-eligibility/monthly-v2', fields: 'month in YYYY-MM format' },
  monthlyReview: { label: 'Record Monthly Topper review', route: 'reward-eligibility/monthly-v2', fields: 'month, revision from preview' },
  migration: { label: 'Preview Phase 3 migration', route: 'payments/phase3-migration', fields: 'No input required' },
} as const;

export default function AssessmentReviewPage() {
  const { user } = useAuth();
  const [operation, setOperation] = useState<keyof typeof operations>('curriculum');
  const [input, setInput] = useState('');
  const [output, setOutput] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!user || busy) return;
    setBusy(true);
    setOutput('');
    try {
      const monthly = operation === 'monthly';
      const previewTest = operation === 'perTest';
      const readOnly = monthly || previewTest || operation === 'migration';
      const parameter = monthly ? 'month' : 'testId';
      const path = operations[operation].route + (monthly || previewTest ? `?${parameter}=${encodeURIComponent(input.trim())}` : '');
      const response = await fetch(`/api/admin/${path}`, {
        method: readOnly ? 'GET' : 'POST',
        headers: { Authorization: `Bearer ${await user.getIdToken()}`, 'Content-Type': 'application/json' },
        body: readOnly || operation === 'expiry' ? undefined : JSON.stringify(JSON.parse(input)),
        cache: 'no-store',
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      setOutput(JSON.stringify(body, null, 2));
    } catch (error) { setOutput(error instanceof Error ? error.message : 'Request failed.'); }
    finally { setBusy(false); }
  }

  return <main className="mx-auto max-w-3xl space-y-4 p-6">
    <h1 className="text-2xl font-semibold">V2 assessment review</h1>
    <label htmlFor="operation">Action</label>
    <select id="operation" value={operation} disabled={busy} className="block rounded border bg-background p-2"
      onChange={event => { setOperation(event.target.value as keyof typeof operations); setInput(''); setOutput(''); }}>
      {Object.entries(operations).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}
    </select>
    <label htmlFor="input">{['monthly', 'perTest', 'expiry', 'migration'].includes(operation) ? '' : 'JSON fields: '}{operations[operation].fields}</label>
    <textarea id="input" value={input} disabled={busy} onChange={event => setInput(event.target.value)}
      className="block min-h-32 w-full rounded border bg-background p-3 font-mono" />
    <Button disabled={busy || (!input && operation !== 'expiry' && operation !== 'migration') || !user} onClick={() => void submit()}>{operations[operation].label}</Button>
    {output && <pre role="status" className="max-h-96 overflow-auto whitespace-pre-wrap rounded border p-3">{output}</pre>}
  </main>;
}
