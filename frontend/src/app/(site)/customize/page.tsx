import type { Metadata } from "next";
import { ProductCard } from "@/components/shop/product-card";
import { getCatalog } from "@/lib/server/catalog";

export const metadata: Metadata = { title: "Customize", description: "Choose a product and design it in the studio.", alternates: { canonical: "/customize" } };

export default async function Page() {
  const { products, colors } = await getCatalog();
  return (
    <div className="wrap py-14 lg:py-20">
      <h1 className="text-h1">What are you making?</h1>
      <p className="mt-3 max-w-[52ch] text-lead text-muted">Choose a starting point. You can try names and colors before you create an account.</p>
      <div className="mt-10 grid gap-x-7 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
        {products.filter((p) => p.isAvailable).map((p, i) => <ProductCard key={p.slug} product={p} colors={colors} heading="h2" priority={i < 3} />)}
      </div>
    </div>
  );
}
