import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { asCustomer } from "@/lib/server/db";
import { route } from "@/lib/server/http";

export const DELETE = route(async (_req, ctx: { params: Promise<{ id: string }> }) => {
  const user = await requireUser();
  const id = z.uuid().parse((await ctx.params).id);
  await asCustomer(user.id, (tx) => tx`delete from saved_designs where id = ${id}`);
  return NextResponse.json({ ok: true });
});
