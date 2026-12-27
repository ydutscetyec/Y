import type { Metadata } from "next";
import { Link } from "@/components/ui/link";
import { ShopFilters } from "@/components/shop/filters";
import { ProductCard } from "@/components/shop/product-card";
import { Button } from "@/components/ui/button";
import { Empty } from "@/components/ui/misc";
import { startingPrice } from "@/lib/catalog/design";
import { getCatalog } from "@/lib/server/catalog";

export const metadata: Metadata = { title: "Shop", description: "Customizable 3D-printed name keychains, clickers and name clickers.", alternates: { canonical: "/shop" } };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams;
  const one = (k: string) => (typeof q[k] === "string" ? (q[k] as string) : "");
  const { products, categories, colors } = await getCatalog();
  const words = one("q").toLowerCase().split(/\s+/).filter(Boolean);
  const min = Number(one("min")) * 100 || 0, max = Number(one("max")) * 100 || Infinity;
  const list = products
    .filter((p) => !one("category") || p.category === one("category"))
    .filter((p) => words.every((w) => `${p.name} ${p.shortDescription} ${p.description} ${p.category}`.toLowerCase().includes(w)))
    .filter((p) => startingPrice(p) >= min && startingPrice(p) <= max)
    .filter((p) => one("available") !== "1" || p.isAvailable);
  const by = { "price-asc": (a: number, b: number) => a - b, "price-desc": (a: number, b: number) => b - a }[one("sort")];
  if (by) list.sort((a, b) => by(startingPrice(a), startingPrice(b)));
  if (one("sort") === "name") list.sort((a, b) => a.name.localeCompare(b.name));
  const heading = categories.find((c) => c.slug === one("category"));
  return (
    <div className="wrap py-12 lg:py-16">
      <h1 className="text-h1">{heading?.name ?? "All Products"}</h1>
      <p className="mt-3 max-w-[56ch] text-lead text-muted">{heading?.description ?? "Every piece is printed to order in the colors you choose."}</p>
      <ShopFilters categories={categories} count={list.length} />
      {list.length ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,17.5rem),1fr))] gap-x-6 gap-y-12">
          {list.map((p, i) => <ProductCard key={p.slug} product={p} colors={colors} heading="h2" priority={i < 4} sizes="(min-width: 1280px) 25vw, (min-width: 768px) 33vw, 100vw" />)}
        </div>
      ) : (
        <Empty title={one("q") ? `Nothing matches “${one("q")}”` : "No products match these filters"} action={<Button asChild variant="outline"><Link href="/shop">Clear filters</Link></Button>}>
          Try a different word, widen the price range, or start from all products.
        </Empty>
      )}
    </div>
  );
}
