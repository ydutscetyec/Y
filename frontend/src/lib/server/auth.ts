import "server-only";
import { redirect } from "next/navigation";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { cache } from "react";
import { supabaseServer } from "@/lib/supabase/server";
import { sql } from "./db";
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

/** Asks Supabase to verify the token, then reads the role from the database, never from the token. */
export const getUser = cache(async (): Promise<SessionUser | null> => {
  if (!ready.auth) return null;
  const { data, error } = await (await supabaseServer()).auth.getUser();
  if (!data.user) {
    // not reaching Supabase is not the same as being signed out
    if (error && isAuthRetryableFetchError(error)) throw new HttpError(503, "We couldn't check your login just now. Try again in a moment.");
    return null;
  }
  const find = () => sql()`select full_name, phone, role, email from profiles where id = ${data.user.id}`;
  let [p] = await find();
  if (!p) {
    // An account made before the tables existed has no profile. Without this it can log in
    // but every page sends it straight back to the login form.
    await sql()`insert into profiles (id, email, full_name) values (${data.user.id}, ${data.user.email ?? ""}, ${String(data.user.user_metadata?.full_name ?? "").slice(0, 120)}) on conflict (id) do nothing`;
    [p] = await find();
  }
  return { id: data.user.id, email: p.email, name: p.full_name, phone: p.phone, isAdmin: p.role === "admin" };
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
