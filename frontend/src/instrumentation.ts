/**
 * Runs once when the server starts, which on the free plan is after every quiet quarter of
 * an hour. The first opening of a page is the slow one (2.3 s for a name keychain, 0.2 s
 * after that), so the server opens them itself, one at a time, while the first visitor is
 * still looking at the page that woke it.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production" || !process.env.DATABASE_URL) return;
  const { getCatalog } = await import("@/lib/server/catalog");
  const catalog = getCatalog().catch((error) => { console.error("[start] the catalogue isn't ready yet", error); return null; });
  const wait = (ms: number) => new Promise((done) => setTimeout(done, ms).unref());
  void (async () => {
    // Not sooner: this and the page that woke the server share a tenth of a processor, and
    // starting after 3.5 s made that first page take twice as long.
    await wait(9_000);
    const products = (await catalog)?.products ?? [];
    const page = (kind: string) => (p: { slug: string }) => `/${kind}/${p.slug}`, drawn = products.filter((p) => p.generator !== "preset");
    for (const path of [...drawn.map(page("product")), ...drawn.map(page("customize")), "/shop", "/login", "/orders"]) {
      await fetch(`http://127.0.0.1:${process.env.PORT || 3000}${path}`, { signal: AbortSignal.timeout(20_000), cache: "no-store" }).then((r) => r.arrayBuffer()).catch(() => null);
      await wait(150);
    }
  })();
}
