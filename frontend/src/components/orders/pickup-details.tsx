import { PackageCheck } from "lucide-react";
import type { PickupSettings } from "@/lib/catalog/types";
import { cn } from "@/lib/cn";
import { peso } from "@/lib/money";

/** Everything someone needs before leaving the house. */
export function PickupDetails({ pickup, number, balance, message, className, children }: { pickup: PickupSettings; number: string; balance: number; message?: string | null; className?: string; children?: React.ReactNode }) {
  const where = [pickup.locationName, pickup.address].filter(Boolean);
  const usual = !message || message.startsWith("Bring your order number") || message === "Come and get it. Bring your order number.";
  return (
    <div className={cn("rounded-lg bg-ok-soft p-6", className)}>
      <p className="flex items-center gap-2.5 font-display text-h3 font-bold text-ok"><PackageCheck className="size-6 shrink-0" aria-hidden />Ready for pickup</p>
      {!usual && <p className="mt-2 max-w-[60ch]">{message}</p>}
      <dl className="mt-4 grid gap-x-8 gap-y-4 text-[0.95rem] sm:grid-cols-3">
        <div><dt className="text-sm text-muted">Bring</dt><dd className="font-semibold text-navy">Order number {number}{balance > 0 && <span className="tabular block">{peso(balance)} left to pay</span>}</dd></div>
        <div><dt className="text-sm text-muted">Where</dt><dd className="font-semibold text-navy">{where.length ? where.map((w) => <span key={w} className="block">{w}</span>) : "To be confirmed"}</dd></div>
        <div><dt className="text-sm text-muted">When</dt><dd className="font-semibold text-navy">{pickup.hours.length ? pickup.hours.map((h) => <span key={h.days} className="block">{h.days}: {h.time}</span>) : "To be confirmed"}</dd></div>
      </dl>
      {pickup.instructions && <p className="mt-4 max-w-[60ch] text-sm text-muted">{pickup.instructions}</p>}
      {children}
    </div>
  );
}
