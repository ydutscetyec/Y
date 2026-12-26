import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth/forms";
import { getUser, safeNext } from "@/lib/server/auth";

export const metadata: Metadata = { title: "Create an account", robots: { index: false } };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { next: raw } = await searchParams;
  const next = raw ? safeNext(raw) : undefined;
  if (await getUser()) redirect(next ?? "/account");
  return <AuthForm mode="register" next={next} />;
}
