import "server-only";
import type { z } from "zod";
import { checkDesign, lineKey, variantOf } from "@/lib/catalog/design";
import type { DesignConfig } from "@/lib/geometry/types";
import { getCatalog } from "./catalog";
import { asCustomer } from "./db";
import { id, quickAs } from "./quick";
import type { lineSchema } from "./orders";

type Line = z.infer<typeof lineSchema>;

export async function readCart(userId: string) {
  const [rows] = await quickAs(userId, `
    select p.slug as "productSlug", i.variant_key as "variantKey", i.config as design, i.quantity
    from cart_items i join carts c on c.id = i.cart_id join products p on p.id = i.product_id
    where c.user_id = ${id(userId)} order by i.created_at`);
  return rows;
}

/** Replaces the saved cart, or folds the visitor's cart into it right after signing in. */
export async function writeCart(userId: string, lines: Line[], merge: boolean) {
  const { products, colors } = await getCatalog();
  await asCustomer(userId, async (tx) => {
    const [cart] = await tx`insert into carts (user_id) values (${userId}) on conflict (user_id) do update set updated_at = now() returning id`;
    if (!merge) await tx`delete from cart_items where cart_id = ${cart.id}`;
    for (const l of lines) {
      const p = products.find((x) => x.slug === l.productSlug);
      if (!p) continue;
      const variant = variantOf(p, l.variantKey)?.key ?? null;
      const { design } = checkDesign(p, l.design as DesignConfig, colors, variant);
      await tx`insert into cart_items (cart_id, product_id, variant_key, config, line_key, quantity)
        values (${cart.id}, ${p.id}, ${variant}, ${tx.json(design as never)}, ${lineKey(p.slug, variant, design)}, ${Math.min(l.quantity, p.maxQuantity)})
        on conflict (cart_id, line_key) do update set quantity = greatest(cart_items.quantity, excluded.quantity)`;
    }
  });
  return readCart(userId);
}
