"use client";

import { Check, Clock, Copy, ImageUp } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/layout/session";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { Notice } from "@/components/ui/misc";
import { cn } from "@/lib/cn";
import { peso } from "@/lib/money";
import { METHOD } from "@/lib/status";
import { shrinkPhoto } from "@/lib/upload";

type Wallet = { method: "gcash" | "maya"; name: string; number: string; qr: string };
interface Props {
  number: string; wallets: Wallet[]; depositLeft: number; balance: number; depositPaid: boolean; allowFull: boolean; wide: boolean;
  start: { method?: string; full: boolean };
  checking: { id: string; amount: number; method: string; reference: string; at: string } | null;
  refused: { amount: number; reason: string } | null;
}
const spaced = (n: string) => (/^09\d{9}$/.test(n) ? `${n.slice(0, 4)} ${n.slice(4, 7)} ${n.slice(7)}` : n);

function CopyButton({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" aria-label={`Copy ${label}`} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-line bg-white px-3 text-sm font-semibold text-navy hover:border-blue hover:text-blue"
      onClick={async () => {
        try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 2000); } catch { toast.error(`Couldn't copy. The ${label} is ${value}.`); }
      }}>{done ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}{done ? "Copied" : "Copy"}</button>
  );
}

/** Send the money in your own app, then show us the receipt. Someone at the shop confirms it. */
export function ProofPanel({ number, wallets, depositLeft, balance, depositPaid, allowFull, wide, start, checking, refused }: Props) {
  const router = useRouter(), { refresh } = useSession();
  const [method, setMethod] = useState(wallets.find((w) => w.method === start.method)?.method ?? wallets[0]?.method);
  const [full, setFull] = useState(start.full && allowFull);
  const [picture, setPicture] = useState<{ file: File; url: string } | null>(null);
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false), [reading, setReading] = useState(false), [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => () => { if (picture) URL.revokeObjectURL(picture.url); }, [picture]);

  if (checking)
    return (
      <section id="pay" aria-label="Payment being checked" className={cn("scroll-mt-28 rounded-lg bg-sky p-6", wide && "mt-8")}>
        <p className="flex items-center gap-2.5 font-display text-h3 font-bold text-navy"><Clock className="size-5.5 shrink-0 text-blue" aria-hidden />We&apos;re checking your payment</p>
        <p className="mt-2 max-w-[60ch] text-[0.95rem]">You sent {peso(checking.amount)} by {METHOD[checking.method]}, reference {checking.reference}. We check each payment by hand, and this page changes once it&apos;s confirmed.</p>
        <p className="mt-3 text-sm text-muted">Sent {checking.at}. <a href={`/api/payments/${checking.id}/proof`} target="_blank" rel="noreferrer" className="font-semibold text-blue hover:underline">See your receipt</a></p>
      </section>
    );

  const w = wallets.find((x) => x.method === method) ?? wallets[0], app = METHOD[w.method];
  const amount = depositPaid || full ? balance : depositLeft;

  async function choose(file?: File) {
    if (!file) return;
    setError(null);
    setReading(true); // a big photo takes a slow phone a moment
    try {
      const small = await shrinkPhoto(file, 2000); // small print on a receipt has to stay readable
      setPicture({ file: small, url: URL.createObjectURL(small) });
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setReading(false);
    }
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!picture) return setError("Add a screenshot of your receipt first.");
    setBusy(true);
    setError(null);
    const body = new FormData();
    body.set("method", w.method);
    body.set("amount", depositPaid ? "balance" : full ? "full" : "deposit");
    body.set("reference", reference);
    body.set("file", picture.file);
    const r = await fetch(`/api/orders/${encodeURIComponent(number)}/proof`, { method: "POST", body }).catch(() => null);
    const j = await r?.json().catch(() => null);
    setBusy(false);
    if (!r?.ok) return setError(j?.error ?? "Your receipt wasn't sent. Check your connection and try again. What you entered is still here.");
    toast.success("Receipt sent. We'll check it and let you know.");
    void refresh();
    router.refresh();
  }

  return (
    <section id="pay" aria-labelledby="pay-title" className={cn("scroll-mt-28 rounded-lg bg-soft p-5 sm:p-6", wide && "mt-8")}>
      <h2 id="pay-title" className="text-h3">{depositPaid ? "Pay the remaining balance" : "Pay the down payment"}</h2>
      {depositPaid && <p className="mt-1 text-sm text-muted">Send it now, or pay when you pick up your order.</p>}
      {refused && <Notice tone="bad" className="mt-4"><b className="font-semibold">We couldn&apos;t confirm your {peso(refused.amount)} payment.</b> {refused.reason} You can send a new receipt below.</Notice>}
      <form onSubmit={submit} className={cn("mt-5 grid gap-6", wide && "lg:grid-cols-2 lg:gap-10")}>
        <div>
          <h3 className="text-base"><span className="mr-2 text-faint">1</span>Send {peso(amount)}</h3>
          {wallets.length > 1 && (
            <div role="radiogroup" aria-label="Send with" className="mt-3 flex gap-1 rounded-md border border-line bg-white p-1">
              {wallets.map((x) => <button key={x.method} type="button" role="radio" aria-checked={x.method === w.method} onClick={() => setMethod(x.method)} className={cn("flex-1 rounded-[5px] px-3 py-2 text-sm font-semibold transition-colors duration-150", x.method === w.method ? "bg-blue text-white" : "text-muted hover:text-navy")}>{METHOD[x.method]}</button>)}
            </div>
          )}
          <dl className="mt-3 divide-y divide-line rounded-md border border-line bg-white px-4">
            <div className="flex items-center justify-between gap-3 py-3"><div className="min-w-0"><dt className="text-sm text-muted">{app} number</dt><dd className="tabular font-display text-lg font-bold text-navy">{spaced(w.number)}</dd></div><CopyButton value={w.number} label={`${app} number`} /></div>
            <div className="py-3"><dt className="text-sm text-muted">Account name</dt><dd className="font-semibold text-navy">{w.name}</dd></div>
            <div className="flex items-center justify-between gap-3 py-3"><div><dt className="text-sm text-muted">Amount</dt><dd className="tabular font-display text-lg font-bold text-navy">{peso(amount)}</dd></div><CopyButton value={(amount / 100).toFixed(2)} label="amount" /></div>
          </dl>
          {!depositPaid && allowFull && balance > depositLeft && <label className="mt-3 flex items-center gap-2.5 text-[0.95rem]"><input type="checkbox" className="size-5 accent-[var(--color-blue)]" checked={full} onChange={(e) => setFull(e.target.checked)} />Pay the full {peso(balance)} instead</label>}
          {w.qr && (
            <details className="group mt-3 rounded-md border border-line bg-white" open={wide}>
              <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-navy">Or scan the {app} QR code</summary>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <a href={w.qr} target="_blank" rel="noreferrer" className="block px-4 pb-4"><img src={w.qr} alt={`${app} QR code for ${w.name}`} className="mx-auto max-h-72 w-auto rounded-[5px]" /></a>
            </details>
          )}
          <p className="mt-3 text-sm text-muted">Check that the name matches before you send.</p>
        </div>
        <div className="grid content-start gap-4">
          <h3 className="text-base"><span className="mr-2 text-faint">2</span>Upload your receipt</h3>
          <button type="button" onClick={() => input.current?.click()} className={cn("grid w-full place-items-center gap-2 overflow-hidden rounded-md border bg-white text-center transition-colors duration-150 hover:border-blue", picture ? "border-line p-3" : "min-h-36 border-dashed border-faint/60 p-6")}
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void choose(e.dataTransfer.files[0]); }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {picture ? <><img src={picture.url} alt="Your receipt" className="max-h-64 w-auto rounded-[5px]" /><span className="text-sm font-semibold text-blue">Choose another picture</span></>
              : <><ImageUp className="size-7 text-blue" aria-hidden /><span className="font-semibold text-navy">{reading ? "Preparing your picture…" : "Add a screenshot of the receipt"}</span><span className="text-sm text-muted">It should show the amount and the reference number.</span></>}
          </button>
          <input ref={input} id="proof-file" type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-label="Receipt picture" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void choose(f); }} />
          <Field id="reference" label="Reference number" hint={`Copy it from the ${app} receipt.`}><Input id="reference" value={reference} onChange={(e) => setReference(e.target.value)} required maxLength={60} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="9021 884 312 456" className="tabular" /></Field>
          {error && <Notice tone="bad">{error}</Notice>}
          <Button type="submit" size="lg" loading={busy} disabled={reading}>Send proof of payment</Button>
        </div>
      </form>
    </section>
  );
}
