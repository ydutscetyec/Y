import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { asCustomer } from "@/lib/server/db";
import { route } from "@/lib/server/http";

/** The customer has seen their order news. Sent by the page once it is on screen. */
export const POST = route(async () => {
  const user = await requireUser();
  await asCustomer(user.id, (tx) => tx`update notifications set read_at = now() where user_id = ${user.id} and read_at is null`);
  return NextResponse.json({ ok: true });
});
