import "server-only";
import type { OrderRow } from "@/components/account/order-card";
import type { Updates } from "@/lib/updates";
import { id, quickAs } from "./quick";

/** Runs as the customer: row level security filters, and the where clause says so out loud. */
export async function listOrders(userId: string, limit = 100): Promise<OrderRow[]> {
  const [rows] = await quickAs(userId, `
    select o.order_number, o.status, o.created_at, o.total, o.amount_paid, o.balance, o.deposit_due,
      (select i.snapshot from order_items i where i.order_id = o.id order by i.position limit 1) as first,
      (select sum(i.quantity)::int from order_items i where i.order_id = o.id) as pieces,
      exists (select 1 from payments p where p.order_id = o.id and p.status = 'pending' and p.provider = 'manual') as checking,
      (select jsonb_build_object('title', n.title, 'body', n.body, 'at', n.created_at) from notifications n where n.order_id = o.id order by n.created_at desc limit 1) as news
    from orders o where o.user_id = ${id(userId)} order by o.created_at desc limit ${Math.trunc(limit)}`);
  return rows as OrderRow[];
}

/** What the header badge, the pickup banner and the live pages need, in one small query. */
export async function readUpdates(userId: string): Promise<Updates> {
  const [[r]] = await quickAs(userId, `select
      (select count(*)::int from notifications where user_id = ${id(userId)} and read_at is null) as unread,
      (select coalesce(jsonb_agg(jsonb_build_object('number', order_number, 'balance', balance) order by created_at), '[]') from orders where user_id = ${id(userId)} and status = 'ready_for_pickup') as ready,
      (select jsonb_build_object('id', n.id, 'title', n.title, 'body', n.body, 'order', o.order_number) from notifications n left join orders o on o.id = n.order_id where n.user_id = ${id(userId)} order by n.created_at desc limit 1) as latest`);
  return r as unknown as Updates;
}
