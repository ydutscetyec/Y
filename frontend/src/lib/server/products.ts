import "server-only";
import { z } from "zod";
import { photosOf } from "@/lib/catalog/photos";
import { starterProducts } from "@/lib/catalog/starter";
import type { AccessoryOption, Option } from "@/lib/catalog/types";
import type { ProductDoc, ProductDraft } from "@/lib/catalog/product-doc";
import { fontOptions } from "@/lib/geometry";
import { HttpError, type SessionUser } from "./auth";
import { forgetCatalog } from "./catalog";
import { asServer, sql, type Tx } from "./db";
import { env } from "./env";

/* What an administrator may save for a product. The form sends the whole product at once. */
const KEY = /^[a-z0-9-]{1,40}$/;
const centavos = z.number("Enter an amount in pesos.").int().min(0, "Prices can't be negative.").max(10_000_000, "That price is too high.");
export const slugify = (v: string) => v.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "");
const photoUrl = z.url("A photo has a broken address. Remove it and upload it again.").max(500)
  .refine((u) => u.startsWith("https://") || (!!env.supabaseUrl && u.startsWith(`${env.supabaseUrl}/storage/`)), "Photos must use https.");

/** An uploaded photo, or one that ships with the site, like the rings in public/renders/rings. */
const choicePhoto = z.union([z.string().max(200).regex(/^\/renders\/[a-z0-9/-]+\.webp$/), photoUrl], "A photo has a broken address. Remove it and upload it again.");

export const optionConfig = {
  text: z.object({
    min: z.number().int().min(0).max(1), max: z.number("Enter the most characters.").int().min(1, "Allow at least 1 character.").max(30, "30 characters is the most you can allow."), default: z.string().max(30), help: z.string().max(200).optional(), uppercase: z.boolean().optional(),
    charge: z.discriminatedUnion("mode", [
      z.object({ mode: z.literal("tiers"), tiers: z.array(z.object({ upTo: z.number().int().min(1).max(30), amount: centavos })).min(1).max(10) }),
      z.object({ mode: z.literal("perCharacter"), included: z.number().int().min(0).max(30), amount: centavos }),
    ]).optional(),
  }).refine((c) => c.max >= c.min, "The maximum can't be lower than the minimum."),
  font: z.object({ choices: z.array(z.enum(fontOptions.map((x) => x.key) as [string, ...string[]])).min(1, "Keep at least one font."), default: z.string() }).refine((c) => c.choices.includes(c.default), "The default font must be one of the choices."),
  color: z.object({ default: z.string().regex(KEY, "Choose a starting color."), needsText: z.boolean().optional(), choices: z.array(z.string().regex(KEY)).max(200).optional() })
    .refine((c) => !c.choices?.length || c.choices.includes(c.default), "The starting color must be one of the colors you offer."),
  accessory: z.object({ default: z.string(), choices: z.array(z.object({ key: z.string().regex(KEY), label: z.string().trim().min(1, "Name every choice.").max(60), amount: centavos, group: z.string().trim().min(1).max(40).optional(), unavailable: z.boolean().optional(), image: choicePhoto.optional() })).min(1, "Add at least one choice to every list.").max(40, "40 choices is the limit for one list.") })
    .refine((c) => new Set(c.choices.map((x) => x.key)).size === c.choices.length, "Two choices are the same.")
    .refine((c) => c.choices.some((x) => x.key === c.default && !x.unavailable), "The choice picked first has to be in stock."),
};

const optionBase = { key: z.string().regex(/^[a-z0-9-]{0,40}$/), label: z.string().trim().min(1, "Give every option a name.").max(60), active: z.boolean() };
const option = z.discriminatedUnion("kind", [
  z.object({ ...optionBase, kind: z.literal("text"), config: optionConfig.text }), z.object({ ...optionBase, kind: z.literal("font"), config: optionConfig.font }),
  z.object({ ...optionBase, kind: z.literal("color"), config: optionConfig.color }), z.object({ ...optionBase, kind: z.literal("accessory"), config: optionConfig.accessory }),
]);
const days = z.number("Enter the production days.").int("Use whole days.").min(0).max(90, "Production can take up to 90 days.");
export const productDraft = z.object({
  id: z.uuid().nullable(),
  generator: z.enum(["preset", "name-keychain", "clicker", "name-clicker", "roll-on-holder"]),
  name: z.string().trim().min(2, "Name the product.").max(120),
  slug: z.string().regex(/^[a-z0-9-]{0,80}$/, "Web address: use small letters, numbers and dashes."),
  category: z.union([z.uuid(), z.literal("")]), newCategory: z.string().trim().max(80),
  price: centavos, short: z.string().trim().max(200, "Keep the short description under 200 characters."), description: z.string().trim().max(3000, "Keep the description under 3,000 characters."),
  status: z.enum(["draft", "active", "archived"]), available: z.boolean(), days: z.tuple([days, days]),
  maxQuantity: z.number("Enter the most per order.").int().min(1, "Allow at least 1 per order.").max(500, "500 per order is the limit."),
  position: z.number().int().min(0).max(999).nullable(),
  images: z.array(z.object({ url: photoUrl, alt: z.string().trim().max(200), variant: z.string().regex(KEY).optional() })).max(12, "Twelve photos is the limit."),
  variants: z.array(z.object({ key: z.string().regex(KEY), name: z.string().trim().min(1, "Name every version.").max(60), priceDelta: z.number("Enter the price difference.").int().min(-10_000_000).max(10_000_000), scale: z.number("Enter a scale.").min(1, "Scale goes from 1.0 to 2.5.").max(2.5, "Scale goes from 1.0 to 2.5.").nullable(), inStock: z.boolean() })).max(30, "30 versions is the limit."),
  options: z.array(option).max(20, "20 options is the limit."),
}).superRefine((p, ctx) => {
  const bad = (message: string) => ctx.addIssue({ code: "custom", message });
  if (p.days[1] < p.days[0]) bad("The longest production time can't be shorter than the shortest.");
  if (!p.category && !p.newCategory) bad("Choose a category, or type a new one.");
  if (new Set(p.variants.map((v) => v.key)).size !== p.variants.length) bad("Two versions are the same.");
  if (new Set(p.variants.map((v) => v.name.toLowerCase())).size !== p.variants.length) bad("Two versions have the same name.");
  if (p.variants.length && p.variants.every((v) => !v.inStock)) bad("At least one version has to be in stock. To stop orders, turn off \"Taking orders\" instead.");
  if (p.variants.some((v) => p.price + v.priceDelta < 0)) bad("A version costs less than ₱0. Check its price difference.");
  if (p.options.filter((o) => o.kind === "text").length > 1) bad("One text box is the limit.");
  if (p.options.filter((o) => o.key === "accessory").length > 1) bad("One keychain ring list is the limit.");
}) satisfies z.ZodType<ProductDraft>;

/** The parts the generator can't do without. */
const fixedOptions = (generator: string) => (generator === "preset" ? [] : starterProducts().find((p) => p.generator === generator)!.options.filter((o) => o.kind !== "accessory"));

/** The product as the form edits it, including versions and options that are switched off. */
export async function readProduct(id: string): Promise<ProductDoc | null> {
  const db = sql();
  const [p] = await db`select p.*,
      coalesce((select jsonb_agg(jsonb_build_object('key', v.key, 'name', v.name, 'priceDelta', v.price_delta, 'scale', v.scale, 'inStock', v.is_active) order by v.sort_order) from product_variants v where v.product_id = p.id), '[]') as variants,
      coalesce((select jsonb_agg(jsonb_build_object('key', o.key, 'kind', o.kind, 'label', o.label, 'config', o.config, 'active', o.is_active) order by o.sort_order) from customization_options o where o.product_id = p.id), '[]') as options
    from products p where p.id = ${id}`;
  if (!p) return null;
  const fixed = new Set(fixedOptions(p.generator).map((o) => o.key));
  return {
    id: p.id, generator: p.generator, name: p.name, slug: p.slug, category: p.category_id, newCategory: "", price: p.base_price, priceConfirmed: p.price_confirmed,
    short: p.short_description, description: p.description, status: p.status, available: p.is_available, days: [p.production_days_min, p.production_days_max],
    maxQuantity: p.max_quantity, position: p.sort_order, images: p.images, variants: p.variants,
    options: p.options.map((o: Option & { active: boolean }) => ({ ...o, fixed: fixed.has(o.key) })),
    builtInPhoto: photosOf({ slug: p.slug, name: p.name, images: [] })[0]?.url ?? null,
  };
}

type Rings = { label: string; config: AccessoryOption["config"] } | null;
/** What the form offers to pick from. `rings` is the list the shop already uses, so nobody types it twice. */
export async function formLists() {
  const db = sql();
  const [categories, colors, [ring]] = await Promise.all([
    db`select id, name from product_categories where is_active order by sort_order, name`, db`select slug, name, hex from filament_colors order by sort_order, name`,
    db`select o.label, o.config from customization_options o join products p on p.id = o.product_id where o.key = 'accessory' and p.status <> 'archived' order by jsonb_array_length(o.config->'choices') desc, p.sort_order limit 1`,
  ]);
  return { categories: [...categories] as unknown as { id: string; name: string }[], colors: [...colors] as unknown as { slug: string; name: string; hex: string }[], rings: (ring ? { label: ring.label, config: ring.config } : null) as Rings };
}

/** A blank product of each kind. The generated ones start with the options their geometry supports. */
export async function blankProducts(category: string, ring: Rings): Promise<Record<ProductDoc["generator"], ProductDoc>> {
  const base: ProductDoc = {
    id: null, generator: "preset", name: "", slug: "", category, newCategory: "", price: 0, priceConfirmed: true, short: "", description: "", status: "draft", available: true, days: [3, 5], maxQuantity: 10, position: null, images: [], variants: [], options: [], builtInPhoto: null,
  };
  const made = (generator: ProductDoc["generator"]): ProductDoc => {
    const p = starterProducts().find((x) => x.generator === generator)!, fixed = new Set(fixedOptions(generator).map((o) => o.key));
    return {
      ...base, generator, days: p.productionDays, maxQuantity: p.maxQuantity, short: p.shortDescription, description: p.description,
      variants: p.variants.map((v) => ({ key: v.key, name: v.name, priceDelta: v.priceDelta, scale: v.scale ?? null, inStock: true })),
      options: p.options.map((o) => ({ ...o, ...(o.key === "accessory" && ring ? { label: ring.label, config: ring.config } : {}), active: true, fixed: fixed.has(o.key) }) as ProductDoc["options"][number]),
    };
  };
  return { preset: base, "name-keychain": made("name-keychain"), clicker: made("clicker"), "name-clicker": made("name-clicker"), "roll-on-holder": made("roll-on-holder") };
}

async function freeSlug(tx: Tx, wanted: string, id: string | null) {
  const base = wanted || "product";
  for (let n = 1; n < 100; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    const [taken] = await tx`select id from products where slug = ${slug}`;
    if (!taken || taken.id === id) return slug;
  }
  throw new HttpError(409, "Choose a different web address.");
}

export async function saveProduct(user: SessionUser, p: z.infer<typeof productDraft>): Promise<ProductDoc> {
  const id = await asServer(user.id, async (tx) => {
    const [before] = p.id ? await tx`select slug, generator, base_price, status from products where id = ${p.id} for update` : [];
    if (p.id && !before) throw new HttpError(404, "That product doesn't exist any more.");
    const generator = before?.generator ?? p.generator;

    // options keep their key for good: carts, saved designs and orders refer to it
    const used = new Set(p.options.map((o) => o.key).filter(Boolean));
    const options = p.options.map((o) => {
      if (o.key) return o;
      let key = o.kind === "text" ? "text" : slugify(o.label).slice(0, 30) || "option";
      if (key === "accessory" || (generator !== "preset" && ["letters", "plate", "legend", "button", "body", "cap", "heart", "top", "flower", "font", "name"].includes(key))) key = `${key}-option`;
      for (let n = 2, stem = key; used.has(key); n++) key = `${stem}-${n}`;
      used.add(key);
      return { ...o, key };
    });
    for (const f of fixedOptions(generator))
      if (!options.some((o) => o.key === f.key && o.kind === f.kind && o.active)) throw new HttpError(400, `${f.label} is part of the 3D model, so it can't be removed.`);
    const keys = new Set(p.variants.map((v) => v.key));
    const images = p.images.map(({ variant, ...i }) => ({ ...i, ...(variant && keys.has(variant) ? { variant } : {}) }));

    const slug = await freeSlug(tx, p.slug || slugify(p.name), p.id);
    if (p.status === "active" && generator === "preset" && !photosOf({ slug, name: p.name, images }).length) throw new HttpError(400, "Add a photo before you publish. Customers need to see what they're buying.");
    if (p.status === "active" && p.price + Math.max(0, ...p.variants.map((v) => v.priceDelta)) === 0) throw new HttpError(400, "Set a price before you publish.");
    let category = p.category;
    if (!category) {
      const [c] = await tx`insert into product_categories (slug, name, sort_order) values (${slugify(p.newCategory) || "category"}, ${p.newCategory}, (select coalesce(max(sort_order), 0) + 1 from product_categories))
        on conflict (slug) do update set is_active = true returning id`;
      category = c.id;
    }
    const row = {
      slug, category_id: category, name: p.name, short_description: p.short, description: p.description, base_price: p.price, price_confirmed: true, status: p.status, is_available: p.available,
      production_days_min: p.days[0], production_days_max: p.days[1], max_quantity: p.maxQuantity,
    };
    let productId = p.id;
    if (productId) await tx`update products set ${tx(row)}, images = ${tx.json(images as never)}, sort_order = coalesce(${p.position}, sort_order) where id = ${productId}`;
    else {
      const presets = generator === "preset" ? [] : starterProducts().find((x) => x.generator === generator)!.presets;
      const [made] = await tx`insert into products ${tx({ ...row, generator })} returning id`;
      productId = made.id as string;
      await tx`update products set images = ${tx.json(images as never)}, presets = ${tx.json(presets as never)}, sort_order = coalesce(${p.position}, (select least(999, coalesce(max(sort_order), 0) + 1) from products)) where id = ${productId}`;
      await tx`insert into product_models (product_id, source_note) values (${productId}, ${generator === "preset" ? "Printed from your own file" : "Standard geometry"})`;
    }
    await tx`delete from product_variants where product_id = ${productId}`;
    for (const [i, v] of p.variants.entries())
      await tx`insert into product_variants (product_id, key, name, price_delta, scale, is_active, sort_order) values (${productId}, ${v.key}, ${v.name}, ${v.priceDelta}, ${generator === "name-keychain" ? v.scale : null}, ${v.inStock}, ${i})`;
    await tx`delete from customization_options where product_id = ${productId} and not (key = any(${options.map((o) => o.key)}))`;
    for (const [i, o] of options.entries())
      await tx`insert into customization_options (product_id, key, kind, label, config, sort_order, is_active) values (${productId}, ${o.key}, ${o.kind}, ${o.label}, ${tx.json(o.config as never)}, ${i}, ${o.active})
        on conflict (product_id, key) do update set kind = excluded.kind, label = excluded.label, config = excluded.config, sort_order = excluded.sort_order, is_active = excluded.is_active`;
    await tx`insert into admin_audit_logs (actor_id, action, entity, entity_id, detail) values (${user.id}, ${before ? "save_product" : "create_product"}, 'products', ${productId},
      ${tx.json({ name: p.name, price: { from: before?.base_price ?? null, to: p.price }, status: { from: before?.status ?? null, to: p.status } })})`;
    return productId;
  });
  forgetCatalog();
  return (await readProduct(id))!;
}

/** The shop stocks one set of rings, so entering them once should be enough. */
export async function saveRingsEverywhere(user: SessionUser, label: string, config: z.infer<(typeof optionConfig)["accessory"]>): Promise<number> {
  const rows = await asServer(user.id, async (tx) => {
    const done = await tx`update customization_options o set label = ${label}, config = ${tx.json(config as never)} from products p
      where p.id = o.product_id and o.key = 'accessory' and o.is_active and p.status <> 'archived' returning o.id`;
    await tx`insert into admin_audit_logs (actor_id, action, entity, entity_id, detail) values (${user.id}, 'save_rings_everywhere', 'customization_options', '', ${tx.json({ products: done.length, label })})`;
    return done;
  });
  forgetCatalog();
  return rows.length;
}
