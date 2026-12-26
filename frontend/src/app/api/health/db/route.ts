import { NextResponse } from "next/server";
import { sql } from "@/lib/server/db";
import { ready } from "@/lib/server/env";

export const dynamic = "force-dynamic";

/**
 * Deep check: actually reaches the database.
 *
 * Deliberately NOT Render's healthCheckPath — a database hiccup must not make
 * Render restart the site. Use this to tell a cold start (slow, then fine) from
 * an unreachable database (fails every time) without opening the logs.
 */
export async function GET() {
  if (!ready.database) {
    return NextResponse.json({ status: "unconfigured", database: false }, { status: 503 });
  }
  const started = Date.now();
  try {
    await sql()`select 1`;
    return NextResponse.json({ status: "ok", database: true, ms: Date.now() - started });
  } catch (error) {
    // The message can carry the host and user, so it stays in the logs only.
    console.error("[health/db] database unreachable", error);
    const code = (error as { code?: string })?.code ?? (error as Error)?.name ?? "unknown";
    return NextResponse.json({ status: "error", database: false, ms: Date.now() - started, code }, { status: 503 });
  }
}
