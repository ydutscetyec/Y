import type { EmailOtpType } from "@supabase/supabase-js";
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
  const code = q.get("code"), token = q.get("token_hash"), type = q.get("type") as EmailOtpType | null;
  const { error } = code
    ? await supabase.auth.exchangeCodeForSession(code)
    : token && type
      ? await supabase.auth.verifyOtp({ token_hash: token, type })
      : { error: new Error("missing token") };
  if (error) return to("/login?error=link");
  return to(type === "recovery" ? "/reset-password" : safeNext(q.get("next")));
}
