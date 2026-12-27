"use client";

import { PackageCheck, X } from "lucide-react";
import { Link } from "@/components/ui/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useSession } from "@/components/layout/session";
import { peso } from "@/lib/money";

const KEY = "yt-pickup-hidden";
const hidden = (): string[] => { try { return JSON.parse(sessionStorage.getItem(KEY) ?? "[]"); } catch { return []; } };

/** Tells a customer their order is waiting, whichever page they open. */
export function PickupBanner() {
  const { updates } = useSession();
  const path = usePathname();
  const [, again] = useState(0);
  // `updates` only arrives in the browser, so reading storage here can't differ from the server
  const ready = updates?.ready.length ? updates.ready.filter((r) => !hidden().includes(r.number)) : [];
  if (!ready.length || /^\/(orders|account\/orders|checkout|login|register)/.test(path)) return null;
  const [first] = ready;
  return (
    <div role="status" className="bg-ok text-white">
      <div className="wrap flex items-center gap-3 py-2.5 text-[0.95rem]">
        <PackageCheck className="size-5 shrink-0" aria-hidden />
        <p className="min-w-0 flex-1"><b className="font-semibold">{ready.length === 1 ? `Order ${first.number} is ready for pickup.` : `${ready.length} of your orders are ready for pickup.`}</b>{ready.length === 1 && first.balance > 0 && ` Bring ${peso(first.balance)}.`} <Link href={ready.length === 1 ? `/account/orders/${first.number}` : "/orders"} className="whitespace-nowrap font-semibold underline underline-offset-4">See where and when</Link></p>
        <button type="button" aria-label="Hide this message" className="grid size-9 shrink-0 place-items-center rounded-md hover:bg-white/15" onClick={() => { try { sessionStorage.setItem(KEY, JSON.stringify([...hidden(), ...ready.map((r) => r.number)])); } catch { /* it comes back on the next page */ } again((n) => n + 1); }}><X className="size-4.5" /></button>
      </div>
    </div>
  );
}
