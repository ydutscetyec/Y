import "server-only";
import { HttpError } from "./auth";

/** Counts in memory, which is enough for one server. Stops password guessing and mail floods. */
const seen = new Map<string, number[]>();
export function limit(key: string, max: number, minutes: number, message = "Too many attempts. Wait a few minutes, then try again.") {
  const now = Date.now(), from = now - minutes * 60_000;
  const hits = (seen.get(key) ?? []).filter((t) => t > from);
  if (hits.length >= max) throw new HttpError(429, message);
  hits.push(now);
  seen.set(key, hits);
  if (seen.size > 5000) for (const [k, v] of seen) if (v.at(-1)! < now - 3_600_000) seen.delete(k);
}
export const forgive = (key: string) => void seen.delete(key);
export const clientIp = (req: Request) => req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
