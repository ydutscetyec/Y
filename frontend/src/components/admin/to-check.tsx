import { ReceiptText } from "lucide-react";
import { Link } from "@/components/ui/link";
import { formatDateTime, peso } from "@/lib/money";
import { METHOD } from "@/lib/status";
import { Panel } from "./ui";

interface Row { id: string; amount: number; method: string; reference: string; created_at: string; order_id: string; order_number: string; customer_name: string }
/** Customers are waiting on these, so they sit above everything else. */
export function ToCheck({ rows, className }: { rows: Row[]; className?: string }) {
  if (!rows.length) return null;
  return (
    <Panel title={`${rows.length} ${rows.length === 1 ? "receipt" : "receipts"} to check`} note="Look for each payment in your GCash or Maya app before you approve it." className={className}>
      <ul className="-my-2 divide-y divide-line">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 py-3 text-sm">
            <div className="flex items-center gap-3"><ReceiptText className="size-5 shrink-0 text-blue" aria-hidden /><div><p><span className="font-semibold text-navy">{r.order_number}</span> <span className="text-muted">{r.customer_name}</span></p><p className="text-xs text-muted">{METHOD[r.method]}, ref. {r.reference}, {formatDateTime(r.created_at)}</p></div></div>
            <div className="flex items-center gap-4"><span className="tabular font-semibold">{peso(r.amount)}</span><Link href={`/admin/orders/${r.order_id}`} className="rounded-md border border-line px-3 py-1.5 font-semibold text-navy hover:border-blue hover:text-blue">Check</Link></div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
