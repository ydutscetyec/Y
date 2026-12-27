"use client";

import { Link } from "@/components/ui/link";
import { useCatalog } from "@/components/layout/catalog-context";
import { Button } from "@/components/ui/button";
import { Empty, Skeleton } from "@/components/ui/misc";
import { keyOf, useMounted } from "@/lib/cart/store";
import { depositFor } from "@/lib/catalog/pricing";
import { peso } from "@/lib/money";
import { CartLineView, useCartTotals } from "./cart-line";

export function CartPage() {
  const mounted = useMounted();
  const { payment } = useCatalog();
  const { lines, total, count, blocked } = useCartTotals();
  if (!mounted) return <div className="wrap grid gap-5 py-14"><Skeleton className="h-12 w-60" /><Skeleton className="h-36" /><Skeleton className="h-36" /></div>;
  if (!lines.length)
    return (
      <div className="wrap py-14"><h1 className="mb-8 text-h1">Your cart</h1>
        <Empty title="Your cart is empty" action={<Button asChild><Link href="/shop">Explore products</Link></Button>}>Design a keychain or clicker and it will show up here, exactly as you made it.</Empty>
      </div>
    );
  const { due, balance } = depositFor(total, payment);
  return (
    <div className="wrap py-12 lg:py-16">
      <h1 className="text-h1">Your cart</h1>
      <div className="mt-8 grid gap-x-14 gap-y-8 lg:grid-cols-[1fr_22rem]">
        <ul className="divide-y divide-line border-y border-line">{lines.map((l) => <CartLineView key={keyOf(l)} line={l} />)}</ul>
        <aside className="self-start rounded-lg bg-soft p-6 lg:sticky lg:top-24" aria-label="Order summary">
          <h2 className="text-h3">Summary</h2>
          <dl className="tabular mt-4 grid gap-2.5 text-[0.95rem]">
            <div className="flex justify-between"><dt className="text-muted">{count} {count === 1 ? "piece" : "pieces"}</dt><dd>{peso(total)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Pickup</dt><dd>Free</dd></div>
            <div className="mt-1 flex justify-between border-t border-line pt-3.5 font-display text-lg font-bold text-navy"><dt>Total</dt><dd>{peso(total)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Down payment ({payment.depositPercent}%)</dt><dd className="font-semibold">{peso(due)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Due at pickup</dt><dd>{peso(balance)}</dd></div>
          </dl>
          {blocked && <p className="mt-4 text-sm text-bad">Fix the item marked in your cart before checking out.</p>}
          {blocked ? <Button size="lg" className="mt-6 w-full" disabled>Checkout</Button> : <Button asChild size="lg" className="mt-6 w-full"><Link href="/checkout">Checkout</Link></Button>}
          <Button asChild variant="quiet" className="mt-3 w-full"><Link href="/shop">Continue shopping</Link></Button>
        </aside>
      </div>
    </div>
  );
}
