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
  if (req.nextUrl.pathname === "/") {
    // Supabase sends people here when it doesn't recognise the address an email link should return to
    const to = req.nextUrl.clone();
    if (to.searchParams.has("code")) to.pathname = "/auth/confirm";
    else { to.pathname = "/login"; to.search = "?error=link"; }
    return NextResponse.redirect(to);
  }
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
  // Reads the cookie and only calls Supabase when the session has to be renewed. It isn't
  // proof of who this is: the page behind it verifies the token.
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error && isAuthRetryableFetchError(error)) return res; // the page decides; don't log anyone out over a hiccup
  const { pathname, search } = req.nextUrl;
  if (!session && /^\/(account|admin|checkout)(\/|$)/.test(pathname)) {
    const to = req.nextUrl.clone();
    to.pathname = "/login";
    to.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(to);
  }
  return res;
}

export const config = { matcher: [{ source: "/", has: [{ type: "query", key: "code" }] }, { source: "/", has: [{ type: "query", key: "error_code" }] },
  "/orders/:path*", "/account/:path*", "/customize/:path*", "/admin/:path*", "/checkout/:path*", "/login", "/register", "/reset-password", "/forgot-password"] }; // API routes renew the session themselves
