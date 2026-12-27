import type { Metadata } from "next";
import { AdminNav } from "@/components/admin/nav";
import { requireAdminPage } from "@/lib/server/auth";
import { sql } from "@/lib/server/db";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: { default: "Admin", template: "%s | Y Technologies admin" }, robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireAdminPage();
  const [{ n }] = await sql()`select count(*)::int as n from payments where status = 'pending' and provider = 'manual'`;
  return (
    <div className="min-h-dvh bg-soft lg:flex">
      <AdminNav name={user.email} toCheck={n} />
      <main className="min-w-0 flex-1 px-4 py-6 sm:px-7 lg:py-8">{children}</main>
    </div>
  );
}
