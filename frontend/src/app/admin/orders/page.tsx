import type { Metadata } from "next";
import { Link } from "@/components/ui/link";
import { Pager, Table } from "@/components/admin/ui";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { Badge, PageHead } from "@/components/ui/misc";
import { formatDateTime, peso } from "@/lib/money";
import { requireAdminPage } from "@/lib/server/auth";
import { sql } from "@/lib/server/db";
import { ORDER_STATUS, paidLabel, type OrderStatus } from "@/lib/status";

export const metadata: Metadata = { title: "Orders" };
const SIZE = 30;
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdminPage();
  const { q = "", status = "", page: p = "1" } = await searchParams;
  const page = Math.max(1, Number(p) || 1), db = sql();
  const like = `%${q.trim().replace(/[%_\\]/g, "\\$&")}%`, known = status in ORDER_STATUS;
  const rows = await db`
    select o.*, exists (select 1 from payments y where y.order_id = o.id and y.status = 'pending' and y.provider = 'manual') as checking, (select string_agg(coalesce(nullif(i.snapshot #>> '{design,text}', ''), 'blank'), ', ' order by i.position) from order_items i where i.order_id = o.id) as names
    from orders o where ${known ? db`o.status = ${status}` : db`true`}
      and ${q.trim() ? db`(o.order_number ilike ${like} or o.customer_name ilike ${like} or o.customer_email ilike ${like} or o.customer_phone ilike ${like}
        or exists (select 1 from order_items i where i.order_id = o.id and i.snapshot #>> '{design,text}' ilike ${like}))` : db`true`}
    order by o.created_at desc limit ${SIZE + 1} offset ${(page - 1) * SIZE}`;
  return (
    <>
      <PageHead title="Orders" />
      <form className="mb-4 flex flex-wrap gap-2.5" action="/admin/orders">
        <Input name="q" type="search" defaultValue={q} placeholder="Order number, customer, or name printed" aria-label="Search orders" className="h-10 max-w-sm text-sm" />
        <Select name="status" defaultValue={status} aria-label="Status" className="h-10 w-auto text-sm"><option value="">All statuses</option>{Object.entries(ORDER_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select>
        <Button type="submit" variant="outline" size="sm" className="h-10">Search</Button>
      </form>
      <Table head={["Order", "Customer", "Designs", "Status", "Payment", { label: "Total", right: true }, { label: "Balance", right: true }]} empty={rows.length === 0 && (q || status ? "No orders match this search." : "No orders yet.")}>
        {rows.slice(0, SIZE).map((o) => { const s = ORDER_STATUS[o.status as OrderStatus], paid = o.checking ? { label: "Receipt to check", tone: "warn" as const } : paidLabel(o as never); return (
          <tr key={o.id} className="hover:bg-soft/60">
            <td><Link href={`/admin/orders/${o.id}`} className="font-semibold text-blue hover:underline">{o.order_number}</Link><p className="text-xs text-muted">{formatDateTime(o.created_at)}</p></td>
            <td>{o.customer_name}<p className="text-xs text-muted">{o.customer_phone}</p></td><td className="max-w-52 truncate">{o.names}</td>
            <td><Badge tone={s.tone}>{s.label}</Badge></td><td><Badge tone={paid.tone}>{paid.label}</Badge></td>
            <td className="tabular text-right font-semibold">{peso(o.total)}</td><td className="tabular text-right">{peso(Math.max(0, o.balance))}</td>
          </tr>); })}
      </Table>
      <Pager page={page} more={rows.length > SIZE} href={(n) => `/admin/orders?${new URLSearchParams({ q, status, page: String(n) })}`} />
    </>
  );
}
