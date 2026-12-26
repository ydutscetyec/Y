import type { Metadata } from "next";
import Link from "next/link";
import { OrderCard } from "@/components/account/order-card";
import { Button } from "@/components/ui/button";
import { Empty, PageHead } from "@/components/ui/misc";
import { formatDateTime } from "@/lib/money";
import { listOrders } from "@/lib/server/account";
import { requireUserPage } from "@/lib/server/auth";
import { asCustomer } from "@/lib/server/db";
import { ACTIVE } from "@/lib/status";

export const metadata: Metadata = { title: "Your account", robots: { index: false } };
export default async function Page() {
  const user = await requireUserPage("/account");
  const [orders, news] = await Promise.all([
    listOrders(user.id),
    asCustomer(user.id, async (tx) => {
      const rows = await tx`select n.id, n.title, n.body, n.created_at, n.read_at, o.order_number from notifications n left join orders o on o.id = n.order_id where n.user_id = ${user.id} order by n.created_at desc limit 6`;
      await tx`update notifications set read_at = now() where user_id = ${user.id} and read_at is null`;
      return rows;
    }),
  ]);
  const active = orders.filter((o) => ACTIVE.includes(o.status));
  const stats = [["Active orders", active.length], ["Completed orders", orders.filter((o) => o.status === "completed").length], ["Pending payments", active.filter((o) => o.balance > 0).length]] as const;
  return (
    <>
      <PageHead title={user.name ? `Hello, ${user.name.split(" ")[0]}` : "Your account"} />
      <dl className="grid grid-cols-3 divide-x divide-line rounded-lg bg-soft py-5">
        {stats.map(([k, v]) => <div key={k} className="px-4 sm:px-6"><dd className="tabular font-display text-3xl font-extrabold text-navy">{v}</dd><dt className="mt-1 text-sm text-muted">{k}</dt></div>)}
      </dl>
      <h2 className="mt-10 text-h3">In progress</h2>
      {active.length ? <ul className="mt-2 divide-y divide-line border-b border-line">{active.slice(0, 4).map((o) => <OrderCard key={o.order_number} o={o} />)}</ul>
        : <div className="mt-4"><Empty title="No orders in progress" action={<Button asChild><Link href="/customize">Start customizing</Link></Button>}>When you place an order you can follow it here, from payment to pickup.</Empty></div>}
      {news.length > 0 && (
        <>
          <h2 className="mt-10 text-h3">Recent activity</h2>
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {news.map((n) => <li key={n.id} className="grid gap-x-6 py-3.5 sm:grid-cols-[1fr_auto]"><div><p className="font-semibold text-navy">{n.order_number ? <Link className="hover:underline" href={`/account/orders/${n.order_number}`}>{n.title}</Link> : n.title}</p><p className="text-[0.95rem] text-muted">{n.body}</p></div><p className="text-sm text-muted">{formatDateTime(n.created_at)}</p></li>)}
          </ul>
        </>
      )}
    </>
  );
}
