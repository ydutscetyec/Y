import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth/forms";
import { getUser, safeNext } from "@/lib/server/auth";

export const metadata: Metadata = { title: "Create an account", robots: { index: false } };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { next: raw, error } = await searchParams;
  const next = raw ? safeNext(raw) : undefined;
  if (await getUser().catch(() => null)) redirect(next ?? "/account");
  return <AuthForm mode="register" next={next} notice={error ? { tone: "bad", text: "That didn't go through. Check your details, then try again." } : null} />;
}
