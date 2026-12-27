import "server-only";
import { sql } from "./db";

/*
 * Reads that cost one trip to the database.
 *
 * The database can be in another region (74 ms away on the live site), and the usual way
 * takes a trip to begin, two to name the customer, one to switch role, two per query and
 * one to finish: over half a second for a small question. Here everything travels as one
 * message, which PostgreSQL runs as one transaction. The pooler sees a single query, so
 * nothing can get stuck, and `set local` ends with the message.
 *
 * Values are written into the text, so only these two helpers may put them there: each
 * accepts one strict pattern and refuses everything else.
 */
export function id(value: string): string {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)) throw new Error("Not an id");
  return `'${value}'::uuid`;
}
export const isOrderNumber = (value: string) => /^[A-Z0-9-]{4,40}$/.test(value);
export function orderNumber(value: string): string {
  if (!isOrderNumber(value)) throw new Error("Not an order number");
  return `'${value}'`;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Rows = Record<string, any>[];
/** As the server. */
export const quick = (query: string) => sql().unsafe(query) as unknown as Promise<Rows>;
/** As the signed-in customer, so row level security applies. One result per query. */
export async function quickAs(userId: string, ...queries: string[]): Promise<Rows[]> {
  const who = JSON.stringify({ sub: userId, role: "authenticated" });
  id(userId);
  const all = (await sql().unsafe(`select set_config('request.jwt.claims', '${who}', true); set local role authenticated; ${queries.join("; ")}`)) as unknown as Rows[];
  return all.slice(2);
}
