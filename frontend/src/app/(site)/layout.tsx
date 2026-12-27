import { CatalogProvider } from "@/components/layout/catalog-context";
import { Footer } from "@/components/layout/footer";
import { Header } from "@/components/layout/header";
import { SessionProvider } from "@/components/layout/session";
import { PickupBanner } from "@/components/orders/pickup-banner";
import { getCatalog } from "@/lib/server/catalog";

// prices, stock and announcements come from the database at request time
export const dynamic = "force-dynamic";

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const catalog = await getCatalog();
  const { products, colors, payment, categories, live } = catalog;
  return (
    <CatalogProvider value={{ products, colors, payment, categories, live }}>
      <SessionProvider>
        <a href="#main" className="sr-only z-50 rounded-md bg-white px-4 py-3 font-semibold text-navy focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Skip to content</a>
        {catalog.site.announcementEnabled && catalog.site.announcement && (
          <p className="bg-blue px-4 py-2 text-center text-sm font-medium text-white">{catalog.site.announcement}</p>
        )}
        <Header />
        <PickupBanner />
        <main id="main" tabIndex={-1} className="outline-none">{children}</main>
        <Footer catalog={catalog} />
      </SessionProvider>
    </CatalogProvider>
  );
}
