import { isAuthRetryableFetchError, type AuthError } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { z } from "zod";
import { HttpError, safeNext } from "@/lib/server/auth";
import { getCatalog } from "@/lib/server/catalog";
import { sql } from "@/lib/server/db";
import { alreadyMail, confirmMail, resetMail, send, sendLater } from "@/lib/server/email";
import { env, ready } from "@/lib/server/env";
import { id, quick } from "@/lib/server/quick";
import { route } from "@/lib/server/http";
import { clientIp, forgive, limit } from "@/lib/server/limit";
import { supabaseServer, supabaseService } from "@/lib/supabase/server";

/*
 * Logging in and signing up, as plain requests rather than server actions: a page that was
 * open while a new version went live can still use them, and the form keeps what was typed.
 * Answers are { redirect }, { message }, or { error, code? }.
 */
export const dynamic = "force-dynamic";

const email = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.").max(200));
const password = z.string().min(8, "Use at least 8 characters for the password.").max(72, "Use 72 characters or fewer for the password.");
const next = z.string().max(500).optional();
const ok = (body: { redirect?: string; message?: string }) => NextResponse.json(body, { headers: { "Cache-Control": "private, no-store" } });
const no = (status: number, error: string, code?: string) => NextResponse.json({ error, code }, { status });

/** We write the emails ourselves when Brevo is connected; otherwise Supabase's own mailer is tried. */
const ownMail = () => ready.email && ready.storage;
const confirmUrl = (token: string, type: string, to: string) => `${env.siteUrl}/auth/confirm?${new URLSearchParams({ token_hash: token, type, next: to })}`;
const account = async (address: string) => (await sql()`select id, email_confirmed_at from auth.users where lower(email) = ${address}`)[0] as { id: string; email_confirmed_at: string | null } | undefined;

function unreachable(error: AuthError | null) {
  if (error && isAuthRetryableFetchError(error)) throw new HttpError(503, "We couldn't reach the account service just now. Wait a few seconds, then try again.");
}

/** The shop's contact details, for the moments a customer is stuck and only the owner can help. */
async function contact() {
  const { site } = await getCatalog();
  return site.supportEmail || site.supportPhone || site.facebookUrl;
}
async function mailProblem(what: string) {
  const c = await contact().catch(() => "");
  return no(502, `${what} We can't send you the email right now.${c ? ` Message us at ${c} and we'll set it up for you.` : " Please try again later."}`, "mail");
}

/** Supabase's built-in mailer refuses addresses outside the project's team and stops at 2 an hour. */
function mailerRefused(error: AuthError) {
  const refused = ["email_address_not_authorized", "over_email_send_rate_limit"].includes(error.code ?? "") || /sending .*email/i.test(error.message);
  if (refused) console.error(`[auth] Supabase wouldn't send the email (${error.code ?? error.message}). Connect Brevo: see docs/DEPLOYMENT.md, "Email".`);
  return refused;
}

async function sendConfirmation(address: string, name: string, pass: string, to: string): Promise<boolean> {
  const { data, error } = await supabaseService().auth.admin.generateLink({ type: "signup", email: address, password: pass, options: { data: { full_name: name } } });
  unreachable(error);
  if (error) throw error;
  return send(confirmMail(address, name, confirmUrl(data.properties.hashed_token, "signup", to)));
}

const actions: Record<string, (req: Request, body: unknown) => Promise<Response>> = {
  async login(req, body) {
    const v = z.object({ email, password: z.string().min(1, "Enter your password.").max(200), next }).parse(body);
    const key = `login:${clientIp(req)}:${v.email}`;
    limit(key, 10, 15, "Too many tries. Wait 15 minutes, or reset your password.");
    const { data, error } = await (await supabaseServer()).auth.signInWithPassword({ email: v.email, password: v.password });
    unreachable(error);
    if (error?.code === "email_not_confirmed") return no(403, "Your email isn't confirmed yet. Open the link we emailed you, or get a new one.", "unconfirmed");
    if (error?.status === 429) return no(429, "Too many tries. Wait a minute, then try again.");
    if (error || !data.user) return no(400, "That email and password don't match. Check both, or reset your password.");
    forgive(key);
    const [p] = v.next ? [] : await quick(`select role from public.profiles where id = ${id(data.user.id)}`);
    return ok({ redirect: safeNext(v.next, p?.role === "admin" ? "/admin" : "/account") });
  },

  async register(req, body) {
    const v = z.object({ name: z.string().trim().min(2, "Enter your name.").max(120), email, password, next }).parse(body);
    limit(`mail:${clientIp(req)}`, 30, 60); // a whole school or mobile network can share one address
    limit(`mail:${v.email}`, 4, 60, "We've already sent a few emails to that address. Check your inbox and spam folder, or try again in an hour.");
    const to = safeNext(v.next);
    // the same answer whether or not the address is already registered
    const sent = { message: `Check ${v.email} for a link to confirm your account. It can take a minute, and it sometimes lands in spam. Already registered? Log in instead.` };

    if (ownMail()) {
      const user = await account(v.email);
      if (user?.email_confirmed_at) { sendLater(send(alreadyMail(v.email))); return ok(sent); }
      if (user) {
        // tried before and never confirmed: what they typed this time is what counts
        const { error } = await supabaseService().auth.admin.updateUserById(user.id, { password: v.password, user_metadata: { full_name: v.name } });
        unreachable(error);
        await sql()`update profiles set full_name = ${v.name} where id = ${user.id}`;
      }
      try {
        if (!(await sendConfirmation(v.email, v.name, v.password, to))) return mailProblem("Your account is almost ready.");
      } catch (e) {
        if ((e as AuthError).code === "weak_password") return no(400, "Choose a stronger password.");
        throw e;
      }
      return ok(sent);
    }

    const { data, error } = await (await supabaseServer()).auth.signUp({
      email: v.email, password: v.password,
      options: { data: { full_name: v.name }, emailRedirectTo: `${env.siteUrl}/auth/confirm?next=${encodeURIComponent(to)}` },
    });
    unreachable(error);
    if (error && error.code !== "user_already_exists") {
      if (error.code === "weak_password") return no(400, "Choose a stronger password.");
      if (mailerRefused(error)) return mailProblem("New accounts need a confirmation email.");
      if (error.status === 429) return no(429, "Too many attempts. Wait a few minutes, then try again.");
      console.error("[auth] sign-up failed", error.code, error.message);
      return no(502, "We couldn't create the account. Try again in a moment.");
    }
    return ok(data.session ? { redirect: to } : sent);
  },

  /** A new confirmation link, for people who lost the first one or never got it. */
  async resend(req, body) {
    const v = z.object({ email, next }).parse(body);
    limit(`mail:${clientIp(req)}`, 30, 60); // a whole school or mobile network can share one address
    limit(`mail:${v.email}`, 4, 60, "We've already sent a few emails to that address. Check your inbox and spam folder, or try again in an hour.");
    const to = safeNext(v.next), sent = { message: `If ${v.email} is waiting to be confirmed, a new link is on its way.` };
    if (ownMail()) {
      const user = await account(v.email);
      if (!user || user.email_confirmed_at) return ok(sent);
      // a magic link confirms the address too, and leaves the password alone
      const { data, error } = await supabaseService().auth.admin.generateLink({ type: "magiclink", email: v.email });
      unreachable(error);
      if (error) throw error;
      const [p] = await sql()`select full_name from profiles where id = ${user.id}`;
      return (await send(confirmMail(v.email, p?.full_name || "there", confirmUrl(data.properties.hashed_token, data.properties.verification_type, to)))) ? ok(sent) : mailProblem("Your account is almost ready.");
    }
    const { error } = await (await supabaseServer()).auth.resend({ type: "signup", email: v.email, options: { emailRedirectTo: `${env.siteUrl}/auth/confirm?next=${encodeURIComponent(to)}` } });
    unreachable(error);
    if (error && mailerRefused(error)) return mailProblem("Your account is almost ready.");
    if (error?.status === 429) return no(429, "Wait a minute before asking for another link.");
    return ok(sent);
  },

  async forgot(req, body) {
    const v = z.object({ email }).parse(body);
    limit(`mail:${clientIp(req)}`, 30, 60); // a whole school or mobile network can share one address
    limit(`mail:${v.email}`, 4, 60, "We've already sent a few emails to that address. Check your inbox and spam folder, or try again in an hour.");
    const sent = { message: `If ${v.email} has an account, a reset link is on its way. Check spam if you don't see it.` };
    if (ownMail()) {
      if (!(await account(v.email))) return ok(sent);
      const { data, error } = await supabaseService().auth.admin.generateLink({ type: "recovery", email: v.email });
      unreachable(error);
      if (error) throw error;
      return (await send(resetMail(v.email, confirmUrl(data.properties.hashed_token, "recovery", "/reset-password")))) ? ok(sent) : mailProblem("Your password wasn't changed.");
    }
    const { error } = await (await supabaseServer()).auth.resetPasswordForEmail(v.email, { redirectTo: `${env.siteUrl}/auth/confirm?next=/reset-password` });
    unreachable(error);
    if (error && mailerRefused(error)) return mailProblem("Your password wasn't changed.");
    if (error?.status === 429) return no(429, "Too many requests. Wait a few minutes, then try again.");
    return ok(sent);
  },

  async reset(_req, body) {
    const v = z.object({ password, confirm: z.string() }).parse(body);
    if (v.password !== v.confirm) return no(400, "The two passwords don't match.");
    const supabase = await supabaseServer();
    const { data, error: who } = await supabase.auth.getUser();
    unreachable(who);
    if (!data.user) return no(401, "This reset link has expired. Request a new one.", "expired");
    const { error } = await supabase.auth.updateUser({ password: v.password });
    unreachable(error);
    if (error) return no(400, error.code === "same_password" ? "Choose a password you haven't used here before." : error.code === "weak_password" ? "Choose a stronger password." : "The password wasn't changed. Request a new link and try again.");
    return ok({ redirect: "/account/profile?password=changed" });
  },

  /** This device only. The default would log the customer out of their phone and laptop alike. */
  async logout() {
    await (await supabaseServer()).auth.signOut({ scope: "local" });
    return ok({ redirect: "/login?signedout=1" });
  },
};

export const POST = route(async (req, ctx: { params: Promise<{ action: string }> }) => {
  const { action } = await ctx.params;
  if (!Object.hasOwn(actions, action)) throw new HttpError(404, "Not found.");
  if (!ready.auth) throw new HttpError(503, "Accounts aren't connected on this site yet.");
  if (!/form/.test(req.headers.get("content-type") ?? "")) return actions[action](req, await req.json().catch(() => ({})));

  // the button was pressed before the page's script had loaded, so answer with a page
  const page = { register: "/register", forgot: "/forgot-password", reset: "/reset-password" }[action] ?? "/login";
  const { next: raw, ...fields } = Object.fromEntries(await req.formData());
  const res = await actions[action](req, { ...fields, ...(raw ? { next: raw } : {}) }).catch((e) => { console.error("[auth]", e); return null; });
  const a = res?.ok ? await res.json() : null;
  const q = new URLSearchParams({ [a ? "sent" : "error"]: a ? "1" : "form", ...(raw ? { next: safeNext(raw) } : {}) });
  return NextResponse.redirect(`${env.siteUrl}${a?.redirect ?? `${a ? "/login" : page}?${q}`}`, 303);
});
