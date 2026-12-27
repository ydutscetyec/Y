import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { peso } from "@/lib/money";
import { METHOD } from "@/lib/status";
import { supabaseService } from "@/lib/supabase/server";
import { HttpError, type SessionUser } from "./auth";
import { getCatalog } from "./catalog";
import { asServer, sql } from "./db";
import { send, sendLater } from "./email";
import { env, ready } from "./env";
import { sniffImage } from "./image";
import { wayOf } from "./ways";

/* Receipts for GCash and Maya transfers. A proof is only a claim until an administrator approves it. */
const bucket = () => supabaseService().storage.from("payment-proofs");
/** "9021 884 312 456" and "9021884312456" are the same transfer. */
export const cleanReference = (v: string) => v.replace(/[\s-]/g, "").toUpperCase();
export const proofSchema = z.object({
  method: z.enum(["gcash", "maya"]),
  amount: z.enum(["deposit", "full", "balance"]),
  reference: z.string().max(60).transform(cleanReference).pipe(z.string().regex(/^[A-Z0-9]{6,30}$/, "Enter the reference number from your receipt. It has only numbers and letters.")),
});

/** Another transfer that already used this reference number, unless it was turned down. */
export async function sameReference(method: string, reference: string, except: string | null = null) {
  const [p] = await sql()`select o.order_number, o.id as order_id from payments p join orders o on o.id = p.order_id
    where p.method = ${method} and upper(regexp_replace(p.reference, '[\\s-]', '', 'g')) = ${reference} and p.status in ('pending', 'paid', 'refunded') and p.id is distinct from ${except} limit 1`;
  return p as { order_number: string; order_id: string } | undefined;
}

export async function submitProof(user: SessionUser, orderNumber: string, input: z.infer<typeof proofSchema>, file: File) {
  const catalog = await getCatalog();
  if (wayOf(input.method, catalog) !== "proof") throw new HttpError(409, `${METHOD[input.method]} isn't available right now. Refresh the page to see how to pay.`);
  if (file.size > 5 * 1024 * 1024) throw new HttpError(413, "The picture can be up to 5 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer()), kind = sniffImage(bytes);
  if (!kind || kind[0] === "avif") throw new HttpError(415, "Upload a screenshot or photo of the receipt (JPG, PNG or WebP).");

  const check = (o: Record<string, any> | undefined) => {
    if (!o) throw new HttpError(404, "We couldn't find that order.");
    if (["cancelled", "completed"].includes(o.status)) throw new HttpError(409, `This order is ${o.status}.`);
    if (o.balance <= 0) throw new HttpError(409, "This order is already fully paid.");
    if (o.waiting) throw new HttpError(409, "We're already checking a payment for this order. We'll tell you as soon as it's confirmed.");
    return o;
  };
  const read = `id, user_id, status, balance, total, amount_paid, deposit_due, exists (select 1 from payments p where p.order_id = orders.id and p.status = 'pending' and p.provider = 'manual') as waiting`;
  const order = check((await sql()`select ${sql().unsafe(read)} from orders where order_number = ${orderNumber} and user_id = ${user.id}`)[0]);
  if (await sameReference(input.method, input.reference)) throw new HttpError(409, "That reference number was already used for another payment. Check the number on your receipt.");

  const path = `${order.id}/${randomUUID()}.${kind[0]}`;
  const { error } = await bucket().upload(path, bytes, { contentType: kind[1] });
  if (error) {
    console.error("[proof] upload failed", error);
    throw new HttpError(502, "The picture didn't upload. Try again in a moment.");
  }
  let amount = 0;
  try {
    await asServer(user.id, async (tx) => {
      // read again under a lock: another tab may have paid in the meantime
      const o = check((await tx`select ${tx.unsafe(read)} from orders where id = ${order.id} for update`)[0]);
      const paidDown = o.amount_paid >= o.deposit_due, whole = input.amount === "full" && catalog.payment.allowFullPayment;
      const what = paidDown ? "balance" : whole ? "full" : "deposit";
      amount = what === "deposit" ? o.deposit_due - o.amount_paid : o.balance;
      await tx`insert into payments (order_id, kind, method, provider, amount, reference, proof_path) values (${o.id}, ${what}, ${input.method}, 'manual', ${amount}, ${input.reference}, ${path})`;
    });
  } catch (e) {
    await bucket().remove([path]).catch(() => null); // don't keep a receipt nobody can find
    if ((e as { code?: string }).code === "23505") throw new HttpError(409, "We're already checking a payment for this order.");
    throw e;
  }
  if (ready.email) sendLater(tellTheShop(orderNumber, order.id, amount, input.method, input.reference));
}

/** Someone has to look at every receipt, so the people who can are told. */
async function tellTheShop(number: string, id: string, amount: number, method: string, reference: string) {
  const admins = await sql()`select email, full_name from profiles where role = 'admin' limit 10`;
  const sent = await Promise.all(admins.map((a) => send({
    to: a.email, name: a.full_name, subject: `Payment to check: ${number}, ${peso(amount)}`, heading: "A payment is waiting for you",
    lines: [`A customer says they sent ${peso(amount)} by ${METHOD[method]}. Look for it in your ${METHOD[method]} app before you approve it.`],
    facts: [["Order", number], ["Amount", peso(amount)], ["Reference", reference]], button: { label: "Check the payment", url: `${env.siteUrl}/admin/orders/${id}` },
  })));
  return sent.some(Boolean);
}

/** The picture itself, for its customer and for administrators only. */
export async function readProof(user: SessionUser, paymentId: string): Promise<Blob> {
  const [p] = await sql()`select p.proof_path, o.user_id from payments p join orders o on o.id = p.order_id where p.id = ${paymentId}`;
  if (!p?.proof_path || (p.user_id !== user.id && !user.isAdmin)) throw new HttpError(404, "We couldn't find that receipt.");
  const { data, error } = await bucket().download(p.proof_path);
  if (error || !data) throw new HttpError(502, "The receipt couldn't be opened. Try again.");
  return data;
}
