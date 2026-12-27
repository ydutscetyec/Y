import "server-only";
import { starterCatalog } from "@/lib/catalog/starter";
import type { Catalog, Option, Preset, Product, Variant } from "@/lib/catalog/types";
import { sql } from "./db";
import { ready } from "./env";

const TTL = 30_000;
const KEEP = 15 * 60_000;
interface Memory { cached: { at: number; value: Catalog } | null; loading: Promise<Catalog> | null; version: number }
// Pages and API routes are separate bundles with their own copy of this module. The memory
// has to be shared, or a product saved through the API stays invisible on the pages.
const memory = ((globalThis as unknown as { __catalog?: Memory }).__catalog ??= { cached: null, loading: null, version: 0 });

/** Called after every admin change, so a read that started before it can't put old data back. */
export function forgetCatalog() {
  memory.version++;
  memory.cached = null;
  memory.loading = null;
}

/** The layout, the page and its metadata all ask at once; they share one read. */
function load(): Promise<Catalog> {
  const mine = memory.version;
  const work: Promise<Catalog> = loadCatalog()
    .catch((error) => {
      console.error("[catalog] read failed, trying once more", error);
      return loadCatalog();
    })
    .then((value) => {
      if (mine === memory.version) memory.cached = { at: Date.now(), value };
      return value;
    })
    .finally(() => { if (memory.loading === work) memory.loading = null; });
  return (memory.loading = work);
}

/**
 * Pages may be a little old. Checkout passes fresh: true, and saving in the admin clears it.
 * After 30 s the next visitor still gets the copy at once, and it is read again behind them.
 *
 * If the database can't be read, browsing carries on with the last good catalogue. With
 * nothing cached it fails visibly: the bundled starter catalogue has other products and
 * other prices, and showing it as if it were the shop is worse than an error page.
 */
export async function getCatalog({ fresh = false } = {}): Promise<Catalog> {
  if (!ready.database) return starterCatalog();
  if (fresh) return load();
  const last = memory.cached;
  if (last && Date.now() - last.at < TTL) return last.value;
  if (last && Date.now() - last.at < KEEP) {
    void (memory.loading ?? load()).catch((error) => console.error("[catalog] refresh failed, still serving the last copy", error));
    return last.value;
  }
  try {
    return await (memory.loading ?? load());
  } catch (error) {
    if (!last) throw error;
    console.error("[catalog] serving the last good copy", error);
    // don't make every visitor wait for the same failure while it recovers
    if (memory.cached === last) memory.cached = { at: Date.now() - TTL + 10_000, value: last.value };
    return last.value;
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

export function toProduct(r: Row): Product {
  return {
    id: r.id, slug: r.slug, name: r.name, shortDescription: r.short_description, description: r.description,
    category: r.category, generator: r.generator, basePrice: r.base_price, priceConfirmed: r.price_confirmed,
    isAvailable: r.is_available, productionDays: [r.production_days_min, r.production_days_max],
    maxQuantity: r.max_quantity, images: r.images, presets: r.presets as Preset[],
    variants: r.variants as Variant[], options: r.options as Option[],
  };
}

export const PRODUCT_SELECT = `
  select p.*, c.slug as category,
    coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('key', v.key, 'name', v.name, 'priceDelta', v.price_delta, 'scale', v.scale, 'unavailable', case when not v.is_active then true end)) order by v.sort_order)
      from public.product_variants v where v.product_id = p.id), '[]') as variants,
    coalesce((select jsonb_agg(jsonb_build_object('key', o.key, 'kind', o.kind, 'label', o.label, 'config', o.config) order by o.sort_order)
      from public.customization_options o where o.product_id = p.id and o.is_active), '[]') as options
  from public.products p join public.product_categories c on c.id = p.category_id`;

const list = (query: string) => `(select coalesce(json_agg(x), '[]') from (${query}) x)`;
const one = (query: string) => `(select row_to_json(x) from (${query}) x)`;
/**
 * Everything in one query: one round trip, one connection, and every part belongs together.
 * As six parallel queries, the live shop once got its answers crossed by the pooler and
 * showed settings where products belong ("undefined% down payment", an empty shop).
 */
const CATALOG = `select
  ${list("select slug, name, description from public.product_categories where is_active order by sort_order, name")} as categories,
  ${list(`${PRODUCT_SELECT} where p.status = 'active' and c.is_active order by p.sort_order, p.name`)} as products,
  ${list(`select slug, name, hex, is_available as "isAvailable", is_calibrated as "isCalibrated" from public.filament_colors order by sort_order, name`)} as colors,
  ${one(`select deposit_percent::float as "depositPercent", gcash_enabled as "gcashEnabled", maya_enabled as "mayaEnabled",
      allow_full_payment as "allowFullPayment", minimum_online_amount as "minimumOnlineAmount",
      in_person_enabled as "inPersonEnabled", in_person_instructions as "inPersonInstructions" from public.payment_settings`)} as payment,
  ${one(`select location_name as "locationName", address, instructions, hours from public.pickup_settings`)} as pickup,
  ${one(`select announcement, announcement_enabled as "announcementEnabled", support_email as "supportEmail", support_phone as "supportPhone",
      facebook_url as "facebookUrl", instagram_url as "instagramUrl", tiktok_url as "tiktokUrl" from public.site_settings`)} as site`;

/** Read apart from the rest, so the shop stays open while the newest migration hasn't been run yet. */
async function loadWallets(): Promise<Catalog["wallets"]> {
  try {
    const rows = await sql()`select method, account_name as name, account_number as number, qr_url as qr from public.payment_wallets`;
    const of = (m: string) => { const w = rows.find((x) => x.method === m); return { name: w?.name ?? "", number: w?.number ?? "", qr: w?.qr ?? "" }; };
    return { gcash: of("gcash"), maya: of("maya") };
  } catch (e) {
    if ((e as { code?: string }).code === "42P01") return null; // the table isn't there yet
    throw e;
  }
}

async function loadCatalog(): Promise<Catalog> {
  const [[r], wallets] = await Promise.all([sql().unsafe(CATALOG), loadWallets()]);
  // never cache something that isn't a catalogue, whatever the connection handed back
  const sane = Array.isArray(r?.products) && r.products.every((p: Row) => p.id && p.slug && p.name && Number.isInteger(p.base_price))
    && Array.isArray(r.colors) && r.colors.length > 0 && Array.isArray(r.categories) && (!r.payment || Number.isFinite(r.payment.depositPercent));
  if (!sane) throw new Error("The database answered with something that isn't the catalogue");
  const base = starterCatalog();
  return {
    live: true, categories: r.categories, products: r.products.map(toProduct), colors: r.colors,
    payment: r.payment ?? base.payment, pickup: r.pickup ?? base.pickup, site: r.site ?? base.site, wallets,
  };
}
