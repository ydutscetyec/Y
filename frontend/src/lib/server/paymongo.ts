import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "./env";

/** PayMongo hosted checkout (Checkout Sessions v2). Docs: docs.paymongo.com/docs/payment-channels-hosted-checkout */
export type OnlineMethod = "gcash" | "maya";
const METHOD_IDS: Record<OnlineMethod, string> = { gcash: "gcash", maya: "paymaya" };

export class PayMongoError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export interface PaidPayment { id: string; amount: number; currency: string; source: string }
export interface Session { id: string; status: string; checkoutUrl: string; livemode: boolean; paid: PaidPayment | null; inFlight: boolean }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

async function call(method: "GET" | "POST", path: string, body?: Json): Promise<Json> {
  const res = await fetch(`${env.paymongoBase}${path}`, {
    method,
    headers: {
      Authorization: `Basic ${Buffer.from(`${env.paymongoSecret}:`).toString("base64")}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new PayMongoError(res.status, json?.errors?.[0]?.detail ?? `PayMongo answered ${res.status}`);
  return json;
}

/** Reads a session whether it came from the API or from inside a webhook. */
export function parseSession(data: Json): Session {
  const a = data?.attributes ?? {};
  const payments: Json[] = Array.isArray(a.payments) ? a.payments : [];
  const paid = payments.find((p) => (p.attributes ?? p).status === "paid");
  const pa = paid ? (paid.attributes ?? paid) : null;
  return {
    id: String(data?.id ?? ""),
    status: String(a.status ?? ""),
    checkoutUrl: String(a.checkout_url ?? ""),
    livemode: a.livemode === true,
    paid: pa ? { id: String(paid.id), amount: Number(pa.amount), currency: String(pa.currency ?? "PHP"), source: String(pa.source?.type ?? "") } : null,
    inFlight: payments.some((p) => ["pending", "processing"].includes((p.attributes ?? p).status)),
  };
}

export async function createSession(input: {
  amount: number; method: OnlineMethod; orderNumber: string; description: string; paymentId: string; orderId: string;
  customer: { name: string; email: string; phone: string };
}): Promise<Session> {
  const back = `${env.siteUrl}/checkout/return?order=${encodeURIComponent(input.orderNumber)}`;
  const json = await call("POST", "/checkout_sessions", {
    data: {
      attributes: {
        line_items: [{ name: input.description, amount: input.amount, currency: "PHP", quantity: 1 }],
        payment_method_types: [METHOD_IDS[input.method]],
        billing: input.customer,
        description: input.description,
        reference_number: input.orderNumber,
        success_url: back,
        cancel_url: `${env.siteUrl}/account/orders/${encodeURIComponent(input.orderNumber)}?payment=cancelled`,
        send_email_receipt: false,
        metadata: { order_id: input.orderId, payment_id: input.paymentId },
      },
    },
  });
  const s = parseSession(json.data);
  if (!s.id || !/^https?:\/\//.test(s.checkoutUrl)) throw new PayMongoError(502, "PayMongo did not return a checkout link");
  return s;
}

export const retrieveSession = async (id: string) => parseSession((await call("GET", `/checkout_sessions/${encodeURIComponent(id)}`)).data);

/** true once the old link can no longer be paid. A 400 means it was paid, is being paid, or had already expired. */
export async function expireSession(id: string): Promise<boolean> {
  try {
    await call("POST", `/checkout_sessions/${encodeURIComponent(id)}/expire`);
    return true;
  } catch (e) {
    if (e instanceof PayMongoError && e.status === 400) return (await retrieveSession(id)).status === "expired";
    throw e;
  }
}

/**
 * Paymongo-Signature: t=<timestamp>,te=<test signature>,li=<live signature>
 * Signature = HMAC-SHA256(webhook secret, `${t}.${raw body}`), hex.
 * Replays are handled by payment_events' primary key rather than by the timestamp, so a
 * delivery PayMongo retries hours later still counts.
 */
export function verifySignature(rawBody: string, header: string | null, secret: string, live: boolean): boolean {
  if (!header || !secret) return false;
  const parts = Object.fromEntries(header.split(",").map((p) => { const i = p.indexOf("="); return [p.slice(0, i).trim(), p.slice(i + 1).trim()]; }));
  const given = Buffer.from(parts[live ? "li" : "te"] ?? "", "hex");
  if (!parts.t || given.length !== 32) return false;
  return timingSafeEqual(createHmac("sha256", secret).update(`${parts.t}.${rawBody}`).digest(), given);
}

export interface PayMongoEvent { type: string; livemode: boolean; resource: Json }

/** v2 sends {event_type, data: {type, livemode, data}}; v1 sends {data: {attributes: {type, livemode, data}}}. */
export function parseEvent(json: Json): PayMongoEvent {
  const d = json?.data ?? {};
  const e = d.attributes?.type ? d.attributes : d;
  return { type: String(e.type ?? ""), livemode: e.livemode === true, resource: e.data ?? null };
}
