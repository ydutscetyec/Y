import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { route } from "@/lib/server/http";
import { checkoutSchema, placeOrder } from "@/lib/server/orders";

export const POST = route(async (req) => {
  const user = await requireUser();
  return NextResponse.json(await placeOrder(user, checkoutSchema.parse(await req.json())));
});
