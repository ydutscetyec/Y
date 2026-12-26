import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PaymentWatch } from "@/components/cart/payment-watch";
import { requireUserPage } from "@/lib/server/auth";
import { asCustomer } from "@/lib/server/db";
import { reconcileOrder } from "@/lib/server/orders";

export const metadata: Metadata = { title: "Payment", robots: { index: false } };

/** Arriving here proves nothing: the page shows what PayMongo's servers have confirmed. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const number = (await searchParams).order ?? "";
  const user = await requireUserPage(`/checkout/return?order=${encodeURIComponent(number)}`);
  const find = () => asCustomer(user.id, (tx) => tx`select id, order_number, status, amount_paid, balance from orders where order_number = ${number} and user_id = ${user.id}`).then((r) => r[0]);
  let order = await find();
  if (!order) notFound();
  const before = order.amount_paid;
  await reconcileOrder(order.id);
  order = await find();
  return <PaymentWatch number={order.order_number} initial={{ status: order.status, amountPaid: order.amount_paid, balance: order.balance }} settled={order.amount_paid > before || order.status !== "pending_payment"} />;
}
