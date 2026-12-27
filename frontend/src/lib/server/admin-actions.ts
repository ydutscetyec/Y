"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { peso } from "@/lib/money";
import { METHOD, NEXT, ORDER_STATUS, type OrderStatus } from "@/lib/status";
import { HttpError, requireAdmin, type SessionUser } from "./auth";
import type { FormState } from "@/lib/form-state";
import { forgetCatalog } from "./catalog";
import { asServer, type Tx } from "./db";
import { sendOrderUpdate, type OrderMail } from "./email";
import { env, ready } from "./env";
import { optionConfig, slugify } from "./products";
import { cleanReference, sameReference } from "./proofs";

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
const url = (label: string) => z.string().trim().max(300).refine((v) => !v || /^https:\/\/\S+$/.test(v), `${label}: start with https://`);

/* ---------------------------------------------------------------- orders */

/** Tells the administrator whether the customer heard about it, so they know when to message them instead. */
async function told(mail: OrderMail | null, done: FormState): Promise<FormState> {
  if (!done.message || !mail) return done;
  if (!ready.email) return { message: `${done.message}. They'll see it on the website. Email isn't connected yet.` };
  return { message: (await sendOrderUpdate(mail)) ? `${done.message}. Emailed ${mail.email}.` : `${done.message}. The email to ${mail.email} didn't go out, so message them yourself.` };
}

export async function setOrderStatus(_: FormState, f: FormData): Promise<FormState> {
  const id = str(f, "id"), to = str(f, "to") as OrderStatus, note = str(f, "note").slice(0, 300);
  let mail: OrderMail | null = null;
  const done = await admin(async (tx, _u, audit) => {
    const [o] = await tx`select id, user_id, order_number, status, balance, customer_email, customer_name from orders where id = ${id} for update`;
    if (!o) throw new HttpError(404, "That order doesn't exist.");
    if (to === "cancelled" && (await tx`select 1 from payments where order_id = ${id} and status = 'pending' and provider = 'manual'`).length) throw new HttpError(409, "A receipt is waiting on this order. Approve or reject it first, so no money is forgotten.");
    if (!NEXT[o.status as OrderStatus].includes(to)) throw new HttpError(409, `An order can't go from ${ORDER_STATUS[o.status as OrderStatus].label} to ${ORDER_STATUS[to]?.label ?? to}. Refresh the page.`);
    await tx`update orders set status = ${to} where id = ${id}`;
    const bring = to === "ready_for_pickup" && o.balance > 0 ? `Bring your order number and the remaining ${peso(o.balance)}.` : "";
    const title = `${o.order_number}: ${ORDER_STATUS[to].label}`, body = [note, bring].filter(Boolean).join(" ") || ORDER_STATUS[to].note;
    await tx`insert into notifications (user_id, order_id, title, body) values (${o.user_id}, ${id}, ${title}, ${body})`;
    await audit("order_status", "orders", id, { order: o.order_number, from: o.status, to, note });
    mail = { email: o.customer_email, name: o.customer_name, number: o.order_number, status: to, title, body, balance: o.balance };
    return `${o.order_number} is now ${ORDER_STATUS[to].label}`;
  }, note);
  return told(mail, done);
}

export async function recordPayment(_: FormState, f: FormData): Promise<FormState> {
  let mail: OrderMail | null = null;
  const done = await admin(async (tx, user, audit) => {
    const v = z.object({ id: z.uuid(), amount: pesos("Amount", 1), method: z.enum(["gcash", "maya", "cash"]), reference: z.string().max(80), seen: z.literal(true, "Confirm that you've received the money.") })
      .parse({ id: str(f, "id"), amount: str(f, "amount"), method: str(f, "method"), reference: str(f, "reference"), seen: on(f, "seen") });
    if (v.method !== "cash" && !v.reference) throw new HttpError(400, `Enter the ${METHOD[v.method]} reference number.`);
    const [o] = await tx`select id, user_id, order_number, status, balance, amount_paid, deposit_due, total, customer_email, customer_name from orders where id = ${v.id} for update`;
    if (!o) throw new HttpError(404, "That order doesn't exist.");
    if (["cancelled", "completed"].includes(o.status)) throw new HttpError(409, "This order is closed.");
    if (v.amount > o.balance) throw new HttpError(409, `Only ${peso(o.balance)} is still owed.`);
    if ((await tx`select 1 from payments where order_id = ${o.id} and status = 'pending' and provider = 'manual'`).length) throw new HttpError(409, "A receipt is waiting on this order. Approve or reject it first, so the payment isn't counted twice.");
    const kind = o.amount_paid >= o.deposit_due ? "balance" : v.amount >= o.total ? "full" : "deposit";
    const [p] = await tx`insert into payments (order_id, kind, method, provider, amount, status, reference, recorded_by, paid_at)
      values (${o.id}, ${kind}, ${v.method}, 'manual', ${v.amount}, 'paid', ${v.reference}, ${user.id}, now()) returning id`;
    const left = o.balance - v.amount, title = `Payment received for ${o.order_number}`, body = `${peso(v.amount)} received. ${left > 0 ? `${peso(left)} left to pay.` : "Your order is fully paid."}`;
    await tx`insert into notifications (user_id, order_id, title, body) values (${o.user_id}, ${o.id}, ${title}, ${body})`;
    await audit("record_payment", "payments", p.id, { order: o.order_number, amount: v.amount, method: v.method, reference: v.reference });
    const [now] = await tx`select status from orders where id = ${o.id}`; // a down payment moves the order on by itself
    mail = { email: o.customer_email, name: o.customer_name, number: o.order_number, status: now.status, title, body, balance: left };
    return `${peso(v.amount)} recorded`;
  }, "Payment recorded by an administrator");
  return told(mail, done);
}

/**
 * The only way a receipt becomes money. The administrator has looked in the wallet app; the
 * picture alone proves nothing, because screenshots are easy to edit.
 */
export async function reviewProof(_: FormState, f: FormData): Promise<FormState> {
  let mail: OrderMail | null = null;
  const id = str(f, "id"), approve = str(f, "decision") === "approve";
  const done = await admin(async (tx, user, audit) => {
    if (!z.uuid().safeParse(id).success) throw new HttpError(404, "That receipt doesn't exist.");
    const [found] = await tx`select order_id from payments where id = ${id}`;
    if (!found) throw new HttpError(404, "That receipt doesn't exist.");
    // the order first, then the payment: the same order as every other payment, so nothing can deadlock
    const [o] = await tx`select id, user_id, order_number, status, balance, amount_paid, deposit_due, total, customer_email, customer_name from orders where id = ${found.order_id} for update`;
    const [p] = await tx`select * from payments where id = ${id} for update`;
    if (p.provider !== "manual" || p.status !== "pending") throw new HttpError(409, "Someone already checked this receipt. Refresh the page.");
    const mailFor = (title: string, body: string, status: OrderStatus, balance: number): OrderMail => ({ email: o.customer_email, name: o.customer_name, number: o.order_number, status, title, body, balance });

    if (!approve) {
      const reason = str(f, "reason").slice(0, 300);
      if (reason.length < 3) throw new HttpError(400, "Tell the customer why, so they know what to do next.");
      await tx`update payments set status = 'failed', failure_reason = ${reason}, recorded_by = ${user.id} where id = ${id}`;
      const title = `Payment not confirmed for ${o.order_number}`, body = `${reason}${/[.!?]$/.test(reason) ? "" : "."} Open your order to send a new receipt.`;
      await tx`insert into notifications (user_id, order_id, title, body) values (${o.user_id}, ${o.id}, ${title}, ${body})`;
      await audit("reject_proof", "payments", id, { order: o.order_number, claimed: p.amount, method: p.method, reference: p.reference, reason });
      mail = mailFor(title, body, o.status, o.balance);
      return `Receipt for ${o.order_number} rejected`;
    }

    const v = z.object({ amount: pesos("Amount received", 1), reference: z.string().transform(cleanReference).pipe(z.string().min(4, "Enter the reference number.").max(80)), seen: z.literal(true, `Confirm that you've seen this money in your ${METHOD[p.method]} account.`) })
      .parse({ amount: str(f, "amount"), reference: str(f, "reference"), seen: on(f, "seen") });
    if (["cancelled", "completed"].includes(o.status)) throw new HttpError(409, "This order is closed.");
    if (v.amount > o.balance) throw new HttpError(409, `Only ${peso(o.balance)} is still owed. Record what the order needs, and return the rest yourself.`);
    const twin = await sameReference(p.method, v.reference, id);
    if (twin) throw new HttpError(409, `This reference number was already used for ${twin.order_number}.`);
    const kind = o.amount_paid >= o.deposit_due ? "balance" : v.amount >= o.total ? "full" : "deposit";
    await tx`update payments set status = 'paid', paid_at = now(), amount = ${v.amount}, kind = ${kind}, reference = ${v.reference}, recorded_by = ${user.id} where id = ${id}`;
    const left = o.balance - v.amount, short = o.deposit_due - o.amount_paid - v.amount;
    const title = `Payment received for ${o.order_number}`, body = `${peso(v.amount)} received. ${left <= 0 ? "Your order is fully paid." : short > 0 ? `${peso(short)} is still missing from the down payment.` : `${peso(left)} left to pay.`}`;
    await tx`insert into notifications (user_id, order_id, title, body) values (${o.user_id}, ${o.id}, ${title}, ${body})`;
    await audit("approve_proof", "payments", id, { order: o.order_number, claimed: p.amount, received: v.amount, method: p.method, reference: v.reference });
    const [now] = await tx`select status from orders where id = ${o.id}`; // a down payment moves the order on by itself
    mail = mailFor(title, body, now.status, left);
    return `${peso(v.amount)} approved for ${o.order_number}`;
  }, approve ? "Receipt checked by an administrator" : "");
  return told(mail, done);
}

/** Where customers send the money. Leaving a number empty stops offering that wallet this way. */
export async function saveWallets(_: FormState, f: FormData): Promise<FormState> {
  return admin(async (tx, _u, audit) => {
    if (!(await tx`select to_regclass('public.payment_wallets') as t`)[0].t) throw new HttpError(409, "The database needs one more step first: run 0009_payment_proofs.sql in the Supabase SQL Editor.");
    const saved: Record<string, string> = {};
    for (const m of ["gcash", "maya"] as const) {
      const number = str(f, `${m}-number`).replace(/[\s-]/g, "").replace(/^\+?63(?=9)/, "0"), name = str(f, `${m}-name`).slice(0, 120), qr = str(f, `${m}-qr`).slice(0, 500);
      if (number && !/^09\d{9}$/.test(number)) throw new HttpError(400, `${METHOD[m]} number: use a mobile number, like 0917 123 4567.`);
      if (number && name.length < 2) throw new HttpError(400, `Enter the name on your ${METHOD[m]} account. Customers check it before they send.`);
      if (qr && !qr.startsWith("https://") && !(env.supabaseUrl && qr.startsWith(`${env.supabaseUrl}/storage/`))) throw new HttpError(400, `Upload the ${METHOD[m]} QR code again.`);
      await tx`insert into payment_wallets (method, account_name, account_number, qr_url, updated_at) values (${m}, ${name}, ${number}, ${qr}, now())
        on conflict (method) do update set account_name = excluded.account_name, account_number = excluded.account_number, qr_url = excluded.qr_url, updated_at = now()`;
      saved[m] = number ? `${name}, ${number}` : "not used";
    }
    await audit("save_wallets", "payment_wallets", "", saved);
    return "Saved. Customers see these details when they pay.";
  });
}

/** For prices that were right all along: says so without opening every product. */
export async function confirmPrices(_: FormState): Promise<FormState> {
  return admin(async (tx, _u, audit) => {
    const rows = await tx`update products set price_confirmed = true where status = 'active' and not price_confirmed returning name, base_price`;
    await audit("confirm_prices", "products", "", { products: rows.map((r) => ({ name: r.name, price: r.base_price })) });
    return rows.length ? `${rows.length} ${rows.length === 1 ? "price" : "prices"} confirmed` : "Every price was confirmed already";
  });
}

/** Bookkeeping only: the money itself is returned by hand, or from the PayMongo dashboard. */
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

export async function saveModel(_: FormState, f: FormData): Promise<FormState> {
  return admin(async (tx, _u, audit) => {
    const id = z.uuid().parse(str(f, "id"));
    await tx`update product_models set source_note = ${str(f, "note").slice(0, 500)}, print_verified = ${on(f, "verified")} where product_id = ${id}`;
    await audit("save_model", "product_models", id, { verified: on(f, "verified") });
    return "Model details saved";
  });
}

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
    const v = z.object({ percent: z.coerce.number("Enter a percentage.").min(1, "The down payment must be at least 1%.").max(100, "The down payment can't be more than 100%."), minimum: pesos("Smallest payment", 100), instructions: z.string().max(400) })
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
