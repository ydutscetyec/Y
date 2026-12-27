import "server-only";
import { starterCatalog } from "@/lib/catalog/starter";
import type { Catalog, Option, Preset, Product, Variant } from "@/lib/catalog/types";
import { sql } from "./db";
import { ready } from "./env";

const TTL = 30_000;
let cached: { at: number; value: Catalog } | null = null;
let loading: Promise<Catalog> | null = null;
let version = 0;

/** Called after every admin change, so a read that started before it can't put old data back. */
export function forgetCatalog() {
  version++;
  cached = null;
  loading = null;
}

/** The layout, the page and its metadata all ask at once; they share one read. */
function load(): Promise<Catalog> {
  const mine = version;
  const work: Promise<Catalog> = loadCatalog()
    .catch((error) => {
      console.error("[catalog] read failed, trying once more", error);
      return loadCatalog();
    })
    .then((value) => {
      if (mine === version) cached = { at: Date.now(), value };
      return value;
    })
    .finally(() => { if (loading === work) loading = null; });
  return (loading = work);
}

/**
 * Pages may be up to 30 s old. Checkout passes fresh: true.
 *
 * If the database can't be read, browsing carries on with the last good catalogue. With
 * nothing cached it fails visibly: the bundled starter catalogue has other products and
 * other prices, and showing it as if it were the shop is worse than an error page.
 */
export async function getCatalog({ fresh = false } = {}): Promise<Catalog> {
  if (!ready.database) return starterCatalog();
  if (fresh) return load();
  if (cached && Date.now() - cached.at < TTL) return cached.value;
  const last = cached;
  try {
    return await (loading ?? load());
  } catch (error) {
    if (!last) throw error;
    console.error("[catalog] serving the last good copy", error);
    // don't make every visitor wait for the same failure while it recovers
    if (cached === last) cached = { at: Date.now() - TTL + 10_000, value: last.value };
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
    coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('key', v.key, 'name', v.name, 'priceDelta', v.price_delta, 'scale', v.scale)) order by v.sort_order)
      from public.product_variants v where v.product_id = p.id and v.is_active), '[]') as variants,
    coalesce((select jsonb_agg(jsonb_build_object('key', o.key, 'kind', o.kind, 'label', o.label, 'config', o.config) order by o.sort_order)
      from public.customization_options o where o.product_id = p.id and o.is_active), '[]') as options
  from public.products p join public.product_categories c on c.id = p.category_id`;

async function loadCatalog(): Promise<Catalog> {
  const db = sql();
  const [categories, products, colors, [pay], [pick], [site]] = await Promise.all([
    db`select slug, name, description from product_categories where is_active order by sort_order, name`,
    db.unsafe(`${PRODUCT_SELECT} where p.status = 'active' and c.is_active order by p.sort_order, p.name`),
    db`select slug, name, hex, is_available as "isAvailable", is_calibrated as "isCalibrated" from filament_colors order by sort_order, name`,
    db`select deposit_percent::float as "depositPercent", gcash_enabled as "gcashEnabled", maya_enabled as "mayaEnabled",
         allow_full_payment as "allowFullPayment", minimum_online_amount as "minimumOnlineAmount",
         in_person_enabled as "inPersonEnabled", in_person_instructions as "inPersonInstructions" from payment_settings`,
    db`select location_name as "locationName", address, instructions, hours from pickup_settings`,
    db`select announcement, announcement_enabled as "announcementEnabled", support_email as "supportEmail", support_phone as "supportPhone",
         facebook_url as "facebookUrl", instagram_url as "instagramUrl", tiktok_url as "tiktokUrl" from site_settings`,
  ]);
  const base = starterCatalog();
  return {
    live: true,
    categories: categories as unknown as Catalog["categories"],
    products: products.map((r) => toProduct(r)),
    colors: colors as unknown as Catalog["colors"],
    payment: (pay as unknown as Catalog["payment"]) ?? base.payment,
    pickup: (pick as unknown as Catalog["pickup"]) ?? base.pickup,
    site: (site as unknown as Catalog["site"]) ?? base.site,
  };
}
