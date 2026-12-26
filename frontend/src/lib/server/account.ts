import "server-only";
import type { OrderRow } from "@/components/account/order-card";
import { asCustomer } from "./db";

/** Runs as the customer: row level security filters, and the where clause says so out loud. */
export const listOrders = (userId: string, limit = 100) =>
  asCustomer(userId, (tx) => tx`
    select o.order_number, o.status, o.created_at, o.total, o.amount_paid, o.balance, o.deposit_due,
      (select i.snapshot from order_items i where i.order_id = o.id order by i.position limit 1) as first,
      (select sum(i.quantity)::int from order_items i where i.order_id = o.id) as pieces
    from orders o where o.user_id = ${userId} order by o.created_at desc limit ${limit}`) as unknown as Promise<OrderRow[]>;
