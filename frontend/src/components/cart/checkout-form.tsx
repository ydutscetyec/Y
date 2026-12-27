"use client";

import { Lock, MapPin } from "lucide-react";
import { Link } from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ItemArt } from "@/components/shop/item-art";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/form";
import { Empty, Notice } from "@/components/ui/misc";
import { keyOf, useCart, useMounted, type CartLine } from "@/lib/cart/store";
import { showsRing, variantOf } from "@/lib/catalog/design";
import { depositFor } from "@/lib/catalog/pricing";
import type { PaymentSettings, PickupSettings } from "@/lib/catalog/types";
import { cn } from "@/lib/cn";
import { peso } from "@/lib/money";
import { useCartTotals, useLine } from "./cart-line";

function Mini({ line }: { line: CartLine }) {
  const v = useLine(line);
  if (!v) return null;
  return (
    <li className="grid grid-cols-[5rem_1fr_auto] items-center gap-3 py-3">
      <span className="grid h-14 place-items-center rounded-md bg-white p-1.5"><ItemArt design={v.built} colors={v.hex} showRing={showsRing(v.product, line.design)} photo={v.product.generator === "preset" ? v.photo : null} title={v.product.name} /></span>
      <span className="min-w-0 text-sm"><span className="block font-semibold text-navy">{v.product.name}</span><span className="block truncate text-muted">{[line.design.text || (v.product.generator === "preset" ? "" : "Blank"), v.product.variants.length > 1 && variantOf(v.product, line.variantKey)?.name, `quantity ${line.quantity}`].filter(Boolean).join(", ")}</span></span>
      <span className="tabular text-sm font-semibold">{peso(v.total)}</span>
    </li>
  );
}

function Choice({ name, value, checked, onChange, disabled, title, detail, end }: { name: string; value: string; checked: boolean; onChange: () => void; disabled?: boolean; title: string; detail?: string; end?: string }) {
  return (
    <label className={cn("flex items-center gap-3.5 rounded-md border px-4 py-3.5 transition-colors duration-150", checked ? "border-blue bg-sky" : "border-line hover:border-faint", disabled && "cursor-not-allowed opacity-50")}>
      <input type="radio" name={name} value={value} checked={checked} onChange={onChange} disabled={disabled} className="size-5 shrink-0 accent-[var(--color-blue)]" />
      <span className="min-w-0 flex-1"><span className="block font-semibold text-navy">{title}</span>{detail && <span className="block text-sm text-muted">{detail}</span>}</span>
      {end && <span className="tabular font-display font-bold text-navy">{end}</span>}
    </label>
  );
}

export function CheckoutForm({ user, pickup, payment, ways, testMode }: {
  user: { name: string; email: string; phone: string }; pickup: PickupSettings; payment: PaymentSettings; ways: Record<"gcash" | "maya", "proof" | "online" | null>; testMode: boolean;
}) {
  const mounted = useMounted();
  const router = useRouter();
  const { lines, total, blocked } = useCartTotals();
  // stays the same if the button is pressed twice or the request is retried
  const key = useRef<string>(undefined);
  const methods = [
    { id: "gcash", title: "GCash", on: !!ways.gcash },
    { id: "maya", title: "Maya", on: !!ways.maya },
    ...(payment.inPersonEnabled ? [{ id: "in-person", title: "Pay in person", on: true }] : []),
  ];
  const [method, setMethod] = useState(methods.find((m) => m.on)?.id ?? "");
  const [full, setFull] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { due, balance } = depositFor(total, payment);
  const inPerson = method === "in-person", proof = ways[method as "gcash" | "maya"] === "proof";
  const now = full && !inPerson ? total : due;

  if (!mounted) return <div className="min-h-[60vh]" />;
  if (!lines.length && !busy) return <div className="wrap py-14"><Empty title="There's nothing to check out" action={<Button asChild><Link href="/shop">Explore products</Link></Button>}>Add a design to your cart first.</Empty></div>;

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    key.current ??= crypto.randomUUID();
    try {
      const r = await fetch("/api/checkout", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ checkoutKey: key.current, items: lines, name: f.get("name"), email: f.get("email"), phone: f.get("phone"), notes: f.get("notes"), method, payInFull: full }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      useCart.getState().load([]);
      if (j.redirectUrl.startsWith("/")) router.push(j.redirectUrl);
      else window.location.assign(j.redirectUrl);
    } catch (err) {
      setError(err instanceof Error && err.message !== "Failed to fetch" ? err.message : "We couldn't reach the server. Check your connection and try again.");
      setBusy(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  return (
    <div className="wrap py-12 lg:py-16">
      <h1 className="text-h1">Checkout</h1>
      <form onSubmit={submit} className="mt-8 grid gap-x-14 gap-y-10 lg:grid-cols-[1fr_24rem]">
        <div className="grid gap-10">
          {error && <Notice tone="bad">{error}</Notice>}
          <fieldset className="grid gap-5 sm:grid-cols-2">
            <legend className="mb-5 font-display text-h3 font-bold text-navy">Your details</legend>
            <Field id="name" label="Full name" className="sm:col-span-2"><Input id="name" name="name" autoComplete="name" required minLength={2} defaultValue={user.name} /></Field>
            <Field id="email" label="Email"><Input id="email" name="email" type="email" autoComplete="email" required defaultValue={user.email} /></Field>
            <Field id="phone" label="Contact number" hint="We'll message this number when it's ready."><Input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" required defaultValue={user.phone} placeholder="0917 123 4567" /></Field>
            <Field id="notes" label="Order notes" optional className="sm:col-span-2"><Textarea id="notes" name="notes" maxLength={1000} placeholder="Anything we should know before printing" /></Field>
          </fieldset>

          <section aria-labelledby="pickup">
            <h2 id="pickup" className="text-h3">Pickup</h2>
            <div className="mt-4 flex gap-3.5 rounded-md bg-soft p-4">
              <MapPin className="mt-0.5 size-5 shrink-0 text-blue" aria-hidden />
              <div className="text-[0.95rem]">
                <p className="font-semibold text-navy">{pickup.locationName || "Pickup location to be confirmed"}</p>
                {pickup.address && <p className="text-muted">{pickup.address}</p>}
                {pickup.hours.map((h) => <p key={h.days} className="text-muted">{h.days}: {h.time}</p>)}
                {pickup.instructions && <p className="mt-1 text-muted">{pickup.instructions}</p>}
              </div>
            </div>
          </section>

          <fieldset>
            <legend className="mb-4 font-display text-h3 font-bold text-navy">Payment method</legend>
            {!methods.some((m) => m.on) && <Notice tone="warn" className="mb-4">We can&apos;t take payments just yet, so orders can&apos;t be placed right now. Your cart is saved.</Notice>}
            <div className="grid gap-2.5 sm:grid-cols-2">
              {methods.map((m) => <Choice key={m.id} name="method" value={m.id} title={m.title} detail={m.id === "in-person" ? payment.inPersonInstructions || "Hand over the down payment to start production" : ways[m.id as "gcash" | "maya"] === "proof" ? `Send it from your ${m.title} app, then upload the receipt` : m.on ? "Opens PayMongo's secure page" : "Not available right now"} checked={method === m.id} disabled={!m.on} onChange={() => setMethod(m.id)} />)}
            </div>
          </fieldset>

          {!inPerson && (
            <fieldset>
              <legend className="mb-4 font-display text-h3 font-bold text-navy">Amount to pay {proof ? "first" : "now"}</legend>
              <div className="grid gap-2.5">
                <Choice name="amount" value="deposit" title={`${payment.depositPercent}% down payment`} detail={balance > 0 ? `${peso(balance)} is due at pickup` : "This covers the whole order"} end={peso(due)} checked={!full} onChange={() => setFull(false)} />
                {payment.allowFullPayment && balance > 0 && <Choice name="amount" value="full" title="Full amount" detail="Nothing left to pay at pickup" end={peso(total)} checked={full} onChange={() => setFull(true)} />}
              </div>
            </fieldset>
          )}
        </div>

        <aside className="self-start rounded-lg bg-soft p-6 lg:sticky lg:top-24" aria-label="Order summary">
          <h2 className="text-h3">Your order</h2>
          <ul className="mt-3 divide-y divide-line">{lines.map((l) => <Mini key={keyOf(l)} line={l} />)}</ul>
          <dl className="tabular grid gap-2.5 border-t border-line pt-4 text-[0.95rem]">
            <div className="flex justify-between"><dt className="text-muted">Order total</dt><dd>{peso(total)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Remaining balance</dt><dd>{peso(total - now)}</dd></div>
            <div className="mt-1 flex items-baseline justify-between border-t border-line pt-4 font-display font-bold text-navy"><dt>{inPerson ? "Down payment" : proof ? "To send" : "Pay now"}</dt><dd className="text-2xl font-extrabold">{peso(now)}</dd></div>
          </dl>
          <Button type="submit" size="lg" className="mt-6 w-full" loading={busy} disabled={blocked || !method}>{inPerson || proof ? "Place order" : `Pay ${peso(now)}`}</Button>
          {blocked && <p className="mt-3 text-sm text-bad">An item needs attention. <Link href="/cart" className="font-semibold underline">Go to cart</Link></p>}
          <p className="mt-4 flex gap-2 text-sm text-muted"><Lock className="mt-0.5 size-4 shrink-0" aria-hidden />{testMode ? "Test mode: no real money moves." : proof ? "Nothing is charged here. After you place the order we show you where to send the payment." : "We never see your wallet details."}</p>
        </aside>
      </form>
    </div>
  );
}
