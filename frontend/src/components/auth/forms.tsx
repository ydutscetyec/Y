"use client";

import { Eye, EyeOff } from "lucide-react";
import { Link } from "@/components/ui/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { Notice } from "@/components/ui/misc";
import { useCart } from "@/lib/cart/store";

const link = "font-semibold text-blue underline-offset-4 hover:underline";
type Mode = "login" | "register" | "forgot" | "reset";
const COPY: Record<Mode, { title: string; lead: string; cta: string }> = {
  login: { title: "Log in", lead: "Pick up your designs and orders where you left them.", cta: "Log in" },
  register: { title: "Create your account", lead: "Save designs, place orders and follow them to pickup.", cta: "Create account" },
  forgot: { title: "Reset your password", lead: "Enter your email and we'll send a link to choose a new one.", cta: "Send reset link" },
  reset: { title: "Choose a new password", lead: "You'll stay logged in on this device.", cta: "Save password" },
};

interface Answer { redirect?: string; message?: string; error?: string; code?: string }
/** Always answers. Someone on a weak signal should read what happened, not watch a dead button. */
async function ask(action: string, body: object): Promise<Answer> {
  const again = { error: "We couldn't reach the shop. Check your connection, then try again." };
  try {
    const r = await fetch(`/api/auth/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(45_000) });
    const j = (await r.json().catch(() => null)) as Answer | null;
    if (j && (j.error || r.ok)) return j;
    return { error: r.status >= 500 ? "The shop is waking up or busy. Wait a few seconds, then try again." : again.error };
  } catch {
    return again;
  }
}

function Password({ id, label, hint, isNew }: { id: string; label: string; hint?: string; isNew?: boolean }) {
  const [show, setShow] = useState(false);
  const Icon = show ? EyeOff : Eye;
  return (
    <Field id={id} label={label} hint={hint}>
      <div className="relative">
        <Input id={id} name={id} type={show ? "text" : "password"} autoComplete={isNew ? "new-password" : "current-password"} autoCapitalize="none" spellCheck={false} minLength={isNew ? 8 : undefined} maxLength={72} required className="pr-12" />
        <button type="button" onClick={() => setShow(!show)} aria-pressed={show} aria-label={show ? "Hide password" : "Show password"} className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-md text-muted hover:text-navy"><Icon className="size-4.5" aria-hidden /></button>
      </div>
    </Field>
  );
}

export function AuthForm({ mode, next, notice }: { mode: Mode; next?: string; notice?: { tone: "ok" | "bad" | "info"; text: string } | null }) {
  const c = COPY[mode];
  const [answer, setAnswer] = useState<Answer>({});
  const [busy, setBusy] = useState<"send" | "resend" | null>(null);
  const [email, setEmail] = useState("");
  const q = next ? `?next=${encodeURIComponent(next)}` : "";

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); // the fields keep what was typed, whatever comes back
    const f = new FormData(e.currentTarget);
    setBusy("send");
    setAnswer({});
    const a = await ask(mode, Object.fromEntries(f));
    // a full page load, so the header, the cart and the page all start out signed in
    if (a.redirect) return window.location.assign(a.redirect);
    setAnswer(a);
    setBusy(null);
  }
  async function resend() {
    setBusy("resend");
    setAnswer(await ask("resend", { email, next }));
    setBusy(null);
  }

  return (
    <div className="w-full max-w-md">
      <h1 className="text-h2">{c.title}</h1>
      <p className="mt-2 text-muted">{c.lead}</p>
      <div className="mt-6 grid gap-3" aria-live="polite">
        {notice && !answer.error && !answer.message && <Notice tone={notice.tone}>{notice.text}</Notice>}
        {answer.error && (
          <Notice tone="bad">
            {answer.error}
            {answer.code === "unconfirmed" && <Button variant="outline" size="sm" className="mt-3 flex" onClick={resend} loading={busy === "resend"}>Send a new link</Button>}
          </Notice>
        )}
        {answer.message && <Notice tone="ok">{answer.message}</Notice>}
      </div>
      {/* method and action only matter if this is pressed before the script has loaded */}
      <form method="post" action={`/api/auth/${mode}`} onSubmit={submit} className="mt-5 grid gap-5">
        {next && <input type="hidden" name="next" value={next} />}
        {mode === "register" && <Field id="name" label="Full name"><Input id="name" name="name" autoComplete="name" required minLength={2} maxLength={120} /></Field>}
        {mode !== "reset" && <Field id="email" label="Email"><Input id="email" name="email" type="email" autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false} required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>}
        {mode !== "forgot" && <Password id="password" label={mode === "reset" ? "New password" : "Password"} hint={mode === "login" ? undefined : "At least 8 characters."} isNew={mode !== "login"} />}
        {mode === "reset" && <Password id="confirm" label="Repeat new password" isNew />}
        <Button type="submit" size="lg" loading={busy === "send"} disabled={!!busy}>{c.cta}</Button>
      </form>
      <div className="mt-6 grid gap-2 text-[0.95rem] text-muted">
        {mode === "login" && <><p>New here? <Link className={link} href={`/register${q}`}>Create an account</Link></p><p><Link className={link} href="/forgot-password">Forgot your password?</Link></p></>}
        {mode === "register" && <><p>Already have an account? <Link className={link} href={`/login${q}`}>Log in</Link></p><p>By creating an account you agree to our <Link className={link} href="/terms">terms</Link> and <Link className={link} href="/privacy">privacy policy</Link>.</p></>}
        {mode === "forgot" && <p><Link className={link} href="/login">Back to log in</Link></p>}
        {mode === "reset" && answer.code === "expired" && <p><Link className={link} href="/forgot-password">Get a new reset link</Link></p>}
      </div>
    </div>
  );
}

/** The cart is saved to the account, so clear this device's copy on the way out. */
export function SignOutButton({ className }: { className?: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <button type="button" className={className} disabled={busy} onClick={async () => {
      setBusy(true);
      const a = await ask("logout", {});
      if (a.redirect) {
        localStorage.removeItem("yt-cart-owner");
        useCart.getState().load([]);
        return window.location.assign(a.redirect);
      }
      setBusy(false);
      toast.error(a.error ?? "That didn't work. Try again.");
    }}>{busy ? "Logging out…" : "Log out"}</button>
  );
}

/** Covers sessions that ended elsewhere, such as an expired login on a shared phone. */
export function ForgetOwner() {
  useEffect(() => { localStorage.removeItem("yt-cart-owner"); }, []);
  return null;
}
