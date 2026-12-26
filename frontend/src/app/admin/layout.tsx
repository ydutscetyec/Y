import type { Metadata } from "next";
import { AdminNav } from "@/components/admin/nav";
import { requireAdminPage } from "@/lib/server/auth";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: { default: "Admin", template: "%s | Y Technologies admin" }, robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireAdminPage();
  return (
    <div className="min-h-dvh bg-soft lg:flex">
      <AdminNav name={user.email} />
      <main className="min-w-0 flex-1 px-4 py-6 sm:px-7 lg:py-8">{children}</main>
    </div>
  );
}
