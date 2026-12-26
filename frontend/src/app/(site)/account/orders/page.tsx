import type { Metadata } from "next";
import Link from "next/link";
import { OrderCard } from "@/components/account/order-card";
import { Button } from "@/components/ui/button";
import { Empty, PageHead } from "@/components/ui/misc";
import { listOrders } from "@/lib/server/account";
import { requireUserPage } from "@/lib/server/auth";

export const metadata: Metadata = { title: "My orders", robots: { index: false } };
export default async function Page() {
  const user = await requireUserPage("/account/orders");
  const orders = await listOrders(user.id);
  return (
    <>
      <PageHead title="My Orders" />
      {orders.length ? <ul className="divide-y divide-line border-y border-line">{orders.map((o) => <OrderCard key={o.order_number} o={o} />)}</ul>
        : <Empty title="You haven't ordered yet" action={<Button asChild><Link href="/customize">Start customizing</Link></Button>}>Your orders will be listed here with their progress and balance.</Empty>}
    </>
  );
}
