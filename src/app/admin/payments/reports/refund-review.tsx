"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/firebase";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type Review = {
  id: string;
  transactionId: string;
  amountPaise: number;
  reason: string;
  payment: { originalPaise: number; invoiceNumber: string | null };
  studentIds: string[];
  commissions: unknown[];
};

const money = (paise: number) => new Intl.NumberFormat("en-IN", {
  style: "currency", currency: "INR",
}).format(paise / 100);

export function RefundReview() {
  const { user } = useAuth();
  const [rows, setRows] = useState<Review[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const operation = useRef({ fingerprint: "", id: "" });

  const request = useCallback(async (body?: object, next?: string) => {
    if (!user) throw new Error("Sign in as a finance administrator.");
    const response = await fetch("/api/admin/payments/refund-review" + (next ? "?cursor=" + encodeURIComponent(next) : ""), {
      headers: { Authorization: "Bearer " + await user.getIdToken(), "Content-Type": "application/json" },
      method: body ? "POST" : "GET",
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Refund review failed.");
    return result;
  }, [user]);

  const load = useCallback(async (next?: string) => {
    const result = await request(undefined, next);
    setRows(result.rows);
    setCursor(result.nextCursor);
  }, [request]);

  useEffect(() => {
    if (user) void load().catch((error) => setMessage(error.message));
  }, [user, load]);

  async function perform(action: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try { await action(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Refund review failed."); }
    finally { setBusy(false); }
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const amount = String(values.get("amount"));
    if (!/^\d+(\.\d{1,2})?$/.test(amount)) {
      setMessage("Enter a rupee amount with at most two decimal places.");
      return;
    }
    const payload = {
      transactionId: String(values.get("transactionId")).trim(),
      amountPaise: Math.round(Number(amount) * 100), reason: values.get("requestReason"),
    };
    const fingerprint = JSON.stringify(payload);
    if (operation.current.fingerprint !== fingerprint) {
      operation.current = { fingerprint, id: crypto.randomUUID() };
    }
    await perform(async () => {
      await request({ action: "CREATE", operationId: operation.current.id, ...payload });
      operation.current = { fingerprint: "", id: "" };
      form.reset();
      await load();
      setMessage("Request recorded for finance review.");
    });
  }

  async function review(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement;
    const reason = new FormData(event.currentTarget).get("reviewReason");
    await perform(async () => {
      const result = await request({ action: submitter.value, id, reason });
      await load();
      setMessage(`Request ${result.status.toLowerCase()}.`);
    });
  }

  return <Card>
    <CardHeader><CardTitle>Partial refund review</CardTitle></CardHeader>
    <CardContent className="space-y-4">
      <p className="text-sm text-muted-foreground">Approval records a finance decision. Refund execution is disabled.</p>
      <form onSubmit={create} className="grid gap-2 sm:grid-cols-3">
        <label>Purchase transaction ID<input className="block w-full rounded border p-2" name="transactionId" required maxLength={128} /></label>
        <label>Refund amount (₹)<input className="block w-full rounded border p-2" name="amount" inputMode="decimal" required /></label>
        <label>Request reason<input className="block w-full rounded border p-2" name="requestReason" required maxLength={1000} /></label>
        <Button disabled={busy || !user}>Create review request</Button>
      </form>
      <p role="status">{message}</p>
      <h3 className="font-semibold">Pending requests</h3>
      {rows.length === 0 && <p>No pending requests on this page.</p>}
      {rows.map((row) => <section key={row.id} className="space-y-2 rounded border p-3">
        <p className="break-all">{row.transactionId} · {money(row.amountPaise)} of {money(row.payment.originalPaise)}</p>
        <p>{row.reason}</p>
        <details><summary>Purchase and commission snapshots</summary>
          <pre className="overflow-auto text-xs">{JSON.stringify({ payment: row.payment, studentIds: row.studentIds, commissions: row.commissions }, null, 2)}</pre>
        </details>
        <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => void review(event, row.id)}>
          <label>Review reason<input className="block rounded border p-2" name="reviewReason" required maxLength={1000} /></label>
          <Button value="APPROVE" disabled={busy}>Approve</Button>
          <Button value="REJECT" variant="outline" disabled={busy}>Reject</Button>
        </form>
      </section>)}
      <div className="flex gap-2">
        <Button variant="outline" disabled={busy} onClick={() => void perform(() => load())}>Refresh queue</Button>
        <Button variant="outline" disabled={busy || !cursor} onClick={() => void perform(() => load(cursor!))}>Next page</Button>
      </div>
    </CardContent>
  </Card>;
}
