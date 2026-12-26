import { NextResponse } from "next/server";
import { z } from "zod";
import { HttpError, requireAdmin } from "@/lib/server/auth";
import { asServer, sql } from "@/lib/server/db";
import { ready } from "@/lib/server/env";
import { generateModels, type ModelManifest } from "@/lib/server/generator";
import { route } from "@/lib/server/http";
import type { OrderSnapshot } from "@/lib/server/orders";

type Ctx = { params: Promise<{ item: string }> };
async function load(ctx: Ctx) {
  const id = z.uuid().parse((await ctx.params).item);
  const [row] = await sql()`select i.id, i.snapshot, o.order_number from order_items i join orders o on o.id = i.order_id where i.id = ${id}`;
  if (!row) throw new HttpError(404, "That order item doesn't exist.");
  return row as unknown as { id: string; snapshot: OrderSnapshot; order_number: string };
}

/** Generate STL and GLB files and keep them in Supabase Storage. */
export const POST = route(async (_req, ctx: Ctx) => {
  const admin = await requireAdmin();
  if (!ready.storage) throw new HttpError(503, "Supabase Storage isn't connected. Use Download instead.");
  const item = await load(ctx);
  const res = await generateModels(item.snapshot, { mode: "storage", reference: item.id });
  const m = (await res.json()) as ModelManifest;
  await asServer(admin.id, async (tx) => {
    await tx`update order_items set models = ${tx.json(m as never)}, models_generated_at = now() where id = ${item.id}`;
    await tx`insert into admin_audit_logs (actor_id, action, entity, entity_id, detail) values (${admin.id}, 'generate_models', 'order_items', ${item.id}, ${tx.json({ order: item.order_number })})`;
  });
  return NextResponse.json(m);
});

/** One-off zip straight from the generator. Works without storage. */
export const GET = route(async (_req, ctx: Ctx) => {
  await requireAdmin();
  const item = await load(ctx);
  const res = await generateModels(item.snapshot, { mode: "zip" });
  const label = (item.snapshot.design.text || "plain").replace(/[^A-Za-z0-9]+/g, "-");
  return new Response(res.body, {
    headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${item.order_number}_${label}.zip"`, "Cache-Control": "private, no-store" },
  });
});
