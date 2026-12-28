import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { route } from "@/lib/server/http";
import { cancelOrder } from "@/lib/server/orders";

/** A customer calls off an order they haven't paid for. */
export const POST = route(async (_req, ctx: { params: Promise<{ number: string }> }) => {
  await cancelOrder(await requireUser(), (await ctx.params).number);
  return NextResponse.json({ ok: true });
});
