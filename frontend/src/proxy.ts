import { createServerClient } from "@supabase/ssr";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Keeps the Supabase session fresh and turns visitors away from private pages early.
 * This is a convenience: every page, action and API route checks permissions again itself.
 */
export async function proxy(req: NextRequest) {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_ANON_KEY;
  let res = NextResponse.next({ request: req });
  if (!url || !key) return res;
  const supabase = createServerClient(url, key, {
    cookieOptions: { path: "/", sameSite: "lax", httpOnly: true, secure: req.headers.get("x-forwarded-proto") === "https" },
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll(list) {
        for (const { name, value } of list) req.cookies.set(name, value);
        res = NextResponse.next({ request: req });
        for (const { name, value, options } of list) res.cookies.set(name, value, options);
      },
    },
  });
  const { data, error } = await supabase.auth.getUser();
  if (error && isAuthRetryableFetchError(error)) return res; // the page decides; don't log anyone out over a hiccup
  const { pathname, search } = req.nextUrl;
  if (!data.user && /^\/(account|admin|checkout)(\/|$)/.test(pathname)) {
    const to = req.nextUrl.clone();
    to.pathname = "/login";
    to.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(to);
  }
  return res;
}

export const config = { matcher: ["/account/:path*", "/customize/:path*", "/admin/:path*", "/checkout/:path*", "/login", "/register", "/reset-password", "/api/((?!webhooks|health|catalog).*)"] };
