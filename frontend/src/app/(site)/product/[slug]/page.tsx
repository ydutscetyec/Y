import type { Metadata } from "next";
import { Link } from "@/components/ui/link";
import { notFound } from "next/navigation";
import { thumbOf } from "@/lib/catalog/photos";
import { DesignSvg } from "@/components/preview/design-svg";
import { ProductGallery } from "@/components/shop/product-gallery";
import { ProductImage } from "@/components/shop/product-image";
import { Swatch } from "@/components/studio/palette";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/misc";
import { accessoryOption, choiceOptions, colorOptions, colorsFor, defaultDesign, groupChoices, isCustomizable, showsRing, startingPrice, textOption, variantLabel, variantOf } from "@/lib/catalog/design";
import { hexMap } from "@/lib/color";
import { tryBuild } from "@/lib/geometry";
import { peso } from "@/lib/money";
import { getCatalog } from "@/lib/server/catalog";
import { env } from "@/lib/server/env";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const p = (await getCatalog()).products.find((x) => x.slug === slug);
  if (!p) return {};
  return { title: p.name, description: p.shortDescription, alternates: { canonical: `/product/${p.slug}` }, openGraph: { title: p.name, description: p.shortDescription, url: `/product/${p.slug}`, images: [p.images[0]?.url ?? "/og.png"] } };
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  const { products, colors, payment, pickup, categories } = await getCatalog();
  const p = products.find((x) => x.slug === slug);
  if (!p) notFound();
  const t = textOption(p), a = accessoryOption(p), charge = t?.config.charge;
  const tiers = charge?.mode === "tiers" ? charge.tiers.filter((x) => x.upTo <= (t?.config.max ?? 0)) : [];
  const custom = isCustomizable(p) || p.variants.length > 1;
  const parts = colorOptions(p), offered = colors.filter((c) => c.isAvailable && parts.some((o) => colorsFor(o, colors).includes(c)));
  const chooses = [p.variants.length > 1 && variantLabel(p).toLowerCase(), t?.label.toLowerCase(), ...parts.map((o) => `${o.label.toLowerCase()} color`), a?.label.toLowerCase(), ...choiceOptions(p).map((o) => o.label.toLowerCase())].filter(Boolean).join(", ");
  const jsonLd = {
    "@context": "https://schema.org", "@type": "Product", name: p.name, description: p.description, brand: { "@type": "Brand", name: "Y Technologies" },
    category: categories.find((c) => c.slug === p.category)?.name, image: p.images[0]?.url ?? `${env.siteUrl}/og.png`, url: `${env.siteUrl}/product/${p.slug}`,
    offers: { "@type": "AggregateOffer", priceCurrency: "PHP", lowPrice: (startingPrice(p) / 100).toFixed(2), offerCount: 1, availability: p.isAvailable ? "https://schema.org/MadeToOrder" : "https://schema.org/OutOfStock" },
  };
  const rings = groupChoices((a?.config.choices ?? []).filter((c) => c.image && !c.unavailable));
  const row = "grid gap-x-6 gap-y-1 py-4 sm:grid-cols-[10rem_1fr]";
  return (
    <div className="wrap py-10 lg:py-14">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <nav aria-label="Breadcrumb" className="mb-6 text-sm text-muted"><Link href="/shop" className="hover:text-navy hover:underline">Shop</Link> <span aria-hidden>/</span> <Link href={`/shop?category=${p.category}`} className="hover:text-navy hover:underline">{categories.find((c) => c.slug === p.category)?.name}</Link></nav>
      <div className="grid gap-x-14 gap-y-10 lg:grid-cols-[1.25fr_1fr]">
        <div>
          {p.images.length ? <ProductGallery images={p.images} name={p.name} /> : <ProductImage product={p} colors={colors} priority sizes="(min-width: 1024px) 55vw, 100vw" className="aspect-[4/3] rounded-lg" />}
          {p.presets.length > 1 && (
            <ul className="mt-4 grid grid-cols-3 gap-4">
              {p.presets.map((preset, i) => {
                const d = defaultDesign(p, preset), built = tryBuild({ ...d, scale: variantOf(p)?.scale }).design;
                return built && <li key={i} className="grid aspect-[4/3] place-items-center rounded-lg bg-soft p-3"><DesignSvg design={built} colors={hexMap(d.colors, colors)} showRing={showsRing(p, d)} title={`Example: ${preset.text || "plain key"}`} className="size-full" /></li>;
              })}
            </ul>
          )}
          <p className="mt-3 text-sm text-muted">{p.images[0] ? "" : "3D renders of the print files. "}Actual filament shades can vary slightly.</p>
        </div>
        <div>
          {(custom || !p.isAvailable) && <div className="mb-4 flex gap-2">{custom && <Badge tone="blue">Customizable</Badge>}{!p.isAvailable && <Badge tone="bad">Unavailable</Badge>}</div>}
          <h1 className="text-h1">{p.name}</h1>
          <p className="mt-4 whitespace-pre-line text-lead text-muted">{p.description || p.shortDescription}</p>
          <p className="mt-6">{custom && <span className="text-muted">From </span>}<span className="tabular font-display text-3xl font-extrabold text-navy">{peso(startingPrice(p))}</span></p>
          <div className="mt-6">{p.isAvailable ? <Button asChild size="lg" className="w-full sm:w-auto"><Link href={`/customize/${p.slug}`}>{custom ? "Customize this" : "Order this"}</Link></Button> : <Button size="lg" disabled>Not available right now</Button>}</div>
          <dl className="mt-10 divide-y divide-line border-y border-line text-[0.95rem]">
            {chooses && <div className={row}><dt className="font-semibold text-navy">You choose</dt><dd className="text-muted first-letter:uppercase">{chooses}</dd></div>}
            {p.variants.length > 1 && <div className={row}><dt className="font-semibold text-navy">{variantLabel(p)}s</dt><dd><ul className="tabular grid gap-1 text-muted">{p.variants.map((v) => <li key={v.key} className="flex max-w-80 justify-between gap-4"><span>{v.name}</span><span className={v.unavailable ? "" : "font-semibold text-ink"}>{v.unavailable ? "Out of stock" : peso(p.basePrice + v.priceDelta)}</span></li>)}</ul></dd></div>}
            {offered.length > 0 && <div className={row}><dt className="font-semibold text-navy">Colors</dt><dd className="flex flex-wrap gap-1.5">{offered.map((c) => <span key={c.slug} title={c.name}><Swatch hex={c.hex} className="size-6 rounded-[6px]" /><span className="sr-only">{c.name}</span></span>)}</dd></div>}
            {rings.length > 0 && (
              <div className={row}><dt className="font-semibold text-navy">{a?.label}</dt><dd><ul className="grid gap-2 text-muted">
                {rings.map((g) => <li key={g.name} className="flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <span className="flex shrink-0 -space-x-3 rounded-md bg-soft px-0.5">{g.list.slice(0, 3).map((c) => <img key={c.key} src={thumbOf(c.image!)} alt="" loading="lazy" className="size-12 object-contain p-0.5" />)}</span>
                  <span>{g.list.length > 1 ? `${g.name}, ${g.list.length} colors` : g.list[0].label}{g.list.some((c) => c.amount) && <span className="tabular font-semibold text-ink"> +{peso(Math.min(...g.list.map((c) => c.amount)))}</span>}</span>
                </li>)}
              </ul></dd></div>
            )}
            {t && <div className={row}><dt className="font-semibold text-navy">{t.label}</dt><dd className="text-muted">{t.config.max === 1 ? (t.config.help ?? "One character") : `Up to ${t.config.max} characters. ${t.config.help ?? ""}`}</dd></div>}
            {tiers.some((x) => x.amount > 0) && (
              <div className={row}><dt className="font-semibold text-navy">Price by length</dt><dd><ul className="tabular grid gap-1 text-muted">{tiers.map((x, i) => <li key={x.upTo} className="flex max-w-64 justify-between"><span>{i ? tiers[i - 1].upTo + 1 : 1} to {x.upTo} characters</span><span className="font-semibold text-ink">{peso(p.basePrice + x.amount)}</span></li>)}</ul></dd></div>
            )}
            {charge?.mode === "perCharacter" && <div className={row}><dt className="font-semibold text-navy">Price by length</dt><dd className="text-muted">{charge.included} {charge.included === 1 ? "key" : "keys"} included, then {peso(charge.amount)} for each extra key</dd></div>}
            <div className={row}><dt className="font-semibold text-navy">Production time</dt><dd className="text-muted">About {p.productionDays[0] === p.productionDays[1] ? p.productionDays[0] : p.productionDays.join(" to ")} days after your down payment</dd></div>
            <div className={row}><dt className="font-semibold text-navy">Payment</dt><dd className="text-muted">{payment.depositPercent}% down payment, the rest at pickup{pickup.locationName ? ` at ${pickup.locationName}` : ""}</dd></div>
          </dl>
        </div>
      </div>
    </div>
  );
}
