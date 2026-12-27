import type { Metadata } from "next";
import { Link } from "@/components/ui/link";
import { ProfileForm } from "@/components/account/profile-form";
import { SignOutButton } from "@/components/auth/forms";
import { Notice, PageHead } from "@/components/ui/misc";
import { requireUserPage } from "@/lib/server/auth";

export const metadata: Metadata = { title: "Profile", robots: { index: false } };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUserPage("/account/profile");
  return (
    <>
      <PageHead title="Profile">Used to fill in checkout for you.</PageHead>
      {(await searchParams).password === "changed" && <Notice tone="ok" className="mb-6 max-w-lg">Your password was changed.</Notice>}
      <ProfileForm user={{ name: user.name, phone: user.phone, email: user.email }} />
      <div className="mt-10 max-w-lg border-t border-line pt-6 text-[0.95rem]"><Link href="/forgot-password" className="font-semibold text-blue hover:underline">Change password</Link><SignOutButton className="mt-4 block font-semibold text-bad hover:underline" /></div>
    </>
  );
}
