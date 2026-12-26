import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm, ForgetOwner } from "@/components/auth/forms";
import { getUser, safeNext } from "@/lib/server/auth";

export const metadata: Metadata = { title: "Log in", robots: { index: false } };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const next = q.next ? safeNext(q.next) : undefined;
  if (await getUser()) redirect(next ?? "/account");
  const notice = q.error === "link" ? { tone: "bad" as const, text: "That link has expired or was already used. Log in, or request a new one." }
    : q.error === "setup" ? { tone: "bad" as const, text: "Accounts aren't connected on this site yet." }
    : q.signedout ? { tone: "ok" as const, text: "You're logged out." }
    : next?.startsWith("/checkout") ? { tone: "info" as const, text: "Log in to place your order. Your cart is waiting." }
    : next?.startsWith("/customize") ? { tone: "info" as const, text: "Log in to save this design. It will be here when you get back." } : null;
  return <><ForgetOwner /><AuthForm mode="login" next={next} notice={notice} /></>;
}
