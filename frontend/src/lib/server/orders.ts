import "server-only";
import { z } from "zod";
import { checkDesign, choiceOptions, partLabel, accessoryOption, variantOf } from "@/lib/catalog/design";
import { photoFor } from "@/lib/catalog/photos";
import { depositFor, priceOf, type PriceLine } from "@/lib/catalog/pricing";
import type { Catalog } from "@/lib/catalog/types";
import type { DesignConfig } from "@/lib/geometry/types";
import { peso } from "@/lib/money";
import { ORDER_STATUS } from "@/lib/status";
import { HttpError, type SessionUser } from "./auth";
import { getCatalog } from "./catalog";
import { asServer, sql, type Tx } from "./db";
import { sendLater, sendOrderUpdate, type OrderMail } from "./email";
import { ready } from "./env";
import { wayOf, type Way } from "./ways";
import { createSession, expireSession, retrieveSession, type OnlineMethod, type PaidPayment } from "./paymongo";

export const designSchema = z.object({
  generator: z.enum(["name-keychain", "clicker", "name-clicker", "roll-on-holder", "preset"]),
  text: z.string().max(60),
  font: z.string().max(40),
  colors: z.record(z.string().max(40), z.string().max(40)),
  accessory: z.string().max(40),
  choices: z.record(z.string().max(40), z.string().max(40)).optional(),
});
export const lineSchema = z.object({
  productSlug: z.string().max(80),
  variantKey: z.string().max(40).nullish(),
  design: designSchema,
  quantity: z.number().int().min(1).max(500),
});
// anything else in the request, a price for instance, is dropped here
export const checkoutSchema = z.object({
  checkoutKey: z.uuid(),
  items: z.array(lineSchema).min(1, "Your cart is empty.").max(40, "Split this into two orders: 40 designs is the limit."),
  name: z.string().trim().min(2, "Enter your full name.").max(120),
  email: z.email("Enter a valid email address.").max(200),
  phone: z.string().trim().regex(/^(\+?63|0)9\d{2}[\s-]?\d{3}[\s-]?\d{4}$/, "Enter a Philippine mobile number, like 0917 123 4567."),
  notes: z.string().trim().max(1000).default(""),
  method: z.enum(["gcash", "maya", "in-person"]),
  payInFull: z.boolean().default(false),
});

export interface OrderSnapshot {
  productSlug: string; name: string; generator: DesignConfig["generator"]; variant: string | null; scale: number | null;
  design: DesignConfig;
  colors: { role: string; label: string; slug: string; name: string; hex: string }[];
  accessory: string | null;
  choices?: { label: string; name: string }[];
  /** measured from the generated shape; a product sold from photos has none */
  sizeMm: [number, number, number] | null;
  /** the photo the customer saw, for products we don't draw */
  photo?: string | null;
  priceLines: PriceLine[];
}

/** Prices and validates cart lines against the catalogue. The browser's numbers are never read. */
export function quote(lines: z.infer<typeof lineSchema>[], catalog: Catalog) {
  const items = lines.map((line) => {
    const product = catalog.products.find((p) => p.slug === line.productSlug);
    if (!product) throw new HttpError(409, "Something in your cart is no longer sold. Remove it to continue.");
    if (line.quantity > product.maxQuantity) throw new HttpError(409, `You can order up to ${product.maxQuantity} of one ${product.name} design.`);
    const { design, built, issues } = checkDesign(product, line.design as DesignConfig, catalog.colors, line.variantKey);
    if (issues.length || (!built && product.generator !== "preset")) throw new HttpError(409, `${product.name}: ${issues[0]?.message ?? "this design can't be printed."}`);
    const { unit, lines: priceLines } = priceOf(product, design, line.variantKey);
    const variant = variantOf(product, line.variantKey);
    const snapshot: OrderSnapshot = {
      productSlug: product.slug, name: product.name, generator: product.generator,
      variant: product.variants.length > 1 ? (variant?.name ?? null) : null, scale: variant?.scale ?? null, design,
      colors: Object.entries(design.colors).map(([role, slug]) => {
        const c = catalog.colors.find((x) => x.slug === slug)!;
        return { role, label: partLabel(product, role), slug: c.slug, name: c.name, hex: c.hex };
      }),
      accessory: accessoryOption(product)?.config.choices.find((c) => c.key === design.accessory)?.label ?? null,
      choices: choiceOptions(product).map((o) => ({ label: o.label, name: o.config.choices.find((c) => c.key === design.choices?.[o.key])!.label })),
      sizeMm: built ? (built.size.map((n) => Math.round(n * 10) / 10) as [number, number, number]) : null,
      photo: built ? null : (photoFor(product, line.variantKey)?.url ?? null),
      priceLines,
    };
    return { product, snapshot, unit, quantity: line.quantity, total: unit * line.quantity };
  });
  return { items, total: items.reduce((s, i) => s + i.total, 0) };
}

async function notify(tx: Tx, userId: string, orderId: string, title: string, body: string) {
  await tx`insert into notifications (user_id, order_id, title, body) values (${userId}, ${orderId}, ${title}, ${body})`;
}

export async function placeOrder(user: SessionUser, input: z.infer<typeof checkoutSchema>): Promise<{ orderNumber: string; redirectUrl: string }> {
  const catalog = await getCatalog({ fresh: true });
  const { payment } = catalog;
  const inPerson = input.method === "in-person";
  if (inPerson && !payment.inPersonEnabled) throw new HttpError(400, "Paying in person isn't available. Choose GCash or Maya.");
  const way: Way | "in-person" = inPerson ? "in-person" : wayOf(input.method as OnlineMethod, catalog);
  if (!way || way === "online") assertOnline(input.method as OnlineMethod, catalog);

  // pressing "Place order" twice must not create two orders
  const [existing] = await sql()`select order_number from orders where user_id = ${user.id} and checkout_key = ${input.checkoutKey}`;
  let orderNumber: string = existing?.order_number;
  if (!orderNumber) {
    const { items, total } = quote(input.items, catalog);
    if (total <= 0) throw new HttpError(409, "This order has no price yet. Contact us before ordering.");
    if ((way === "proof" || (way === "online" && ready.livePayments)) && items.some((i) => !i.product.priceConfirmed))
      throw new HttpError(409, "We're still confirming the price of an item in your cart. Contact us before paying.");
    const { due } = depositFor(total, payment);
    let fresh = false;
    orderNumber = await asServer(user.id, async (tx) => {
      const [o] = await tx`
        insert into orders (user_id, customer_name, customer_email, customer_phone, notes, total, deposit_percent, deposit_due, checkout_key)
        values (${user.id}, ${input.name}, ${input.email}, ${input.phone}, ${input.notes}, ${total}, ${payment.depositPercent}, ${due}, ${input.checkoutKey})
        on conflict (user_id, checkout_key) do nothing returning id, order_number`;
      if (!o) {
        // the same button press arrived twice at once; the other request made the order
        const [twin] = await tx`select order_number from orders where user_id = ${user.id} and checkout_key = ${input.checkoutKey}`;
        return twin.order_number as string;
      }
      for (const [position, i] of items.entries())
        await tx`insert into order_items (order_id, product_id, snapshot, unit_price, quantity, line_total, position)
          values (${o.id}, ${i.product.id}, ${tx.json(i.snapshot as never)}, ${i.unit}, ${i.quantity}, ${i.total}, ${position})`;
      await tx`delete from cart_items where cart_id in (select id from carts where user_id = ${user.id})`;
      await notify(tx, user.id, o.id, `Order ${o.order_number} placed`, `Pay the ${peso(due)} down payment to start production.`);
      fresh = true;
      return o.order_number as string;
    });
    if (fresh) sendLater(sendOrderUpdate({
      email: input.email, name: input.name, number: orderNumber, status: "pending_payment", title: `Order ${orderNumber} placed`, balance: total,
      body: `Thanks for your order. Pay the ${peso(due)} down payment to start production.${inPerson && payment.inPersonInstructions ? ` ${payment.inPersonInstructions}` : ""}${way === "proof" ? " Open your order to see where to send it, then upload your receipt there." : ""}`,
    }));
  }
  if (inPerson) return { orderNumber, redirectUrl: `/account/orders/${orderNumber}?placed=1` };
  if (way === "proof") return { orderNumber, redirectUrl: `/account/orders/${orderNumber}?placed=1&method=${input.method}${input.payInFull ? "&pay=full" : ""}#pay` };
  return { orderNumber, redirectUrl: await startPayment(user, orderNumber, input.method as OnlineMethod, input.payInFull ? "full" : "deposit") };
}

function assertOnline(method: OnlineMethod, catalog: Catalog) {
  if (!ready.payments) throw new HttpError(503, "Online payment isn't connected yet. Contact us to arrange your order.");
  const on = method === "gcash" ? catalog.payment.gcashEnabled : catalog.payment.mayaEnabled;
  if (!on) throw new HttpError(400, `${method === "gcash" ? "GCash" : "Maya"} isn't available right now. Choose another method.`);
}

/**
 * Closes every PayMongo page still open for an order, or records its payment if it was paid.
 * Afterwards nobody can pay through an old link. Returns how many there were.
 */
async function settleCheckouts(orderId: string): Promise<number> {
  // a checkout that never got its link (server restarted mid-request)
  await sql()`update payments set status = 'failed', failure_reason = 'Checkout never opened' where order_id = ${orderId}
    and provider = 'paymongo' and status = 'pending' and checkout_session_id is null and created_at < now() - interval '2 minutes'`;
  const open = await sql()`select * from payments where order_id = ${orderId} and provider = 'paymongo' and status = 'pending' and checkout_session_id is not null`;
  for (const p of open) {
    if (await expireSession(p.checkout_session_id)) {
      await sql()`update payments set status = 'expired' where id = ${p.id} and status = 'pending'`;
      continue;
    }
    const s = await retrieveSession(p.checkout_session_id);
    if (s.paid) await applyPaidSession(s.id, s.paid);
    else throw new HttpError(409, "A payment for this order is still being processed. Give it a few minutes, then refresh.");
  }
  return open.length;
}

/** Opens a hosted checkout for what is owed. One payable link per order at a time. */
export async function startPayment(user: SessionUser, orderNumber: string, method: OnlineMethod, want: "deposit" | "full" | "balance"): Promise<string> {
  const catalog = await getCatalog();
  assertOnline(method, catalog);
  if (want === "full" && !catalog.payment.allowFullPayment) want = "deposit";
  const find = () => sql()`select * from orders where order_number = ${orderNumber} and user_id = ${user.id}`.then((r) => r[0]);
  let order = await find();
  if (!order) throw new HttpError(404, "We couldn't find that order.");

  // PayMongo: never open a second session until the first is confirmed closed
  if (await settleCheckouts(order.id)) order = await find();
  if (["cancelled", "completed"].includes(order.status)) throw new HttpError(409, `This order is ${order.status}.`);
  if (order.balance <= 0) throw new HttpError(409, "This order is already fully paid.");

  const depositPaid = order.amount_paid >= order.deposit_due;
  const kind = depositPaid ? "balance" : want === "deposit" ? "deposit" : "full";
  const amount = kind === "deposit" ? order.deposit_due - order.amount_paid : order.balance;
  const [row] = await asServer(user.id, async (tx) => {
    // under the order's lock: the customer may be cancelling it in another tab
    const [now] = await tx`select status from orders where id = ${order.id} for update`;
    if (["cancelled", "completed"].includes(now.status)) throw new HttpError(409, `This order is ${now.status}.`);
    return tx`insert into payments (order_id, kind, method, provider, amount) values (${order.id}, ${kind}, ${method}, 'paymongo', ${amount})
      on conflict (order_id) where status = 'pending' and provider = 'paymongo' do nothing returning id`;
  });
  if (!row) throw new HttpError(409, "A payment page for this order is already opening. Give it a moment, then refresh.");
  const label = { deposit: "Down payment", balance: "Remaining balance", full: "Full payment" }[kind];
  try {
    const session = await createSession({
      amount, method, orderNumber, paymentId: row.id, orderId: order.id, description: `${label}, order ${orderNumber}`,
      customer: { name: order.customer_name, email: order.customer_email, phone: order.customer_phone },
    });
    await sql()`update payments set checkout_session_id = ${session.id}, checkout_url = ${session.checkoutUrl} where id = ${row.id}`;
    return session.checkoutUrl;
  } catch (e) {
    console.error("PayMongo session failed", e);
    await sql()`update payments set status = 'failed', failure_reason = 'Could not open checkout' where id = ${row.id}`;
    throw new HttpError(502, `Your order ${orderNumber} is saved, but the payment page didn't open. Try paying again from My orders.`);
  }
}

export type PaymentOutcome = "applied" | "duplicate" | "unknown_session" | "amount_mismatch";

/**
 * The only place an online payment becomes "paid". Callers must already hold proof from
 * PayMongo: a verified webhook, or a server-to-server lookup with the secret key.
 */
export async function applyPaidSession(sessionId: string, paid: PaidPayment): Promise<PaymentOutcome> {
  let mail: OrderMail | null = null;
  const outcome = await asServer(null, async (tx): Promise<PaymentOutcome> => {
    const [p] = await tx`select * from payments where checkout_session_id = ${sessionId} for update`;
    if (!p) return "unknown_session";
    if (p.status === "paid" || p.status === "refunded") return "duplicate";
    if (paid.amount !== p.amount || paid.currency !== "PHP") {
      await tx`insert into admin_audit_logs (action, entity, entity_id, detail) values ('payment_amount_mismatch', 'payments', ${p.id}, ${tx.json({ expected: p.amount, got: paid.amount, currency: paid.currency })})`;
      return "amount_mismatch";
    }
    await tx`update payments set status = 'paid', paid_at = now(), provider_payment_id = ${paid.id}, reference = ${paid.id} where id = ${p.id}`;
    const [o] = await tx`select id, user_id, order_number, balance, status, customer_email, customer_name from orders where id = ${p.order_id}`;
    const title = `Payment received for ${o.order_number}`, body = o.balance > 0 ? `${peso(p.amount)} received. ${peso(o.balance)} is due at pickup.` : `${peso(p.amount)} received. Your order is fully paid.`;
    await notify(tx, o.user_id, o.id, title, body);
    mail = { email: o.customer_email, name: o.customer_name, number: o.order_number, status: o.status, title, body, balance: o.balance };
    if (o.status === "cancelled")
      await tx`insert into admin_audit_logs (action, entity, entity_id, detail) values ('payment_after_cancellation', 'orders', ${o.id}, ${tx.json({ amount: p.amount })})`;
    return "applied";
  }, "Payment confirmed by PayMongo");
  if (outcome === "applied" && mail) sendLater(sendOrderUpdate(mail));
  return outcome;
}

/** Used on the return page: asks PayMongo directly instead of trusting that the browser came back. */
export async function reconcileOrder(orderId: string): Promise<void> {
  if (!ready.payments) return;
  const open = await sql()`select checkout_session_id from payments where order_id = ${orderId} and status = 'pending' and checkout_session_id is not null`;
  for (const { checkout_session_id: id } of open) {
    const s = await retrieveSession(id).catch(() => null);
    if (s?.paid) await applyPaidSession(id, s.paid);
  }
}

/** The customer calls off their own order. Possible until money has arrived or a receipt is waiting to be checked. */
export async function cancelOrder(user: SessionUser, orderNumber: string): Promise<void> {
  const [found] = await sql()`select id, status from orders where order_number = ${orderNumber} and user_id = ${user.id}`;
  if (!found) throw new HttpError(404, "We couldn't find that order.");
  if (found.status === "pending_payment" && ready.payments) await settleCheckouts(found.id);

  let mail: OrderMail | null = null;
  await asServer(user.id, async (tx) => {
    // locked, so a payment or a receipt sent at this very moment is either seen here or refused there
    const [o] = await tx`select id, user_id, order_number, status, amount_paid, balance, customer_email, customer_name from orders where id = ${found.id} for update`;
    if (o.status === "cancelled") return; // the button was pressed twice
    if (o.status !== "pending_payment" || o.amount_paid > 0) throw new HttpError(409, "We've already received a payment for this order, so it can't be cancelled here. Contact us and we'll help.");
    const [waiting] = await tx`select provider from payments where order_id = ${o.id} and status = 'pending' limit 1`;
    if (waiting) throw new HttpError(409, waiting.provider === "manual" ? "We're checking a payment for this order, so it can't be cancelled now. Contact us if you need to stop it." : "A payment for this order is still being processed. Give it a few minutes, then refresh.");
    await tx`update orders set status = 'cancelled' where id = ${o.id}`;
    const title = `${o.order_number}: ${ORDER_STATUS.cancelled.label}`, body = "You cancelled this order. There's nothing to pay.";
    // already read: they did it themselves a moment ago
    await tx`insert into notifications (user_id, order_id, title, body, read_at) values (${o.user_id}, ${o.id}, ${title}, ${body}, now())`;
    mail = { email: o.customer_email, name: o.customer_name, number: o.order_number, status: "cancelled", title, body, balance: o.balance };
  }, "Cancelled by the customer");
  if (mail) sendLater(sendOrderUpdate(mail));
}
