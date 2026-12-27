import { AccountNav } from "@/components/account/nav";
import { SignOutButton } from "@/components/auth/forms";
import { requireUserPage } from "@/lib/server/auth";

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  await requireUserPage("/account");
  return (
    <div className="wrap grid grid-cols-1 gap-x-12 gap-y-8 border-t border-line py-10 lg:grid-cols-[13.5rem_1fr] lg:py-14">
      <div className="min-w-0"><AccountNav /><SignOutButton className="mt-4 hidden rounded-md px-3.5 py-2 text-[0.95rem] font-medium text-muted hover:text-bad lg:block" /></div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
