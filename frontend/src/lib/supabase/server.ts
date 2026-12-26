import "server-only";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { env } from "@/lib/server/env";

export const cookieOptions: CookieOptions = {
  path: "/",
  sameSite: "lax",
  httpOnly: true, // the browser never needs the token: every auth call goes through the server
  secure: process.env.NODE_ENV === "production" && env.siteUrl.startsWith("https:"),
};

export async function supabaseServer() {
  const jar = await cookies();
  return createServerClient(env.supabaseUrl, env.supabaseAnonKey, {
    cookieOptions,
    cookies: {
      getAll: () => jar.getAll(),
      setAll(list) {
        try {
          for (const { name, value, options } of list) jar.set(name, value, options);
        } catch {
          // Server Components can't write cookies; proxy.ts refreshes the session instead.
        }
      },
    },
  });
}

/** Service role client, for Storage only. Never import this from client code. */
export function supabaseService() {
  return createClient(env.supabaseUrl, env.supabaseServiceKey, { auth: { persistSession: false, autoRefreshToken: false } });
}
