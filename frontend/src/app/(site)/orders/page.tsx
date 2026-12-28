import type { Metadata } from "next";
import { Link } from "@/components/ui/link";
import { OrderCard, type OrderRow } from "@/components/account/order-card";
import { SnapshotArt } from "@/components/account/order-item";
import { CancelOrder } from "@/components/orders/cancel-order";
import { PickupDetails } from "@/components/orders/pickup-details";
import { Progress } from "@/components/orders/progress";
import { SeenNews } from "@/components/orders/seen-news";
import { Button } from "@/components/ui/button";
import { Empty, PageHead } from "@/components/ui/misc";
import { formatDate, formatDateTime, peso } from "@/lib/money";
import { listOrders } from "@/lib/server/account";
import { getUser } from "@/lib/server/auth";
import { getCatalog } from "@/lib/server/catalog";
import { waysOf } from "@/lib/server/ways";
import { ACTIVE, canCancel, ORDER_STATUS } from "@/lib/status";

export const metadata: Metadata = { title: "My orders", description: "Follow your order from payment to pickup.", robots: { index: false } };

const pieces = (o: OrderRow) => `${formatDate(o.created_at)}, ${o.pieces} ${o.pieces === 1 ? "piece" : "pieces"}, ${peso(o.total)}`;
const Art = ({ o }: { o: OrderRow }) => <div className="grid h-24 w-28 shrink-0 place-items-center rounded-md bg-soft p-2"><SnapshotArt s={o.first} /></div>;

function InProgress({ o, online }: { o: OrderRow; online: boolean }) {
  const owes = o.status === "pending_payment" && !o.checking ? o.deposit_due - o.amount_paid : 0;
  // the shop's own words if it wrote any, otherwise what this step means
  const said = o.news?.title.endsWith(ORDER_STATUS[o.status].label) ? o.news : null;
  // a payment we couldn't confirm needs the customer to act, so it goes before the usual line
  const turnedDown = o.news?.title.startsWith("Payment not confirmed") ? o.news : null;
  return (
    <li className="rounded-lg border border-line p-5 sm:p-6">
      <div className="flex gap-5">
        <Art o={o} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4"><h3 className="text-h3"><Link href={`/account/orders/${o.order_number}`} className="hover:text-blue">{o.order_number}</Link></h3><p className="hidden text-sm text-muted sm:block">{o.news && `Updated ${formatDateTime(o.news.at)}`}</p></div>
          <p className="mt-0.5 text-sm text-muted">{pieces(o)}</p>
          <p className="mt-2.5 text-[0.95rem]">{o.checking ? (o.status === "pending_payment" ? "We're checking your payment. Production starts once it's confirmed." : "We're checking your payment.") : (turnedDown?.body ?? said?.body ?? ORDER_STATUS[o.status].note)}</p>
        </div>
      </div>
      <div className="mt-5"><Progress status={o.status} /></div>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        {owes > 0 && online && <Button asChild size="sm"><Link href={`/account/orders/${o.order_number}#pay`}>Pay the {peso(owes)} down payment</Link></Button>}
        <Button asChild size="sm" variant="outline"><Link href={`/account/orders/${o.order_number}`}>View order</Link></Button>
        {owes > 0 && !online && <span className="tabular text-sm text-muted">{peso(owes)} down payment to hand over in person</span>}
        {owes <= 0 && !o.checking && o.balance > 0 && <span className="tabular text-sm text-muted">{peso(o.balance)} left to pay at pickup</span>}
        {canCancel(o) && <CancelOrder number={o.order_number} className="sm:ml-auto" />}
      </div>
    </li>
  );
}

export default async function Page() {
  const user = await getUser();
  if (!user)
    return (
      <div className="wrap max-w-3xl py-14 lg:py-20">
        <PageHead title="My Orders" />
        <Empty title="Log in to follow your orders" action={<div className="flex flex-wrap justify-center gap-3"><Button asChild><Link href="/login?next=%2Forders">Log in</Link></Button><Button asChild variant="outline"><Link href="/register?next=%2Forders">Create an account</Link></Button></div>}>See what stage each order is at, what&apos;s left to pay, and when it&apos;s ready for pickup.</Empty>
      </div>
    );
  const [orders, catalog] = await Promise.all([listOrders(user.id), getCatalog()]);
  const { pickup } = catalog, online = Object.values(waysOf(catalog)).some(Boolean);
  const waiting = orders.filter((o) => o.status === "ready_for_pickup"), going = orders.filter((o) => ACTIVE.includes(o.status) && o.status !== "ready_for_pickup"), past = orders.filter((o) => !ACTIVE.includes(o.status));
  return (
    <div className="wrap max-w-4xl py-12 lg:py-16">
      <SeenNews />
      <PageHead title="My Orders">{orders.length > 0 && "This page updates by itself, so you can leave it open."}</PageHead>
      {!orders.length && <Empty title="You haven't ordered yet" action={<Button asChild><Link href="/shop">See what we make</Link></Button>}>Your orders will be listed here, with their progress from payment to pickup.</Empty>}
      {waiting.length > 0 && (
        <section aria-label="Ready for pickup" className="grid gap-5">
          {waiting.map((o) => (
            <PickupDetails key={o.order_number} pickup={pickup} number={o.order_number} balance={o.balance} message={o.news?.title.endsWith(ORDER_STATUS.ready_for_pickup.label) ? o.news.body : null}>
              <div className="mt-5 flex flex-wrap items-center gap-4 border-t border-ok/20 pt-5"><div className="grid h-16 w-20 place-items-center rounded-md bg-white p-1.5"><SnapshotArt s={o.first} /></div><p className="min-w-0 flex-1 text-sm text-muted">{pieces(o)}</p><Button asChild size="sm" variant="outline"><Link href={`/account/orders/${o.order_number}`}>View order</Link></Button></div>
            </PickupDetails>
          ))}
        </section>
      )}
      {going.length > 0 && <section aria-labelledby="going" className={waiting.length ? "mt-12" : ""}><h2 id="going" className="text-h3">In progress</h2><ul className="mt-4 grid gap-5">{going.map((o) => <InProgress key={o.order_number} o={o} online={online} />)}</ul></section>}
      {past.length > 0 && <section aria-labelledby="past" className={going.length || waiting.length ? "mt-12" : ""}><h2 id="past" className="text-h3">Past orders</h2><ul className="mt-2 divide-y divide-line border-b border-line">{past.map((o) => <OrderCard key={o.order_number} o={o} />)}</ul></section>}
    </div>
  );
}
