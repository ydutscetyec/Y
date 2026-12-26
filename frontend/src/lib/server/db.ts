import "server-only";
import postgres from "postgres";
import { env } from "./env";

type Sql = postgres.Sql;
export type Tx = postgres.TransactionSql;
const globals = globalThis as unknown as { __sql?: Sql };

/** Connects as the database owner. Only reach for it after an explicit permission check. */
export function sql(): Sql {
  if (!env.databaseUrl) throw new Error("DATABASE_URL is not set");
  // prepare: false keeps Supabase's transaction pooler happy
  // connect_timeout keeps an unreachable database from hanging a render until Render's own timeout
  return (globals.__sql ??= postgres(env.databaseUrl, { max: 8, idle_timeout: 30, connect_timeout: 8, prepare: false }));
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
