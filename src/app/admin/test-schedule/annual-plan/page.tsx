'use client';

import { useState } from 'react';
import { useAuth } from '@/firebase';

export default function AnnualPlanPage() {
  const { user } = useAuth();
  const [input, setInput] = useState('');
  const [preview, setPreview] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(previewOnly: boolean) {
    if (!user || busy) return;
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch(`/api/admin/schedule/annual-plan${previewOnly ? '?preview=1' : ''}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${await user.getIdToken()}`, 'Content-Type': 'application/json' },
        body: input,
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error);
      if (previewOnly) setPreview(JSON.stringify(payload.draft, null, 2));
      else setMessage(`Draft saved. Plan ID ${payload.id}`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to submit annual plan.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-6">
      <h1 className="text-2xl font-bold">Annual academic plan</h1>
      <p>Use official textbook chapter IDs in textbook order. Enter 20 slot dates and times in Asia/Kolkata, two per month from June through March.</p>
      <label htmlFor="annual-plan">Plan JSON with startYear, standard, medium, parentSubjectId, chapterIds and dates</label>
      <textarea id="annual-plan" className="block min-h-52 w-full rounded border bg-background p-3 font-mono"
        value={input} onChange={event => { setInput(event.target.value); setPreview(''); }} />
      <div className="flex gap-4">
        <button type="button" disabled={!user || busy || !input} onClick={() => void submit(true)}>Preview schedule</button>
        <button type="button" disabled={!user || busy || !preview} onClick={() => void submit(false)}>Save draft</button>
      </div>
      {message && <p role="status">{message}</p>}
      {preview && <pre className="max-h-96 overflow-auto rounded border p-3">{preview}</pre>}
    </main>
  );
}
