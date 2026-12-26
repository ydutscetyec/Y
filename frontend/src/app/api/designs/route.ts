import { NextResponse } from "next/server";
import { z } from "zod";
import { checkDesign, variantOf } from "@/lib/catalog/design";
import type { DesignConfig } from "@/lib/geometry/types";
import { HttpError, requireUser } from "@/lib/server/auth";
import { getCatalog } from "@/lib/server/catalog";
import { asCustomer } from "@/lib/server/db";
import { route } from "@/lib/server/http";
import { designSchema } from "@/lib/server/orders";

const body = z.object({ productSlug: z.string().max(80), variantKey: z.string().max(40).nullish(), design: designSchema, name: z.string().trim().max(80).optional() });
export const POST = route(async (req) => {
  const user = await requireUser();
  const input = body.parse(await req.json());
  const { products, colors } = await getCatalog();
  const p = products.find((x) => x.slug === input.productSlug);
  if (!p) throw new HttpError(404, "That product is no longer available.");
  const { design, issues } = checkDesign(p, input.design as DesignConfig, colors, input.variantKey);
  const blocking = issues.find((i) => i.field === "text");
  if (blocking) throw new HttpError(400, blocking.message);
  const [row] = await asCustomer(user.id, async (tx) => {
    const [{ n }] = await tx`select count(*)::int as n from saved_designs`;
    if (n >= 60) throw new HttpError(409, "You have 60 saved designs. Delete one to save another.");
    return tx`insert into saved_designs (user_id, product_id, name, variant_key, config)
      values (${user.id}, ${p.id}, ${input.name || design.text || p.name}, ${variantOf(p, input.variantKey)?.key ?? null}, ${tx.json(design as never)}) returning id`;
  });
  return NextResponse.json({ id: row.id });
});
