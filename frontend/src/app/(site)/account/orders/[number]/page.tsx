import type { Metadata } from "next";
import { Link } from "@/components/ui/link";
import { notFound } from "next/navigation";
import { OrderItemRow } from "@/components/account/order-item";
import { PayPanel } from "@/components/account/pay-panel";
import { CancelOrder } from "@/components/orders/cancel-order";
import { ProofPanel } from "@/components/orders/proof-panel";
import { Tracker } from "@/components/account/tracker";
import { PickupDetails } from "@/components/orders/pickup-details";
import { SeenNews } from "@/components/orders/seen-news";
import { Badge, Notice } from "@/components/ui/misc";
import { formatDateTime, peso } from "@/lib/money";
import { requireUserPage } from "@/lib/server/auth";
import { getCatalog } from "@/lib/server/catalog";
import { ready } from "@/lib/server/env";
import { reconcileOrder } from "@/lib/server/orders";
import { id, isOrderNumber, orderNumber, quickAs } from "@/lib/server/quick";
import { waysOf } from "@/lib/server/ways";
import { canCancel, KIND, METHOD, ORDER_STATUS, paymentLabel, type OrderStatus } from "@/lib/status";

export const metadata: Metadata = { title: "Order details", robots: { index: false } };
type Props = { params: Promise<{ number: string }>; searchParams: Promise<Record<string, string | undefined>> };

export default async function Page({ params, searchParams }: Props) {
  const { number } = await params, q = await searchParams;
  const user = await requireUserPage(`/account/orders/${number}`);
  if (!isOrderNumber(number)) notFound();
  // everything about the order in one trip to the database
  const mine = `order_number = ${orderNumber(number)} and user_id = ${id(user.id)}`, its = `order_id = (select id from orders where ${mine})`;
  const read = () => quickAs(user.id, `select * from orders where ${mine}`,
    `select id, snapshot, unit_price, quantity, line_total from order_items where ${its} order by position`,
    // proof_path through jsonb, so this page also works before migration 0009 has run
    `select p.id, p.kind, p.method, p.provider, p.amount, p.status, p.reference, p.failure_reason, p.created_at, p.paid_at, to_jsonb(p) ->> 'proof_path' is not null as has_proof from payments p where ${its} order by created_at desc`,
    `select to_status, created_at from order_status_history where ${its} order by id`,
    `select id, title, body, created_at from notifications where ${its} order by created_at desc limit 12`);
  const catalog = await getCatalog();
  let found = await read();
  if (!found[0][0]) notFound();
  if (ready.payments && found[0][0].status === "pending_payment") { await reconcileOrder(found[0][0].id); found = await read(); }
  const [[o], items, payments, history, news] = found;
  const { pickup, payment, site, wallets } = catalog, ways = waysOf(catalog);
  const status = o.status as OrderStatus, s = ORDER_STATUS[status];
  const depositPaid = o.amount_paid >= o.deposit_due;
  const canPay = o.balance > 0 && !["cancelled", "completed"].includes(status);
  // a receipt we're looking at, or the last one if we couldn't confirm it
  const manual = payments.filter((p) => p.provider === "manual"), checking = manual.find((p) => p.status === "pending"), refused = !checking && manual[0]?.status === "failed" ? manual[0] : null;
  const byProof = (["gcash", "maya"] as const).filter((m) => ways[m] === "proof").map((m) => ({ method: m, ...wallets![m] }));
  const panel = (checking || (canPay && byProof.length > 0)) && (
    <ProofPanel key={`${o.amount_paid}-${checking?.id ?? refused?.id ?? ""}`} number={o.order_number} wallets={byProof} depositLeft={o.deposit_due - o.amount_paid} balance={o.balance} depositPaid={depositPaid} allowFull={payment.allowFullPayment}
      start={{ method: q.method, full: q.pay === "full" }} wide={!depositPaid}
      checking={checking ? { id: checking.id, amount: checking.amount, method: checking.method, reference: checking.reference, at: formatDateTime(checking.created_at) } : null} refused={refused ? { amount: refused.amount, reason: refused.failure_reason ?? "" } : null} />
  );
  return (
    <>
      <SeenNews />
      <Link href="/orders" className="text-sm font-medium text-muted hover:text-navy hover:underline">All orders</Link>
      <div className="mb-8 mt-2 flex flex-wrap items-center gap-x-4 gap-y-2"><h1 className="text-h2">{o.order_number}</h1><Badge tone={s.tone}>{s.label}</Badge></div>
      {q.placed && status === "pending_payment" && !checking && <Notice tone="ok" className="mb-6">Your order is in. {q.method ? "Send your payment and upload the receipt below. You can also do this later from My Orders." : payment.inPersonInstructions || "Hand over the down payment in person to start production."}</Notice>}
      {q.payment === "cancelled" && status === "pending_payment" && <Notice tone="warn" className="mb-6">You left the payment page before paying. Your order is saved, so you can pay whenever you&apos;re ready.</Notice>}
      <Tracker status={status} history={history as never} />
      {status === "ready_for_pickup" ? <PickupDetails pickup={pickup} number={o.order_number} balance={o.balance} message={news[0]?.body} className="mt-6" /> : <p className="mt-5 text-muted">{checking && !depositPaid ? "We're checking your payment. Production starts once it's confirmed." : (news.find((n) => n.title.endsWith(s.label))?.body ?? s.note)}</p>}
      {!depositPaid && panel}
      <div className="mt-10 grid gap-x-10 gap-y-10 xl:grid-cols-[1fr_20rem]">
        <div>
          <h2 className="text-h3">Items</h2>
          <ul className="mt-2 divide-y divide-line border-b border-line">{items.map((i) => <OrderItemRow key={i.id} item={i as never} />)}</ul>
          <h2 className="mt-10 text-h3">Payments</h2>
          {payments.length ? (
            <ul className="mt-3 divide-y divide-line border-y border-line">
              {payments.map((p) => { const ps = paymentLabel(p as never); return (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-5 gap-y-1 py-3.5"><div><p className="font-semibold text-navy">{KIND[p.kind]} <span className="font-normal text-muted">by {METHOD[p.method]}</span></p><p className="text-sm text-muted">{formatDateTime(p.paid_at ?? p.created_at)}{p.reference && <span className="tabular">, ref. {p.reference}</span>}{p.has_proof && <>, <a href={`/api/payments/${p.id}/proof`} target="_blank" rel="noreferrer" className="font-medium text-blue hover:underline">see receipt</a></>}</p>{p.provider === "manual" && p.status === "failed" && p.failure_reason && <p className="text-sm text-muted">{p.failure_reason}</p>}</div><div className="flex items-center gap-3"><Badge tone={ps.tone}>{ps.label}</Badge><span className="tabular font-semibold">{peso(p.amount)}</span></div></li>
              ); })}
            </ul>
          ) : <p className="mt-2 text-muted">No payments yet.</p>}
          {news.length > 0 && (
            <>
              <h2 className="mt-10 text-h3">Updates</h2>
              <ol className="mt-3 divide-y divide-line border-y border-line">
                {news.map((n) => <li key={n.id} className="grid gap-x-6 py-3.5 sm:grid-cols-[1fr_auto]"><div><p className="font-semibold text-navy">{n.title.replace(`${o.order_number}: `, "")}</p><p className="text-[0.95rem] text-muted">{n.body}</p></div><p className="text-sm text-muted">{formatDateTime(n.created_at)}</p></li>)}
              </ol>
            </>
          )}
        </div>
        <div className="grid content-start gap-5">
          {depositPaid && panel}
          {canPay && !panel && (Object.values(ways).some(Boolean) || !payment.inPersonEnabled) && <PayPanel number={o.order_number} depositLeft={o.deposit_due - o.amount_paid} balance={o.balance} depositPaid={depositPaid} gcash={ways.gcash === "online"} maya={ways.maya === "online"} />}
          <dl className="tabular grid gap-2.5 rounded-lg border border-line p-6 text-[0.95rem]">
            <div className="flex justify-between"><dt className="text-muted">Total</dt><dd className="font-semibold">{peso(o.total)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Down payment ({Number(o.deposit_percent)}%)</dt><dd>{peso(o.deposit_due)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Paid</dt><dd>{peso(o.amount_paid)}</dd></div>
            {status !== "cancelled" && <div className="flex justify-between border-t border-line pt-3 font-display font-bold text-navy"><dt>Balance</dt><dd>{peso(Math.max(0, o.balance))}</dd></div>}
          </dl>
          {!["ready_for_pickup", "cancelled"].includes(status) && <div className="rounded-lg border border-line p-6 text-[0.95rem]"><h2 className="text-base">Pickup</h2><p className="mt-2 font-semibold">{pickup.locationName || "Location to be confirmed"}</p>{pickup.address && <p className="text-muted">{pickup.address}</p>}{pickup.hours.map((h) => <p key={h.days} className="text-muted">{h.days}: {h.time}</p>)}<p className="mt-1.5 text-muted">{pickup.instructions}</p></div>}
          {canCancel({ status, amount_paid: o.amount_paid, checking: !!checking }) && <div className="rounded-lg border border-line p-6 text-[0.95rem]"><h2 className="text-base">Changed your mind?</h2><p className="mb-4 mt-2 text-muted">You can cancel this order until you pay.</p><CancelOrder number={o.order_number} variant="outline" /></div>}
          {(site.supportEmail || site.supportPhone) && <p className="px-1 text-sm text-muted">Something not right? Contact us at {[site.supportEmail, site.supportPhone].filter(Boolean).join(" or ")}.</p>}
          {o.notes && <div className="rounded-lg border border-line p-6 text-[0.95rem]"><h2 className="text-base">Your notes</h2><p className="mt-2 whitespace-pre-line text-muted">{o.notes}</p></div>}
        </div>
      </div>
    </>
  );
}
