import type { EmailOtpType } from "@supabase/supabase-js";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { safeNext } from "@/lib/server/auth";
import { env, ready } from "@/lib/server/env";
import { supabaseServer } from "@/lib/supabase/server";

/** Landing point for the links in confirmation and password reset emails. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const to = (path: string) => NextResponse.redirect(`${env.siteUrl}${path}`);
  if (!ready.auth) return to("/login?error=setup");
  const supabase = await supabaseServer();
  const code = q.get("code"), token = q.get("token_hash"), type = q.get("type") as EmailOtpType | null, next = safeNext(q.get("next"));
  if (!code && !(token && type)) return to("/login?error=link");
  const { error } = code ? await supabase.auth.exchangeCodeForSession(code) : await supabase.auth.verifyOtp({ token_hash: token!, type: type! });
  if (error) {
    // pressing the link a second time, when the first press already logged them in
    const { data } = await supabase.auth.getUser();
    if (data.user && type !== "recovery") return to(next);
    if (isAuthRetryableFetchError(error)) return to("/login?error=busy");
    if (type === "recovery" || next === "/reset-password") return to("/forgot-password?error=link");
    // A code only works in the browser that signed up. Opened in the mail app instead, it
    // fails here, but the address has been confirmed by then and logging in works.
    return to(`/login?error=${code ? "browser" : "link"}${next === "/account" ? "" : `&next=${encodeURIComponent(next)}`}`);
  }
  return to(type === "recovery" ? "/reset-password" : next);
}
