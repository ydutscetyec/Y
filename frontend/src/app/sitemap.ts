import type { MetadataRoute } from "next";
import { getCatalog } from "@/lib/server/catalog";
import { env } from "@/lib/server/env";

export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { products } = await getCatalog();
  const page = (path: string, priority: number) => ({ url: `${env.siteUrl}${path}`, priority });
  return [page("/", 1), page("/shop", 0.9), page("/customize", 0.9), ...products.flatMap((p) => [page(`/product/${p.slug}`, 0.8), page(`/customize/${p.slug}`, 0.7)]), page("/how-it-works", 0.6), page("/about", 0.5), page("/terms", 0.2), page("/privacy", 0.2)];
}
