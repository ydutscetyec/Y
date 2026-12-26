import type { MetadataRoute } from "next";
import { env } from "@/lib/server/env";

export const dynamic = "force-dynamic";
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/account", "/api/", "/checkout", "/cart", "/login", "/register", "/auth/"] }, sitemap: `${env.siteUrl}/sitemap.xml`, host: env.siteUrl };
}
