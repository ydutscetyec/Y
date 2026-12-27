"use client";

import { Link } from "@/components/ui/link";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { keyOf, useCart, useMounted } from "@/lib/cart/store";
import { peso } from "@/lib/money";
import { CartLineView, useCartTotals } from "./cart-line";

export function CartDrawer() {
  const { open, setOpen } = useCart();
  const mounted = useMounted();
  const { lines, total, blocked } = useCartTotals();
  const close = () => setOpen(false);
  return (
    <Sheet open={open} onOpenChange={setOpen} title="Your cart">
      {!mounted || lines.length === 0 ? (
        <div className="grid justify-items-start gap-4 px-5 py-8">
          <p className="text-muted">Nothing here yet. Pick a product and make it yours.</p>
          <Button asChild onClick={close}><Link href="/shop">Explore products</Link></Button>
        </div>
      ) : (
        <div className="flex min-h-full flex-col">
          <ul className="flex-1 divide-y divide-line px-5">{lines.map((l) => <CartLineView key={keyOf(l)} line={l} compact onNavigate={close} />)}</ul>
          <div className="sticky bottom-0 grid gap-3 border-t border-line bg-white px-5 pb-5 pt-4">
            <div className="flex justify-between font-display text-lg font-bold text-navy"><span>Subtotal</span><span className="tabular">{peso(total)}</span></div>
            {blocked && <p className="text-sm text-bad">Fix the item marked above before checking out.</p>}
            <Button asChild size="lg" onClick={close}><Link href="/checkout">Checkout</Link></Button>
            <Button asChild variant="quiet" onClick={close}><Link href="/cart">View cart</Link></Button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
