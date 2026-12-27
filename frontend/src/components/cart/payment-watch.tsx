"use client";

import { CircleCheck, LoaderCircle } from "lucide-react";
import { Link } from "@/components/ui/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { peso } from "@/lib/money";

export function PaymentWatch({ number, initial, settled }: { number: string; initial: { status: string; amountPaid: number; balance: number }; settled: boolean }) {
  const [o, setO] = useState(initial);
  const [tries, setTries] = useState(0);
  const done = settled || o.status !== "pending_payment";
  useEffect(() => {
    if (done || tries > 40) return;
    const t = setTimeout(async () => {
      const r = await fetch(`/api/orders/${encodeURIComponent(number)}/status`, { cache: "no-store" }).catch(() => null);
      if (r?.ok) setO(await r.json());
      setTries((n) => n + 1);
    }, tries < 10 ? 2000 : 5000);
    return () => clearTimeout(t);
  }, [tries, done, number]);
  return (
    <div className="wrap grid min-h-[34rem] place-items-center py-16">
      <div className="grid max-w-lg justify-items-center text-center" aria-live="polite">
        {done ? <CircleCheck className="size-14 text-ok" strokeWidth={1.6} aria-hidden /> : <LoaderCircle className="size-12 animate-spin text-blue" strokeWidth={1.6} aria-hidden />}
        <h1 className="mt-6 text-h2">{done ? "Payment received" : tries > 12 ? "Still waiting for confirmation" : "Confirming your payment"}</h1>
        <p className="mt-3 text-lead text-muted">
          {done
            ? <>We have {peso(o.amountPaid)} for order <b className="text-ink">{number}</b>. {o.balance > 0 ? `${peso(o.balance)} is due at pickup.` : "It's fully paid."}</>
            : <>We&apos;re checking with PayMongo about order <b className="text-ink">{number}</b>. {tries > 12 ? "This can take a few minutes. You can leave this page; the order updates by itself." : "This usually takes a few seconds."}</>}
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3"><Button asChild><Link href={`/account/orders/${number}`}>View order</Link></Button><Button asChild variant="outline"><Link href="/shop">Keep shopping</Link></Button></div>
      </div>
    </div>
  );
}
