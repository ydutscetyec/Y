import "server-only";
import { redirect } from "next/navigation";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { cache } from "react";
import { supabaseServer } from "@/lib/supabase/server";
import { sql } from "./db";
import { id, quick } from "./quick";
import { ready } from "./env";

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  phone: string;
  isAdmin: boolean;
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

interface Claims { id: string; email: string; name: string }
/** Tokens checked in the last minute, by the whole token. One page asks several times. */
const checked = new Map<string, { until: number; who: Claims }>();

/** Checks the token's signature here if the project's keys allow it, otherwise by asking Supabase. */
async function readToken(): Promise<Claims | null> {
  const offline = () => new HttpError(503, "We couldn't check your login just now. Try again in a moment.");
  const { auth } = await supabaseServer();
  const { data: { session }, error } = await auth.getSession(); // from the cookie, renewed if it ran out
  // not reaching Supabase is not the same as being signed out
  if (!session) { if (error && isAuthRetryableFetchError(error)) throw offline(); return null; }
  const token = session.access_token, now = Date.now(), known = checked.get(token);
  if (known && known.until > now) return known.who;
  // getClaims throws, instead of answering, for a token whose header was tampered with
  const { data, error: bad } = await auth.getClaims(token).catch((error) => ({ data: null, error }));
  if (!data) { if (bad && isAuthRetryableFetchError(bad)) throw offline(); return null; }
  const { sub, email, exp, user_metadata } = data.claims;
  const who = { id: sub, email: email ?? "", name: String(user_metadata?.full_name ?? "").slice(0, 120) };
  if (checked.size > 500) for (const [k, v] of checked) if (v.until <= now) checked.delete(k);
  checked.set(token, { until: Math.min(now + 60_000, exp * 1000), who });
  return who;
}

/** The token says who it is. The role always comes from the database, never from the token. */
export const getUser = cache(async (): Promise<SessionUser | null> => {
  if (!ready.auth) return null;
  const who = await readToken();
  if (!who) return null;
  const find = () => quick(`select full_name, phone, role, email from public.profiles where id = ${id(who.id)}`);
  let [p] = await find();
  if (!p) {
    // An account made before the tables existed has no profile. Without this it can log in
    // but every page sends it straight back to the login form.
    try {
      await sql()`insert into profiles (id, email, full_name) values (${who.id}, ${who.email}, ${who.name}) on conflict (id) do nothing`;
    } catch (e) {
      if ((e as { code?: string }).code === "23503") return null; // the account itself was deleted
      throw e;
    }
    [p] = await find();
  }
  return { id: who.id, email: p.email, name: p.full_name, phone: p.phone, isAdmin: p.role === "admin" };
});

/** For pages: sends visitors to sign in and brings them back. */
export async function requireUserPage(next: string): Promise<SessionUser> {
  return (await getUser()) ?? redirect(`/login?next=${encodeURIComponent(next)}`);
}
export async function requireAdminPage(): Promise<SessionUser> {
  const user = await requireUserPage("/admin");
  if (!user.isAdmin) redirect("/account");
  return user;
}
/** For route handlers and server actions. Every one of them calls this first. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getUser();
  if (!user) throw new HttpError(401, "Sign in to continue.");
  return user;
}
export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireUser();
  if (!user.isAdmin) throw new HttpError(403, "Only administrators can do this.");
  return user;
}

/** Only ever redirect inside this site. */
export function safeNext(next: unknown, fallback = "/account"): string {
  return typeof next === "string" && /^\/(?![/\\])[^\s\\]*$/.test(next) ? next : fallback;
}
