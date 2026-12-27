import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm, ForgetOwner } from "@/components/auth/forms";
import { getUser, safeNext } from "@/lib/server/auth";

export const metadata: Metadata = { title: "Log in", robots: { index: false } };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const next = q.next ? safeNext(q.next) : undefined;
  // while the account service can't be reached, the form is still the most useful thing to show
  const user = await getUser().catch(() => null);
  if (user) redirect(next ?? (user.isAdmin ? "/admin" : "/account"));
  const notice = q.error === "link" ? { tone: "bad" as const, text: "That link has expired or was already used. If you've confirmed your email before, just log in. Otherwise log in and we'll offer you a new link." }
    : q.error === "browser" ? { tone: "info" as const, text: "Your email is confirmed. Log in with your password to finish." }
    : q.error === "busy" ? { tone: "bad" as const, text: "We couldn't check that link just now. Open it again in a minute." }
    : q.error === "setup" ? { tone: "bad" as const, text: "Accounts aren't connected on this site yet." }
    : q.error === "form" ? { tone: "bad" as const, text: "That didn't go through. Check your email and password, then try again." }
    : q.sent ? { tone: "ok" as const, text: "Check your email for a link. It can take a minute, and it sometimes lands in spam." }
    : q.signedout ? { tone: "ok" as const, text: "You're logged out." }
    : next?.startsWith("/checkout") ? { tone: "info" as const, text: "Log in to place your order. Your cart is waiting." }
    : next?.startsWith("/orders") || next?.startsWith("/account/orders") ? { tone: "info" as const, text: "Log in to see your order." }
    : next?.startsWith("/customize") ? { tone: "info" as const, text: "Log in to save this design. It will be here when you get back." } : null;
  return <><ForgetOwner /><AuthForm mode="login" next={next} notice={notice} /></>;
}
