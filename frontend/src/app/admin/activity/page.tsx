import type { Metadata } from "next";
import { Pager, Table } from "@/components/admin/ui";
import { PageHead } from "@/components/ui/misc";
import { formatDateTime } from "@/lib/money";
import { requireAdminPage } from "@/lib/server/auth";
import { sql } from "@/lib/server/db";

export const metadata: Metadata = { title: "Activity log" };
const SIZE = 50;
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdminPage();
  const page = Math.max(1, Number((await searchParams).page) || 1);
  const rows = await sql()`select l.*, p.email from admin_audit_logs l left join profiles p on p.id = l.actor_id order by l.id desc limit ${SIZE + 1} offset ${(page - 1) * SIZE}`;
  return (
    <>
      <PageHead title="Activity Log">Every change made in this dashboard, and payments that need a second look.</PageHead>
      <Table head={["When", "Who", "Action", "Details"]} empty={rows.length === 0 && "No activity yet."}>
        {rows.slice(0, SIZE).map((r) => <tr key={r.id}><td className="whitespace-nowrap">{formatDateTime(r.created_at)}</td><td>{r.email ?? "System"}</td><td className="font-semibold text-navy">{r.action.replaceAll("_", " ").replace(/^./, (c: string) => c.toUpperCase())}</td><td className="max-w-lg truncate text-xs text-muted" title={JSON.stringify(r.detail)}>{JSON.stringify(r.detail)}</td></tr>)}
      </Table>
      <Pager page={page} more={rows.length > SIZE} href={(n) => `/admin/activity?page=${n}`} />
    </>
  );
}
