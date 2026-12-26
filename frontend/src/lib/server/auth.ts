import "server-only";
import { redirect } from "next/navigation";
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

/** Asks Supabase to verify the token, then reads the role from the database, never from the token. */
export const getUser = cache(async (): Promise<SessionUser | null> => {
  if (!ready.auth) return null;
  const { data } = await (await supabaseServer()).auth.getUser();
  if (!data.user) return null;
  const [p] = await sql()`select full_name, phone, role, email from profiles where id = ${data.user.id}`;
  if (!p) return null;
  return { id: data.user.id, email: p.email, name: p.full_name, phone: p.phone, isAdmin: p.role === "admin" };
});

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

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
