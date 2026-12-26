import type { Metadata } from "next";
import { Pager, Table } from "@/components/admin/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { Badge, PageHead } from "@/components/ui/misc";
import { formatDate, peso } from "@/lib/money";
import { requireAdminPage } from "@/lib/server/auth";
import { sql } from "@/lib/server/db";

export const metadata: Metadata = { title: "Customers" };
const SIZE = 40;
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdminPage();
  const { q = "", page: p = "1" } = await searchParams, page = Math.max(1, Number(p) || 1), db = sql();
  const like = `%${q.trim().replace(/[%_\\]/g, "\\$&")}%`;
  const rows = await db`select u.*, count(o.id)::int as orders, coalesce(sum(o.amount_paid), 0)::int as paid, max(o.created_at) as last from profiles u left join orders o on o.user_id = u.id
    where ${q.trim() ? db`u.full_name ilike ${like} or u.email ilike ${like} or u.phone ilike ${like}` : db`true`} group by u.id order by u.created_at desc limit ${SIZE + 1} offset ${(page - 1) * SIZE}`;
  return (
    <>
      <PageHead title="Customers" />
      <form className="mb-4 flex gap-2.5"><Input name="q" type="search" defaultValue={q} placeholder="Name, email or phone" aria-label="Search customers" className="h-10 max-w-sm text-sm" /><Button type="submit" variant="outline" size="sm" className="h-10">Search</Button></form>
      <Table head={["Customer", "Phone", "Joined", { label: "Orders", right: true }, { label: "Paid", right: true }, "Last order"]} empty={rows.length === 0 && "No customers found."}>
        {rows.slice(0, SIZE).map((u) => (
          <tr key={u.id}><td><p className="font-semibold text-navy">{u.full_name || "No name yet"} {u.role === "admin" && <Badge tone="blue">Admin</Badge>}</p><p className="text-xs text-muted">{u.email}</p></td><td>{u.phone || <span className="text-muted">None</span>}</td><td>{formatDate(u.created_at)}</td><td className="tabular text-right">{u.orders}</td><td className="tabular text-right font-semibold">{peso(u.paid)}</td><td>{u.last ? <a className="text-blue hover:underline" href={`/admin/orders?q=${encodeURIComponent(u.email)}`}>{formatDate(u.last)}</a> : <span className="text-muted">Never</span>}</td></tr>
        ))}
      </Table>
      <Pager page={page} more={rows.length > SIZE} href={(n) => `/admin/customers?${new URLSearchParams({ q, page: String(n) })}`} />
    </>
  );
}
