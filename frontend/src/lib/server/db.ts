import "server-only";
import postgres from "postgres";
import { env } from "./env";

type Sql = postgres.Sql;
export type Tx = postgres.TransactionSql;
const globals = globalThis as unknown as { __sql?: Sql };

/** Connects as the database owner. Only reach for it after an explicit permission check. */
export function sql(): Sql {
  if (!env.databaseUrl) throw new Error("DATABASE_URL is not set");
  return (globals.__sql ??= postgres(env.databaseUrl, {
    max: 8,
    // Opening a connection takes several trips to the database. Closing them after 30 s made
    // nearly every visit to a quiet shop pay for that again.
    idle_timeout: 600,
    keep_alive: 30,
    connect_timeout: 8,
    prepare: false, // Supabase's transaction pooler can't keep prepared statements
    // One query at a time per connection. Supabase's pooler (Supavisor before 2.10) never
    // answers a second query sent before the first is done, and the connection stays stuck.
    // One busy page used to jam all of them, and every page and login hung until a restart.
    // For the same reason: never run queries side by side inside one transaction.
    max_pipeline: 1,
    // Whatever else goes quiet, fail in seconds and reconnect instead of waiting for ever.
    query_timeout: 10,
    queue_timeout: 10,
  }));
}

/** Runs queries as the signed-in customer, so row level security applies to them. */
export function asCustomer<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return sql().begin(async (tx) => {
    await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: userId, role: "authenticated" })}, true)`;
    await tx`set local role authenticated`;
    return fn(tx);
  }) as Promise<T>;
}

/** Trusted write. The actor and note end up in the order history. */
export function asServer<T>(actor: string | null, fn: (tx: Tx) => Promise<T>, note = ""): Promise<T> {
  return sql().begin(async (tx) => {
    await tx`select set_config('app.actor', ${actor ?? ""}, true), set_config('app.note', ${note}, true)`;
    return fn(tx);
  }) as Promise<T>;
}
