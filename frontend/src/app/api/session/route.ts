import { NextResponse } from "next/server";
import { getUser } from "@/lib/server/auth";
import { ready } from "@/lib/server/env";
import { route } from "@/lib/server/http";

export const dynamic = "force-dynamic";
export const GET = route(async () => {
  const u = await getUser();
  return NextResponse.json(
    { authReady: ready.auth, user: u && { id: u.id, name: u.name, email: u.email, phone: u.phone, isAdmin: u.isAdmin } },
    { headers: { "Cache-Control": "private, no-store" } },
  );
});
