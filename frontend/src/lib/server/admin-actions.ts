"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { starterCatalog } from "@/lib/catalog/starter";
import { fontOptions } from "@/lib/geometry";
import { peso } from "@/lib/money";
import { METHOD, NEXT, ORDER_STATUS, type OrderStatus } from "@/lib/status";
import { HttpError, requireAdmin, type SessionUser } from "./auth";
import type { FormState } from "./auth-actions";
import { forgetCatalog } from "./catalog";
import { asServer, type Tx } from "./db";

/*
 * Server actions are public endpoints. Every action below goes through admin(), which checks
 * the role in the database, validates the input and writes the audit log in the same transaction.
 */
type Audit = (action: string, entity: string, id: string, detail?: object) => Promise<unknown>;

async function admin(work: (tx: Tx, user: SessionUser, audit: Audit) => Promise<string>, note = ""): Promise<FormState> {
  try {
    const user = await requireAdmin();
    const message = await asServer(user.id, (tx) =>
      work(tx, user, (action, entity, id, detail = {}) => tx`insert into admin_audit_logs (actor_id, action, entity, entity_id, detail) values (${user.id}, ${action}, ${entity}, ${id}, ${tx.json(detail as never)})`), note);
    forgetCatalog();
    revalidatePath("/", "layout");
    return { message };
  } catch (e) {
    if (e instanceof HttpError) return { error: e.message };
    if (e instanceof z.ZodError) return { error: e.issues[0]?.message ?? "Check the form." };
    const pg = e as { code?: string; message?: string };
    if (pg.code === "23505") return { error: "That name or address is already used. Choose another." };
    if (pg.code === "23503") return { error: "Something still uses this, so it can't be removed." };
    if (pg.code === "P0001") return { error: pg.message }; // a rule from the database, already readable
    console.error(e);
    return { error: "The change wasn't saved. Try again." };
  }
}

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const on = (f: FormData, k: string) => f.get(k) === "on";
const pesos = (label: string, min = 0) =>
  z.string().trim().regex(/^-?\d{1,6}(\.\d{1,2})?$/, `${label}: enter an amount in pesos, like 120 or 120.50.`).transform((v) => Math.round(Number(v) * 100)).refine((v) => v >= min, `${label} is too low.`);
const whole = (label: string, min: number, max: number) => z.coerce.number(`${label}: enter a number.`).int(`${label}: use a whole number.`).min(min, `${label} must be at least ${min}.`).max(max, `${label} can be at most ${max}.`);
const slugify = (v: string) => v.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
const url = (label: string) => z.string().trim().max(300).refine((v) => !v || /^https:\/\/\S+$/.test(v), `${label}: start with https://`);

/* ---------------------------------------------------------------- orders */

export async function setOrderStatus(_: FormState, f: FormData): Promise<FormState> {
  const id = str(f, "id"), to = str(f, "to") as OrderStatus, note = str(f, "note").slice(0, 300);
  return admin(async (tx, _u, audit) => {
    const [o] = await tx`select id, user_id, order_number, status, balance from orders where id = ${id} for update`;
    if (!o) throw new HttpError(404, "That order doesn't exist.");
    if (!NEXT[o.status as OrderStatus].includes(to)) throw new HttpError(409, `An order can't go from ${ORDER_STATUS[o.status as OrderStatus].label} to ${ORDER_STATUS[to]?.label ?? to}. Refresh the page.`);
    await tx`update orders set status = ${to} where id = ${id}`;
    const body = to === "ready_for_pickup" && o.balance > 0 ? `Bring your order number and the remaining ${peso(o.balance)}.` : note || ORDER_STATUS[to].note;
    await tx`insert into notifications (user_id, order_id, title, body) values (${o.user_id}, ${id}, ${`${o.order_number}: ${ORDER_STATUS[to].label}`}, ${body})`;
    await audit("order_status", "orders", id, { order: o.order_number, from: o.status, to, note });
    return `${o.order_number} is now ${ORDER_STATUS[to].label}`;
  }, note);
}

export async function recordPayment(_: FormState, f: FormData): Promise<FormState> {
  return admin(async (tx, user, audit) => {
    const v = z.object({ id: z.uuid(), amount: pesos("Amount", 1), method: z.enum(["gcash", "maya", "cash"]), reference: z.string().max(80), seen: z.literal(true, "Confirm that you've received the money.") })
      .parse({ id: str(f, "id"), amount: str(f, "amount"), method: str(f, "method"), reference: str(f, "reference"), seen: on(f, "seen") });
    if (v.method !== "cash" && !v.reference) throw new HttpError(400, `Enter the ${METHOD[v.method]} reference number.`);
    const [o] = await tx`select id, user_id, order_number, status, balance, amount_paid, deposit_due, total from orders where id = ${v.id} for update`;
    if (!o) throw new HttpError(404, "That order doesn't exist.");
    if (["cancelled", "completed"].includes(o.status)) throw new HttpError(409, "This order is closed.");
    if (v.amount > o.balance) throw new HttpError(409, `Only ${peso(o.balance)} is still owed.`);
    const kind = o.amount_paid >= o.deposit_due ? "balance" : v.amount >= o.total ? "full" : "deposit";
    const [p] = await tx`insert into payments (order_id, kind, method, provider, amount, status, reference, recorded_by, paid_at)
      values (${o.id}, ${kind}, ${v.method}, 'manual', ${v.amount}, 'paid', ${v.reference}, ${user.id}, now()) returning id`;
    await tx`insert into notifications (user_id, order_id, title, body) values (${o.user_id}, ${o.id}, ${`Payment received for ${o.order_number}`}, ${`${peso(v.amount)} received. ${o.balance - v.amount > 0 ? `${peso(o.balance - v.amount)} left to pay.` : "Your order is fully paid."}`})`;
    await audit("record_payment", "payments", p.id, { order: o.order_number, amount: v.amount, method: v.method, reference: v.reference });
    return `${peso(v.amount)} recorded`;
  }, "Payment recorded by an administrator");
}

/** Bookkeeping only: the money itself is returned from the PayMongo dashboard or in person. */
export async function markRefunded(_: FormState, f: FormData): Promise<FormState> {
  const id = str(f, "id");
  return admin(async (tx, _u, audit) => {
    const [p] = await tx`update payments set status = 'refunded' where id = ${id} and status = 'paid' returning amount, order_id`;
    if (!p) throw new HttpError(409, "Only a paid payment can be marked as refunded.");
    await audit("mark_refunded", "payments", id, { amount: p.amount });
    return `${peso(p.amount)} marked as refunded`;
  });
}

/* ---------------------------------------------------------------- products */

export async function createProduct(_: FormState, f: FormData): Promise<FormState> {
  let newId = "";
  const res = await admin(async (tx, _u, audit) => {
    const v = z.object({ name: z.string().min(2, "Name the product.").max(120), generator: z.enum(["name-keychain", "clicker", "name-clicker", "preset"]), category: z.uuid("Choose a category."), price: pesos("Base price") })
      .parse({ name: str(f, "name"), generator: str(f, "generator"), category: str(f, "category"), price: str(f, "price") });
    // a new product starts with the options its geometry really supports
    const base = starterCatalog().products.find((p) => p.generator === v.generator)!;
    const [p] = await tx`insert into products (slug, category_id, name, short_description, description, generator, base_price, price_confirmed, presets, sort_order)
      values (${slugify(v.name)}, ${v.category}, ${v.name}, ${base.shortDescription}, ${base.description}, ${v.generator}, ${v.price}, true, ${tx.json(base.presets as never)}, 100) returning id`;
    newId = p.id;
    await tx`insert into product_models (product_id, source_note) values (${p.id}, 'Standard geometry')`;
    for (const [i, x] of base.variants.entries()) await tx`insert into product_variants (product_id, key, name, scale, sort_order) values (${p.id}, ${x.key}, ${x.name}, ${x.scale ?? null}, ${i})`;
    for (const [i, o] of base.options.entries()) await tx`insert into customization_options (product_id, key, kind, label, config, sort_order) values (${p.id}, ${o.key}, ${o.kind}, ${o.label}, ${tx.json(o.config as never)}, ${i})`;
    await audit("create_product", "products", p.id, { name: v.name });
    return "Product created as a draft";
  });
  if (res.message) redirect(`/admin/products/${newId}`);
  return res;
}

export async function saveProduct(_: FormState, f: FormData): Promise<FormState> {
  return admin(async (tx, _u, audit) => {
    const v = z.object({
      id: z.uuid(), name: z.string().min(2, "Name the product.").max(120), slug: z.string().regex(/^[a-z0-9-]{1,80}$/, "Address: use small letters, numbers and dashes."), category: z.uuid("Choose a category."),
      short: z.string().max(200, "Keep the short description under 200 characters."), description: z.string().max(3000), price: pesos("Base price"), status: z.enum(["draft", "active", "archived"]),
      min: whole("Production days", 0, 90), max: whole("Production days", 0, 90), quantity: whole("Maximum quantity", 1, 500), order: whole("Position", 0, 999),
      images: z.string().transform((s, ctx) => { try { return JSON.parse(s || "[]"); } catch { ctx.addIssue("Images are invalid."); return z.NEVER; } }).pipe(z.array(z.object({ url: z.url().startsWith("https://", "Images must use https.").max(500), alt: z.string().max(200) })).max(8, "Eight images is the limit.")),
    }).parse({ id: str(f, "id"), name: str(f, "name"), slug: str(f, "slug"), category: str(f, "category"), short: str(f, "short"), description: str(f, "description"), price: str(f, "price"), status: str(f, "status"), min: str(f, "min"), max: str(f, "max"), quantity: str(f, "quantity"), order: str(f, "order"), images: str(f, "images") });
    if (v.max < v.min) throw new HttpError(400, "The longest production time can't be shorter than the shortest.");
    const [before] = await tx`select base_price, status from products where id = ${v.id}`;
    await tx`update products set name = ${v.name}, slug = ${v.slug}, category_id = ${v.category}, short_description = ${v.short}, description = ${v.description}, base_price = ${v.price},
      price_confirmed = true, status = ${v.status}, is_available = ${on(f, "available")}, production_days_min = ${v.min}, production_days_max = ${v.max}, max_quantity = ${v.quantity}, sort_order = ${v.order}, images = ${tx.json(v.images as never)} where id = ${v.id}`;
    await audit("save_product", "products", v.id, { name: v.name, price: { from: before?.base_price, to: v.price }, status: { from: before?.status, to: v.status } });
    return "Product saved";
  });
}

export async function saveModel(_: FormState, f: FormData): Promise<FormState> {
  return admin(async (tx, _u, audit) => {
    const id = z.uuid().parse(str(f, "id"));
    await tx`update product_models set source_note = ${str(f, "note").slice(0, 500)}, print_verified = ${on(f, "verified")} where product_id = ${id}`;
    await audit("save_model", "product_models", id, { verified: on(f, "verified") });
    return "Model details saved";
  });
}

const centavos = z.number().int().min(0).max(10_000_000);
const optionConfig = {
  text: z.object({
    min: z.number().int().min(0).max(1), max: z.number().int().min(1, "Allow at least 1 character.").max(30, "30 characters is the most the printer can fit."), default: z.string().max(30), help: z.string().max(200).optional(), uppercase: z.boolean().optional(),
    charge: z.discriminatedUnion("mode", [
      z.object({ mode: z.literal("tiers"), tiers: z.array(z.object({ upTo: z.number().int().min(1).max(30), amount: centavos })).min(1).max(10) }),
      z.object({ mode: z.literal("perCharacter"), included: z.number().int().min(0).max(30), amount: centavos }),
    ]).optional(),
  }).refine((c) => c.max >= c.min, "The maximum can't be lower than the minimum."),
  font: z.object({ choices: z.array(z.enum(fontOptions.map((x) => x.key) as [string, ...string[]])).min(1, "Keep at least one font."), default: z.string() }).refine((c) => c.choices.includes(c.default), "The default font must be one of the choices."),
  color: z.object({ default: z.string().max(40), needsText: z.boolean().optional() }),
  accessory: z.object({ default: z.string(), choices: z.array(z.object({ key: z.string().regex(/^[a-z0-9-]{1,40}$/), label: z.string().min(1, "Name every choice.").max(60), amount: centavos, unavailable: z.boolean().optional() })).min(1, "Keep at least one choice.").max(12) })
    .refine((c) => c.choices.some((x) => x.key === c.default && !x.unavailable), "The default choice must be available."),
};

export async function saveOption(_: FormState, f: FormData): Promise<FormState> {
  return admin(async (tx, _u, audit) => {
    const id = z.uuid().parse(str(f, "id"));
    const label = z.string().min(1, "Give this option a label.").max(60).parse(str(f, "label"));
    const [o] = await tx`select kind, key, product_id from customization_options where id = ${id}`;
    if (!o) throw new HttpError(404, "That option doesn't exist.");
    const config = optionConfig[o.kind as keyof typeof optionConfig].parse(JSON.parse(str(f, "config") || "{}"));
    // the geometry needs its name and part colors; only accessories can be switched off
    const active = o.kind === "accessory" ? on(f, "active") : true;
    await tx`update customization_options set label = ${label}, config = ${tx.json(config as never)}, is_active = ${active} where id = ${id}`;
    await audit("save_option", "customization_options", id, { key: o.key, config });
    return `${label} saved`;
  });
}

export async function saveVariants(_: FormState, f: FormData): Promise<FormState> {
  return admin(async (tx, _u, audit) => {
    const id = z.uuid().parse(str(f, "id"));
    const list = z.array(z.object({ key: z.string().regex(/^[a-z0-9-]{1,40}$/, "Each size needs a name."), name: z.string().min(1, "Name every size.").max(60), priceDelta: z.number().int().min(-1_000_000).max(10_000_000), scale: z.number().min(1, "Scale goes from 1.0 to 2.5.").max(2.5, "Scale goes from 1.0 to 2.5.").nullable() })).min(1, "Keep at least one size.").max(8).parse(JSON.parse(str(f, "variants") || "[]"));
    if (new Set(list.map((v) => v.key)).size !== list.length) throw new HttpError(400, "Two sizes have the same name.");
    await tx`delete from product_variants where product_id = ${id}`;
    for (const [i, v] of list.entries()) await tx`insert into product_variants (product_id, key, name, price_delta, scale, sort_order) values (${id}, ${v.key}, ${v.name}, ${v.priceDelta}, ${v.scale}, ${i})`;
    await audit("save_variants", "products", id, { list });
    return "Sizes saved";
  });
}

export async function saveCategory(_: FormState, f: FormData): Promise<FormState> {
  return admin(async (tx, _u, audit) => {
    const v = z.object({ name: z.string().min(2, "Name the category.").max(80), description: z.string().max(300), order: whole("Position", 0, 999) }).parse({ name: str(f, "name"), description: str(f, "description"), order: str(f, "order") || "0" });
    const id = str(f, "id");
    if (id) await tx`update product_categories set name = ${v.name}, description = ${v.description}, sort_order = ${v.order}, is_active = ${on(f, "active")} where id = ${id}`;
    else await tx`insert into product_categories (slug, name, description, sort_order) values (${slugify(v.name)}, ${v.name}, ${v.description}, ${v.order})`;
    await audit("save_category", "product_categories", id || v.name, v);
    return id ? "Category saved" : "Category added";
  });
}

export async function deleteCategory(_: FormState, f: FormData): Promise<FormState> {
  return admin(async (tx, _u, audit) => {
    const id = z.uuid().parse(str(f, "id"));
    const [{ n }] = await tx`select count(*)::int as n from products where category_id = ${id}`;
    if (n) throw new HttpError(409, `${n} ${n === 1 ? "product uses" : "products use"} this category. Move them first.`);
    await tx`delete from product_categories where id = ${id}`;
    await audit("delete_category", "product_categories", id);
    return "Category deleted";
  });
}

export async function saveColor(_: FormState, f: FormData): Promise<FormState> {
  return admin(async (tx, _u, audit) => {
    const v = z.object({ name: z.string().min(2, "Name the color.").max(40), hex: z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Enter the color as a hex value, like #1489B8.") }).parse({ name: str(f, "name"), hex: str(f, "hex") });
    const id = str(f, "id");
    if (id) await tx`update filament_colors set name = ${v.name}, hex = ${v.hex.toUpperCase()}, is_available = ${on(f, "available")}, is_calibrated = ${on(f, "calibrated")} where id = ${id}`;
    else await tx`insert into filament_colors (slug, name, hex, sort_order) values (${slugify(v.name)}, ${v.name}, ${v.hex.toUpperCase()}, (select coalesce(max(sort_order), 0) + 1 from filament_colors))`;
    await audit("save_color", "filament_colors", id || v.name, { ...v, available: on(f, "available") });
    return id ? `${v.name} saved` : `${v.name} added`;
  });
}

/* ---------------------------------------------------------------- settings */

export async function savePaymentSettings(_: FormState, f: FormData): Promise<FormState> {
  return admin(async (tx, _u, audit) => {
    const v = z.object({ percent: z.coerce.number("Enter a percentage.").min(1, "The down payment must be at least 1%.").max(100, "The down payment can't be more than 100%."), minimum: pesos("Smallest online payment", 100), instructions: z.string().max(400) })
      .parse({ percent: str(f, "percent"), minimum: str(f, "minimum"), instructions: str(f, "instructions") });
    await tx`update payment_settings set deposit_percent = ${v.percent}, minimum_online_amount = ${v.minimum}, gcash_enabled = ${on(f, "gcash")}, maya_enabled = ${on(f, "maya")},
      allow_full_payment = ${on(f, "full")}, in_person_enabled = ${on(f, "inPerson")}, in_person_instructions = ${v.instructions}`;
    await audit("save_payment_settings", "payment_settings", "", v);
    return "Payment settings saved. Existing orders keep their terms.";
  });
}

export async function savePickup(_: FormState, f: FormData): Promise<FormState> {
  return admin(async (tx, _u, audit) => {
    const v = z.object({ name: z.string().max(120), address: z.string().max(300), instructions: z.string().max(500) }).parse({ name: str(f, "name"), address: str(f, "address"), instructions: str(f, "instructions") });
    // one line per entry: "Mon to Fri: 3 PM to 5 PM"
    const hours = str(f, "hours").split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 10).map((l) => { const i = l.indexOf(":"); if (i < 1) throw new HttpError(400, `Write hours as "Days: time". Check "${l}".`); return { days: l.slice(0, i).trim(), time: l.slice(i + 1).trim() }; });
    await tx`update pickup_settings set location_name = ${v.name}, address = ${v.address}, instructions = ${v.instructions}, hours = ${tx.json(hours)}`;
    await audit("save_pickup", "pickup_settings", "", { ...v, hours });
    return "Pickup details saved";
  });
}

export async function saveSite(_: FormState, f: FormData): Promise<FormState> {
  return admin(async (tx, _u, audit) => {
    const v = z.object({ announcement: z.string().max(160, "Keep the announcement under 160 characters."), email: z.union([z.literal(""), z.email("Enter a valid support email.")]), phone: z.string().max(40), facebook: url("Facebook"), instagram: url("Instagram"), tiktok: url("TikTok") })
      .parse({ announcement: str(f, "announcement"), email: str(f, "email"), phone: str(f, "phone"), facebook: str(f, "facebook"), instagram: str(f, "instagram"), tiktok: str(f, "tiktok") });
    await tx`update site_settings set announcement = ${v.announcement}, announcement_enabled = ${on(f, "enabled")}, support_email = ${v.email}, support_phone = ${v.phone}, facebook_url = ${v.facebook}, instagram_url = ${v.instagram}, tiktok_url = ${v.tiktok}`;
    await audit("save_site", "site_settings", "", v);
    return "Website settings saved";
  });
}
