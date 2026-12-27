import type { Metadata } from "next";
import Image, { type StaticImageData } from "next/image";
import { Link } from "@/components/ui/link";
import { LazyShowcase } from "@/components/home/lazy-showcase";
import { ProductCard } from "@/components/shop/product-card";
import { Palette15 } from "@/components/home/palette-strip";
import { Button } from "@/components/ui/button";
import { depositFor } from "@/lib/catalog/pricing";
import { lighten } from "@/lib/color";
import { cn } from "@/lib/cn";
import { peso } from "@/lib/money";
import { getCatalog } from "@/lib/server/catalog";
import hero from "../../../public/renders/hero.webp";
import exploded from "../../../public/renders/exploded.webp";
import blank from "../../../public/renders/blank.webp";
import pickup from "../../../public/renders/pickup.webp";
import yours from "../../../public/renders/yours.webp";
import g1 from "../../../public/renders/gallery-1.webp";
import g2 from "../../../public/renders/gallery-2.webp";
import g3 from "../../../public/renders/gallery-3.webp";
import g4 from "../../../public/renders/gallery-4.webp";
import g5 from "../../../public/renders/gallery-5.webp";

export const metadata: Metadata = { alternates: { canonical: "/" } };

const REASONS = [
  ["Made for You", "Nothing is printed until you've designed it. Your piece starts when your order does."],
  ["Multiple Color Combinations", "Fifteen filament colors, and every part takes its own. Match a team, a school, or a mood."],
  ["Personalized Designs", "The backplate is drawn around your name, so its outline is different from everyone else's."],
  ["3D-Printed Creations", "Letters are printed as separate pieces and set into the plate, which keeps the edges between colors clean."],
];

function Tile({ src, alt, hex, className }: { src: StaticImageData; alt: string; hex: string; className?: string }) {
  return (
    <figure className={cn("relative overflow-hidden rounded-lg", className)} style={{ background: hex }}>
      <Image src={src} alt={alt} fill sizes="(min-width: 1024px) 45vw, 100vw" className="object-contain p-4 lg:p-6" />
    </figure>
  );
}

export default async function Home() {
  const catalog = await getCatalog();
  const { products, colors, payment } = catalog;
  const sample = 24000, deposit = depositFor(sample, payment);
  const share = Math.round((deposit.due / sample) * 100);
  return (
    <>
      <section className="on-dark relative z-10 bg-deep text-white">
        <div className="wrap grid items-center gap-x-6 pb-16 pt-8 lg:min-h-[41rem] lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:pb-24 lg:pt-6">
          <div className="relative z-10 max-lg:order-2">
            <h1 className="text-hero font-extrabold text-white">Make It Yours.</h1>
            <p className="mt-6 max-w-[34ch] text-lead text-white/80">Personalized keychains, clickers, and 3D-printed creations designed around your ideas.</p>
            <div className="mt-9 flex flex-wrap gap-3.5">
              <Button asChild size="lg" variant="light"><Link href="/customize">Start Customizing</Link></Button>
              <Button asChild size="lg" variant="ghostDark"><Link href="/shop">Explore Products</Link></Button>
            </div>
          </div>
          <Image src={hero} alt="Colorful name keychains and clickers, rendered from the models we print" priority sizes="(min-width: 1024px) 58vw, 100vw" className="animate-[rise_700ms_var(--ease-key)] max-lg:mb-6 max-lg:aspect-[6/5] max-lg:max-h-[46vh] max-lg:w-full max-lg:object-contain lg:w-[108%] lg:max-w-none lg:translate-y-28" />
        </div>
      </section>

      <section className="wrap pb-20 pt-20 lg:pb-28 lg:pt-32" aria-labelledby="products">
        <h2 id="products" className="text-h1">Made to Be Yours.</h2>
        <p className="mt-3 max-w-[52ch] text-lead text-muted">Three things to personalize. Pick one and the rest is up to you.</p>
        <div className="mt-10 grid gap-x-7 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
          {products.slice(0, 3).map((p) => <ProductCard key={p.slug} product={p} colors={colors} />)}
        </div>
      </section>

      <section className="bg-soft py-20 lg:py-28" aria-labelledby="showcase">
        <div className="wrap">
          <h2 id="showcase" className="text-h1"><span className="block">Your Design. </span><span className="block">Your Colors. </span><span className="block">Your Creation.</span></h2>
          <p className="mb-10 mt-4 max-w-[56ch] text-lead text-muted">Type a name and press a color. This preview runs on the same measurements as the file we print.</p>
          <LazyShowcase />
        </div>
      </section>

      <section className="wrap py-20 lg:py-28" aria-labelledby="how">
        <h2 id="how" className="text-h1">How It Works</h2>
        <ol className="mt-10 grid gap-x-7 gap-y-12 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { t: "Choose Your Product", d: "Browse the collection and select what you want.", art: <Image src={blank} alt="" sizes="320px" className="max-h-[86%] w-[88%] object-contain" /> },
            { t: "Make It Yours", d: "Choose colors, personalize names, and preview your creation.", art: <Palette15 colors={colors} className="w-[84%] gap-2.5" size={34} /> },
            {
              t: "Place Your Order", d: "Review your design and pay the required down payment.",
              art: (
                <div className="w-[80%] text-sm">
                  <div className="flex h-11 overflow-hidden rounded-md font-semibold">
                    <span className="grid place-items-center bg-blue text-white" style={{ width: `${share}%` }}>{share}%</span>
                    <span className="grid flex-1 place-items-center bg-white text-muted">{deposit.balance > 0 ? "later" : ""}</span>
                  </div>
                  <p className="mt-3 flex justify-between text-navy"><span>Pay now</span><b className="tabular">{peso(deposit.due)}</b></p>
                  <p className="mt-1 flex justify-between text-muted"><span>At pickup</span><span className="tabular">{peso(deposit.balance)}</span></p>
                </div>
              ),
            },
            { t: "Pick It Up", d: "Collect your finished personalized product.", art: <Image src={pickup} alt="" sizes="320px" className="max-h-[86%] w-[86%] object-contain" /> },
          ].map((s, i) => (
            <li key={s.t}>
              <div className="grid aspect-[4/3] place-items-center overflow-hidden rounded-lg bg-sky">{s.art}</div>
              <h3 className="mt-5 flex items-baseline gap-2.5 text-h3"><span className="tabular text-faint">{String(i + 1).padStart(2, "0")}</span>{s.t}</h3>
              <p className="mt-1.5 text-muted">{s.d}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="bg-soft" aria-labelledby="why">
        <div className="wrap grid items-center gap-x-16 gap-y-10 py-20 lg:grid-cols-[1fr_1.15fr] lg:py-24">
          <Image src={exploded} alt="A keychain pulled apart: yellow letters above a purple backplate with matching pockets" sizes="(min-width: 1024px) 42vw, 90vw" className="mx-auto w-full max-w-lg" />
          <div>
            <h2 id="why" className="text-h1">Why Y Technologies?</h2>
            <dl className="mt-9 divide-y divide-line border-y border-line">
              {REASONS.map(([t, d]) => (
                <div key={t} className="grid gap-x-6 gap-y-1 py-5 sm:grid-cols-[13rem_1fr]">
                  <dt className="font-display text-[1.08rem] font-bold leading-snug text-navy">{t}</dt>
                  <dd className="text-muted">{d}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>

      <section className="wrap py-20 lg:py-28" aria-labelledby="gallery">
        <h2 id="gallery" className="text-h1">Some ideas to borrow</h2>
        <p className="mt-3 max-w-[56ch] text-lead text-muted">Every one of these can be made in the studio with the colors in stock. These are renders of our print files, not photographs.</p>
        <div className="mt-10 grid grid-cols-2 gap-4 lg:auto-rows-[15.5rem] lg:grid-cols-12 lg:gap-5">
          <Tile src={g1} alt="Bea, Kiko and Yana keychains in reds and pinks" hex={lighten("#F7C4D2", 0.35)} className="max-lg:col-span-2 max-lg:aspect-square lg:col-span-4 lg:row-span-3" />
          <Tile src={g2} alt="JOSH name clicker with dark blue keys on a white body" hex={lighten("#8FCBEE", 0.4)} className="max-lg:col-span-2 max-lg:aspect-video lg:col-span-8" />
          <Tile src={g3} alt="Three single clickers in green, wood and yellow" hex={lighten("#F8CB1C", 0.55)} className="max-lg:aspect-square lg:col-span-4" />
          <Tile src={g5} alt="ANA name clicker in purple and sakura pink" hex={lighten("#7A4DB8", 0.72)} className="max-lg:aspect-square lg:col-span-4" />
          <Tile src={g4} alt="Marco and Lia keychains in yellow and grape" hex={lighten("#9CB86B", 0.55)} className="max-lg:col-span-2 max-lg:aspect-video lg:col-span-8" />
        </div>
      </section>

      <section className="on-dark overflow-hidden bg-navy text-white">
        <div className="wrap grid items-center gap-x-12 gap-y-10 py-20 lg:grid-cols-2 lg:py-24">
          <div>
            <h2 className="max-w-[14ch] text-h1 text-white">Ready to Create Something Yours?</h2>
            <Button asChild size="lg" variant="light" className="mt-8"><Link href="/customize">Start Customizing</Link></Button>
          </div>
          <Image src={yours} alt="A name clicker that spells YOURS" sizes="(min-width: 1024px) 48vw, 100vw" className="w-full max-lg:max-w-xl" />
        </div>
      </section>
    </>
  );
}
