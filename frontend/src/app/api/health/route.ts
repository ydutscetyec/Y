import { NextResponse } from "next/server";
import { ready } from "@/lib/server/env";

export const dynamic = "force-dynamic";
/** Liveness only: a database hiccup must not make Render restart the site. */
export const GET = () =>
  NextResponse.json({ status: "ok", configured: { database: ready.database, auth: ready.auth, storage: ready.storage, payments: ready.payments, generator: ready.generator } });
