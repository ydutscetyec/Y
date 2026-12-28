"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/layout/session";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/misc";
import { Sheet } from "@/components/ui/sheet";

/** For an order nothing has been paid for. It asks first, because a cancelled order can't come back. */
export function CancelOrder({ number, variant = "quiet", className }: { number: string; variant?: "quiet" | "outline"; className?: string }) {
  const router = useRouter(), { refresh } = useSession();
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);

  async function cancel() {
    setBusy(true);
    setError(null);
    const r = await fetch(`/api/orders/${encodeURIComponent(number)}/cancel`, { method: "POST" }).catch(() => null);
    const j = await r?.json().catch(() => null);
    setBusy(false);
    if (!r?.ok && r?.status !== 409) return setError(j?.error ?? "Your order wasn't cancelled. Check your connection and try again.");
    setOpen(false);
    // the order changed in the meantime: say why, and show the page as it is now
    if (!r.ok) toast.error(j?.error ?? "This order can't be cancelled any more.", { duration: 9000 });
    void refresh(); // brings the "Cancelled" message
    router.refresh();
  }

  return (
    <Sheet side="center" title="Cancel this order?" open={open} onOpenChange={(o) => { if (!busy) { setOpen(o); setError(null); } }}
      trigger={<Button size="sm" variant={variant} className={className} aria-label={`Cancel order ${number}`}>Cancel order</Button>}>
      <div className="grid gap-4 p-5">
        <p><b className="tabular font-semibold text-navy">{number}</b> won&apos;t be made, and this can&apos;t be undone. You can place a new order any time.</p>
        <Notice tone="warn">Already sent the money? Keep the order and send us your receipt, so your payment isn&apos;t missed.</Notice>
        {error && <Notice tone="bad">{error}</Notice>}
        <div className="flex flex-wrap justify-end gap-3"><Button variant="outline" disabled={busy} onClick={() => setOpen(false)}>Keep order</Button><Button variant="danger" loading={busy} onClick={cancel}>Yes, cancel order</Button></div>
      </div>
    </Sheet>
  );
}
