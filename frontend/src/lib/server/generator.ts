import "server-only";
import { PARTS } from "@/lib/geometry";
import { HttpError } from "./auth";
import { env, ready } from "./env";
import type { OrderSnapshot } from "./orders";

export interface ModelManifest {
  bucket: string; params_version: string; preview_path: string; warnings: string[];
  /** Every lettered key in two colors, as one 3MF. Missing on files made before this existed. */
  keys?: { file: string; path: string } | null;
  parts: { role: string; file: string; path: string; size_mm: number[]; volume_cm3: number; solid_grams: number; bodies: number; watertight: boolean }[];
}

const ROUTES = { "name-keychain": "keychain", clicker: "clicker", "name-clicker": "name-clicker", "roll-on-holder": "roll-on-holder" } as const;

const WAKE_MS = 100_000, RETRY_MS = 4_000;

/** Sends the ordered design to the Python service. Same object the customer saw in the preview. */
export async function generateModels(s: OrderSnapshot, delivery: { mode: "storage"; reference: string } | { mode: "zip" }): Promise<Response> {
  if (s.generator === "preset")
    throw new HttpError(400, "This design is printed from the designer's own plate, so there is no model to generate.");
  if (!ready.generator) throw new HttpError(503, "The model generator isn't connected. Set GENERATOR_URL and GENERATOR_API_KEY.");
  // a color list the shop added itself isn't a part of the model
  const parts = new Set<string>(PARTS[s.generator].map((p) => p.role));
  const colors = Object.fromEntries(s.colors.filter((c) => parts.has(c.role)).map((c) => [c.role, c.hex]));
  const body = {
    ...(s.generator === "clicker" ? { legend: s.design.text || null } : { text: s.design.text }),
    ...(s.generator === "name-keychain" && s.scale ? { scale: s.scale } : {}),
    ...(s.generator === "roll-on-holder" ? { top: s.design.choices?.top === "side" ? "side" : "heart", flower: s.design.choices?.flower === "flower" } : {}),
    font: s.design.font,
    colors,
    delivery: delivery.mode,
    ...(delivery.mode === "storage" ? { reference: delivery.reference } : {}),
  };
  // A free instance on Render sleeps when idle and needs about a minute to wake up. Meanwhile Render
  // itself answers 502 or 503, without the service's JSON, so ask again until the time is up.
  const until = Date.now() + WAKE_MS, asleep = "The model generator is still waking up. Wait a minute, then try again.";
  for (;;) {
    let res: Response;
    try {
      res = await fetch(`${env.generatorUrl}/api/v1/generate/${ROUTES[s.generator]}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-API-Key": env.generatorKey },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(Math.max(1000, until - Date.now())),
        cache: "no-store",
      });
    } catch {
      throw new HttpError(504, asleep);
    }
    if (res.ok) return res;
    const j = await res.json().catch(() => null);
    const said = j?.error?.message ?? (typeof j?.detail === "string" ? j.detail : null);
    if (said || ![502, 503, 504].includes(res.status)) throw new HttpError(502, said ?? `The generator answered ${res.status}.`);
    if (Date.now() + RETRY_MS >= until) throw new HttpError(504, asleep);
    await new Promise((r) => setTimeout(r, RETRY_MS));
  }
}
