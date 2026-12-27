import { NextResponse } from "next/server";
import { readUpdates } from "@/lib/server/account";
import { getUser } from "@/lib/server/auth";
import { ready } from "@/lib/server/env";
import { route } from "@/lib/server/http";

export const dynamic = "force-dynamic";
/** Who is signed in, and any news about their orders. Pages that stay open ask again now and then. */
export const GET = route(async () => {
  const u = await getUser();
  const updates = u && (await readUpdates(u.id).catch((e) => { console.error("[updates]", e); return null; }));
  return NextResponse.json(
    { authReady: ready.auth, user: u && { id: u.id, name: u.name, email: u.email, phone: u.phone, isAdmin: u.isAdmin }, updates },
    { headers: { "Cache-Control": "private, no-store" } },
  );
});
