"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { safeNext } from "./auth";
import { env, ready } from "./env";

export interface FormState { error?: string; message?: string; fields?: Record<string, string> }

const email = z.email("Enter a valid email address.").max(200);
const password = z.string().min(8, "Use at least 8 characters.").max(72, "Use 72 characters or fewer.");
const setup = { error: "Accounts aren't connected on this site yet." };
const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function signIn(_: FormState, f: FormData): Promise<FormState> {
  if (!ready.auth) return setup;
  const fields = { email: text(f, "email") };
  const parsed = email.safeParse(fields.email);
  if (!parsed.success) return { error: parsed.error.issues[0].message, fields };
  const { error } = await (await supabaseServer()).auth.signInWithPassword({ email: parsed.data, password: String(f.get("password") ?? "") });
  if (error) {
    if (error.code === "email_not_confirmed") return { error: "Confirm your email first. We sent a link when you registered.", fields };
    if (error.status === 429) return { error: "Too many attempts. Wait a minute, then try again.", fields };
    return { error: "That email and password don't match.", fields };
  }
  redirect(safeNext(f.get("next")));
}

export async function signUp(_: FormState, f: FormData): Promise<FormState> {
  if (!ready.auth) return setup;
  const fields = { email: text(f, "email"), name: text(f, "name") };
  const parsed = z.object({ name: z.string().min(2, "Enter your name.").max(120), email, password }).safeParse({ ...fields, password: String(f.get("password") ?? "") });
  if (!parsed.success) return { error: parsed.error.issues[0].message, fields };
  const next = safeNext(f.get("next"));
  const { data, error } = await (await supabaseServer()).auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: { data: { full_name: parsed.data.name }, emailRedirectTo: `${env.siteUrl}/auth/confirm?next=${encodeURIComponent(next)}` },
  });
  if (error && error.code !== "user_already_exists") {
    if (error.code === "weak_password") return { error: "Choose a stronger password.", fields };
    if (error.status === 429) return { error: "Too many attempts. Wait a few minutes, then try again.", fields };
    return { error: "We couldn't create the account. Try again in a moment.", fields };
  }
  if (data.session) redirect(next);
  // the same answer whether or not the address is already registered
  return { message: `Check ${parsed.data.email} for a link to confirm your account. Already registered? Log in instead.` };
}

export async function requestReset(_: FormState, f: FormData): Promise<FormState> {
  if (!ready.auth) return setup;
  const parsed = email.safeParse(text(f, "email"));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { error } = await (await supabaseServer()).auth.resetPasswordForEmail(parsed.data, { redirectTo: `${env.siteUrl}/auth/confirm?next=/reset-password` });
  if (error?.status === 429) return { error: "Too many requests. Wait a few minutes, then try again." };
  return { message: `If ${parsed.data} has an account, a reset link is on its way.` };
}

export async function updatePassword(_: FormState, f: FormData): Promise<FormState> {
  if (!ready.auth) return setup;
  const parsed = password.safeParse(String(f.get("password") ?? ""));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  if (parsed.data !== f.get("confirm")) return { error: "The two passwords don't match." };
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { error: "This reset link has expired. Request a new one." };
  const { error } = await supabase.auth.updateUser({ password: parsed.data });
  if (error) return { error: error.code === "same_password" ? "Choose a password you haven't used here before." : "The password wasn't changed. Request a new link and try again." };
  redirect("/account/profile?password=changed");
}

export async function signOut() {
  if (ready.auth) await (await supabaseServer()).auth.signOut();
  redirect("/login?signedout=1");
}
