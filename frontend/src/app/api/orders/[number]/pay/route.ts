import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { route } from "@/lib/server/http";
import { startPayment } from "@/lib/server/orders";

const body = z.object({ method: z.enum(["gcash", "maya"]), amount: z.enum(["deposit", "full", "balance"]) });
export const POST = route(async (req, ctx: { params: Promise<{ number: string }> }) => {
  const user = await requireUser();
  const { method, amount } = body.parse(await req.json());
  return NextResponse.json({ redirectUrl: await startPayment(user, (await ctx.params).number, method, amount) });
});
