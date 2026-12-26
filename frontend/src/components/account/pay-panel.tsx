"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/misc";
import { peso } from "@/lib/money";

/** Pay a deposit that didn't go through, or clear the balance before pickup. */
export function PayPanel({ number, depositLeft, balance, depositPaid, gcash, maya }: { number: string; depositLeft: number; balance: number; depositPaid: boolean; gcash: boolean; maya: boolean }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [full, setFull] = useState(false);
  const amount = depositPaid || full ? balance : depositLeft;
  async function pay(method: "gcash" | "maya") {
    setBusy(method);
    setError(null);
    const r = await fetch(`/api/orders/${encodeURIComponent(number)}/pay`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ method, amount: depositPaid ? "balance" : full ? "full" : "deposit" }) }).catch(() => null);
    const j = await r?.json().catch(() => null);
    if (r?.ok) return window.location.assign(j.redirectUrl);
    setError(j?.error ?? "We couldn't reach the server. Try again.");
    setBusy(null);
  }
  return (
    <div className="rounded-lg bg-soft p-6">
      <h2 className="text-h3">{depositPaid ? "Remaining balance" : "Down payment"}</h2>
      <p className="tabular mt-1 font-display text-3xl font-extrabold text-navy">{peso(amount)}</p>
      <p className="mt-1 text-sm text-muted">{depositPaid ? "Pay it now, or when you pick up your order." : "Production starts once this is confirmed."}</p>
      {!depositPaid && balance > depositLeft && <label className="mt-4 flex items-center gap-2.5 text-[0.95rem]"><input type="checkbox" className="size-5 accent-[var(--color-blue)]" checked={full} onChange={(e) => setFull(e.target.checked)} />Pay the full {peso(balance)} instead</label>}
      {error && <Notice tone="bad" className="mt-4">{error}</Notice>}
      {gcash || maya ? (
        <div className="mt-5 grid gap-2.5">
          {gcash && <Button onClick={() => pay("gcash")} loading={busy === "gcash"} disabled={!!busy}>Pay with GCash</Button>}
          {maya && <Button variant="outline" onClick={() => pay("maya")} loading={busy === "maya"} disabled={!!busy}>Pay with Maya</Button>}
        </div>
      ) : <p className="mt-4 text-sm text-muted">Online payment isn&apos;t available right now.</p>}
    </div>
  );
}
