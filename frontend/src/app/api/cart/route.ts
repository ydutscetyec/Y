import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { readCart, writeCart } from "@/lib/server/cart";
import { route } from "@/lib/server/http";
import { lineSchema } from "@/lib/server/orders";

const body = z.object({ items: z.array(lineSchema).max(40) });
export const GET = route(async () => NextResponse.json({ items: await readCart((await requireUser()).id) }));
export const PUT = route(async (req) => {
  const user = await requireUser();
  return NextResponse.json({ items: await writeCart(user.id, body.parse(await req.json()).items, false) });
});
/** Merge: called once after signing in. */
export const POST = route(async (req) => {
  const user = await requireUser();
  return NextResponse.json({ items: await writeCart(user.id, body.parse(await req.json()).items, true) });
});
