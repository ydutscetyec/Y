import { NextResponse } from "next/server";
import { sql } from "@/lib/server/db";
import { env, ready } from "@/lib/server/env";
import { applyPaidSession } from "@/lib/server/orders";
import { parseEvent, parseSession, verifySignature } from "@/lib/server/paymongo";

export const dynamic = "force-dynamic";

/**
 * Order of checks matters: signature over the raw bytes first, then mode, then the event.
 * 401 for anything unproven. 200 for everything understood, including duplicates, so
 * PayMongo stops retrying. 500 only when the database failed and a retry would help.
 */
export async function POST(req: Request) {
  if (!ready.payments || !ready.database) return NextResponse.json({ error: "Not configured" }, { status: 503 });
  const raw = await req.text();
  if (raw.length > 512_000) return NextResponse.json({ error: "Too large" }, { status: 413 });
  // our key's mode decides which signature counts, not anything in the payload
  if (!verifySignature(raw, req.headers.get("paymongo-signature"), env.paymongoWebhookSecret, ready.livePayments))
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });

  const event = parseEvent(JSON.parse(raw));
  if (event.livemode !== ready.livePayments) return NextResponse.json({ received: true, outcome: "wrong_mode" });
  if (event.type !== "checkout_session.payment.paid") return NextResponse.json({ received: true, outcome: "ignored" });
  const session = parseSession(event.resource);
  if (!session.id || !session.paid) return NextResponse.json({ received: true, outcome: "no_paid_payment" });

  try {
    const id = `${event.type}:${session.id}:${session.paid.id}`;
    await sql()`insert into payment_events (id, type, payload) values (${id}, ${event.type}, ${sql().json(JSON.parse(raw))}) on conflict (id) do nothing`;
    const outcome = await applyPaidSession(session.id, session.paid);
    if (outcome !== "duplicate") await sql()`update payment_events set outcome = ${outcome} where id = ${id}`;
    return NextResponse.json({ received: true, outcome });
  } catch (e) {
    console.error("webhook failed", e);
    return NextResponse.json({ error: "Try again" }, { status: 500 });
  }
}
