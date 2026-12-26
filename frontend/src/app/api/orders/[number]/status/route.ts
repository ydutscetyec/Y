import { NextResponse } from "next/server";
import { HttpError, requireUser } from "@/lib/server/auth";
import { asCustomer } from "@/lib/server/db";
import { route } from "@/lib/server/http";
import { reconcileOrder } from "@/lib/server/orders";

export const dynamic = "force-dynamic";
/** Polled by the return page while a payment settles. */
export const GET = route(async (_req, ctx: { params: Promise<{ number: string }> }) => {
  const user = await requireUser();
  const { number } = await ctx.params;
  const find = () => asCustomer(user.id, (tx) => tx`select id, status, amount_paid, balance from orders where order_number = ${number} and user_id = ${user.id}`).then((r) => r[0]);
  let order = await find();
  if (!order) throw new HttpError(404, "We couldn't find that order.");
  if (order.status === "pending_payment") {
    await reconcileOrder(order.id);
    order = await find();
  }
  return NextResponse.json({ status: order.status, amountPaid: order.amount_paid, balance: order.balance });
});
