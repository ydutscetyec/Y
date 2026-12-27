import { Link } from "@/components/ui/link";
import { Badge } from "@/components/ui/misc";
import { formatDate, peso } from "@/lib/money";
import type { OrderSnapshot } from "@/lib/server/orders";
import { ORDER_STATUS, paidLabel, type OrderStatus } from "@/lib/status";
import { SnapshotArt } from "./order-item";

export interface OrderRow { order_number: string; status: OrderStatus; created_at: string; total: number; amount_paid: number; balance: number; deposit_due: number; first: OrderSnapshot; pieces: number; checking: boolean; news?: { title: string; body: string; at: string } | null }

export function OrderCard({ o }: { o: OrderRow }) {
  const paid = o.checking ? { label: "Payment being checked", tone: "blue" as const } : paidLabel(o), s = ORDER_STATUS[o.status];
  return (
    <li className="relative grid grid-cols-[6.5rem_1fr] gap-x-5 py-5 sm:grid-cols-[8.5rem_1fr_auto] sm:items-center">
      <div className="grid h-22 place-items-center rounded-md bg-soft p-2"><SnapshotArt s={o.first} /></div>
      <div className="min-w-0">
        <Link href={`/account/orders/${o.order_number}`} className="font-display font-bold text-navy after:absolute after:inset-0 hover:text-blue">{o.order_number}</Link>
        <p className="text-sm text-muted">{formatDate(o.created_at)}, {o.pieces} {o.pieces === 1 ? "piece" : "pieces"}</p>
        <div className="mt-2 flex flex-wrap gap-1.5"><Badge tone={s.tone}>{s.label}</Badge>{o.status !== "cancelled" && <Badge tone={paid.tone}>{paid.label}</Badge>}</div>
      </div>
      <div className="tabular col-start-2 mt-2 text-[0.95rem] sm:col-start-3 sm:mt-0 sm:text-right"><p className="font-semibold">{peso(o.total)}</p>{o.balance > 0 && o.status !== "cancelled" && <p className="text-sm text-muted">{peso(o.balance)} left to pay</p>}</div>
    </li>
  );
}
