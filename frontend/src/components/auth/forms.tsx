"use client";

import Link from "next/link";
import { useActionState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { Notice } from "@/components/ui/misc";
import { useCart } from "@/lib/cart/store";
import { requestReset, signIn, signOut, signUp, updatePassword, type FormState } from "@/lib/server/auth-actions";

const link = "font-semibold text-blue underline-offset-4 hover:underline";
type Mode = "login" | "register" | "forgot" | "reset";
const COPY: Record<Mode, { title: string; lead: string; cta: string; action: (s: FormState, f: FormData) => Promise<FormState> }> = {
  login: { title: "Log in", lead: "Pick up your designs and orders where you left them.", cta: "Log in", action: signIn },
  register: { title: "Create your account", lead: "Save designs, place orders and follow them to pickup.", cta: "Create account", action: signUp },
  forgot: { title: "Reset your password", lead: "Enter your email and we'll send a link to choose a new one.", cta: "Send reset link", action: requestReset },
  reset: { title: "Choose a new password", lead: "You'll stay logged in on this device.", cta: "Save password", action: updatePassword },
};

export function AuthForm({ mode, next, notice }: { mode: Mode; next?: string; notice?: { tone: "ok" | "bad" | "info"; text: string } | null }) {
  const c = COPY[mode];
  const [state, action, busy] = useActionState(c.action, {});
  const q = next ? `?next=${encodeURIComponent(next)}` : "";
  return (
    <div className="w-full max-w-md">
      <h1 className="text-h2">{c.title}</h1>
      <p className="mt-2 text-muted">{c.lead}</p>
      <div className="mt-6 grid gap-3">
        {notice && !state.error && !state.message && <Notice tone={notice.tone}>{notice.text}</Notice>}
        {state.error && <Notice tone="bad">{state.error}</Notice>}
        {state.message && <Notice tone="ok">{state.message}</Notice>}
      </div>
      <form action={action} className="mt-5 grid gap-5">
        {next && <input type="hidden" name="next" value={next} />}
        {mode === "register" && <Field id="name" label="Full name"><Input id="name" name="name" autoComplete="name" required defaultValue={state.fields?.name} key={`n${state.fields?.name}`} /></Field>}
        {mode !== "reset" && <Field id="email" label="Email"><Input id="email" name="email" type="email" autoComplete="email" inputMode="email" required defaultValue={state.fields?.email} key={`e${state.fields?.email}`} /></Field>}
        {mode !== "forgot" && (
          <Field id="password" label={mode === "reset" ? "New password" : "Password"} hint={mode === "login" ? undefined : "At least 8 characters."}>
            <Input id="password" name="password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={mode === "login" ? undefined : 8} required />
          </Field>
        )}
        {mode === "reset" && <Field id="confirm" label="Repeat new password"><Input id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={8} required /></Field>}
        <Button type="submit" size="lg" loading={busy}>{c.cta}</Button>
      </form>
      <div className="mt-6 grid gap-2 text-[0.95rem] text-muted">
        {mode === "login" && <><p>New here? <Link className={link} href={`/register${q}`}>Create an account</Link></p><p><Link className={link} href="/forgot-password">Forgot your password?</Link></p></>}
        {mode === "register" && <><p>Already have an account? <Link className={link} href={`/login${q}`}>Log in</Link></p><p>By creating an account you agree to our <Link className={link} href="/terms">terms</Link> and <Link className={link} href="/privacy">privacy policy</Link>.</p></>}
        {mode === "forgot" && <p><Link className={link} href="/login">Back to log in</Link></p>}
      </div>
    </div>
  );
}

/** The cart is saved to the account, so clear this device's copy on the way out. */
export function SignOutButton({ className }: { className?: string }) {
  return (
    <form action={signOut} onSubmit={() => { localStorage.removeItem("yt-cart-owner"); useCart.getState().load([]); }}>
      <button type="submit" className={className}>Log out</button>
    </form>
  );
}

/** Covers sessions that ended elsewhere, such as an expired login on a shared phone. */
export function ForgetOwner() {
  useEffect(() => { localStorage.removeItem("yt-cart-owner"); }, []);
  return null;
}
