import type { Metadata } from "next";
import { Link } from "@/components/ui/link";
import { Badge, Empty, PageHead } from "@/components/ui/misc";
import { formatDateTime, peso } from "@/lib/money";
import { requireUserPage } from "@/lib/server/auth";
import { id, quickAs } from "@/lib/server/quick";
import { KIND, METHOD, paymentLabel } from "@/lib/status";

export const metadata: Metadata = { title: "Payment history", robots: { index: false } };
export default async function Page() {
  const user = await requireUserPage("/account/payments");
  const [rows] = await quickAs(user.id, `select p.id, p.kind, p.method, p.provider, p.failure_reason, p.amount, p.status, p.reference, p.created_at, p.paid_at, o.order_number from payments p join orders o on o.id = p.order_id where o.user_id = ${id(user.id)} order by p.created_at desc limit 200`);
  return (
    <>
      <PageHead title="Payment History" />
      {rows.length ? (
        <ul className="divide-y divide-line border-y border-line">
          {rows.map((p) => { const s = paymentLabel(p as never); return (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-4">
              <div><p className="font-semibold text-navy">{KIND[p.kind]}, <Link href={`/account/orders/${p.order_number}`} className="text-blue hover:underline">{p.order_number}</Link></p><p className="text-sm text-muted">{METHOD[p.method]}, {formatDateTime(p.paid_at ?? p.created_at)}{p.reference && `, ref. ${p.reference}`}</p>{p.provider === "manual" && p.status === "failed" && p.failure_reason && <p className="text-sm text-muted">{p.failure_reason}</p>}</div>
              <div className="flex items-center gap-4"><Badge tone={s.tone}>{s.label}</Badge><span className="tabular min-w-20 text-right font-semibold">{peso(p.amount)}</span></div>
            </li>
          ); })}
        </ul>
      ) : <Empty title="No payments yet">Down payments and balances will be listed here with their reference numbers.</Empty>}
    </>
  );
}
