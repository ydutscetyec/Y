import seed from "./seed.json";
import type { Catalog, Option, Preset, Product } from "./types";

function all(): { product: Product; draft: boolean }[] {
  return seed.products.map((p) => ({
    draft: "draft" in p,
    product: {
      id: p.slug,
      slug: p.slug,
      name: p.name,
      shortDescription: p.short,
      description: p.description,
      category: p.category,
      generator: p.generator as Product["generator"],
      basePrice: p.basePrice,
      priceConfirmed: "priceConfirmed" in p ? (p.priceConfirmed as boolean) : false,
      isAvailable: true,
      productionDays: p.productionDays as [number, number],
      maxQuantity: p.maxQuantity,
      images: [],
      presets: p.presets as Preset[],
      variants: p.variants.map((v) => ({ key: v.key, name: v.name, priceDelta: 0, scale: "scale" in v ? (v.scale as number) : undefined })),
      options: p.options as unknown as Option[],
    },
  }));
}

/** Every product the site can draw, also those the shop has not put on sale: the start for a new one in the admin. */
export const starterProducts = (): Product[] => all().map((x) => x.product);

/** The bundled catalogue: identical to database/migrations/0005_seed.sql. */
export function starterCatalog(): Catalog {
  return {
    live: false, wallets: null,
    categories: seed.categories,
    colors: seed.colors.map(([slug, name, hex]) => ({ slug, name, hex, isAvailable: true, isCalibrated: false })),
    products: all().filter((x) => !x.draft).map((x) => x.product),
    payment: { ...seed.paymentSettings, inPersonEnabled: false, inPersonInstructions: "" },
    pickup: seed.pickupSettings,
    site: seed.siteSettings,
  };
}
