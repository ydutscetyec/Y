"use client";

import { ChevronDown, Download, Heart, Shuffle } from "lucide-react";
import { Link } from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Quantity } from "@/components/cart/cart-line";
import { useCatalog } from "@/components/layout/catalog-context";
import { useSession } from "@/components/layout/session";
import { DesignSvg } from "@/components/preview/design-svg";
import { PhotoPreview } from "@/components/preview/photo-preview";
import { Preview } from "@/components/preview/preview";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { Notice, Skeleton } from "@/components/ui/misc";
import { accessoryOption, checkDesign, choiceOptions, colorsFor, contrastNote, defaultDesign, fontLabel, fontOption, isCustomizable, partLabel, showsRing, textOption, variantLabel, variantOf } from "@/lib/catalog/design";
import { photoFor, thumbOf } from "@/lib/catalog/photos";
import type { Choice, Product } from "@/lib/catalog/types";
import { draft, keyOf, useCart, type CartLine } from "@/lib/cart/store";
import { cn } from "@/lib/cn";
import { hexMap } from "@/lib/color";
import { fontOptions, tryBuild } from "@/lib/geometry";
import type { DesignConfig } from "@/lib/geometry/types";
import { peso } from "@/lib/money";
import { ColorTabs } from "./color-tabs";
import { extra, GroupedChoices } from "./grouped-choices";
import { Swatch } from "./palette";
import { useDesigner } from "./use-designer";

export interface StudioStart { design: DesignConfig; variantKey: string | null; quantity: number; editing: string | null }

/** Decides what to open: a cart line, a saved design, the last draft, or the product default. */
export function StudioLoader({ product, editKey, saved }: { product: Product; editKey: string | null; saved: { design: DesignConfig; variantKey: string | null } | null }) {
  const [start, setStart] = useState<StudioStart | null>(null);
  useEffect(() => {
    const line = editKey ? useCart.getState().lines.find((l) => keyOf(l) === editKey) : null;
    const d = line ?? (saved ? { ...saved, quantity: 1 } : draft.read(product.slug));
    // a stored design may predate a catalogue change; fill any gaps from the default
    const base = defaultDesign(product), rings = accessoryOption(product)?.config.choices;
    const ok = d?.design?.generator === product.generator;
    setStart({
      design: ok ? { ...base, ...d!.design, accessory: rings?.some((c) => c.key === d!.design.accessory) ? d!.design.accessory : base.accessory, colors: { ...base.colors, ...d!.design.colors }, ...(base.choices ? { choices: { ...base.choices, ...d!.design.choices } } : {}) } : base,
      variantKey: variantOf(product, d?.variantKey)?.key ?? null,
      quantity: d?.quantity ?? 1,
      editing: line ? editKey : null,
    });
  }, [product, editKey, saved]);
  if (!start) return <Opening product={product} />;
  return <Studio key={editKey ?? "new"} product={product} start={start} />;
}

/** What the server sends: the same frame with the default design drawn in 2D, so nothing jumps when the studio starts. */
function Opening({ product }: { product: Product }) {
  const { colors } = useCatalog();
  const d = defaultDesign(product);
  const first = variantOf(product);
  const { design } = tryBuild({ ...d, scale: first?.scale });
  const photo = product.generator === "preset" ? photoFor(product, first?.key) : null;
  return (
    <div className="min-h-[120dvh] border-t border-line lg:grid lg:h-[calc(100dvh-4.25rem)] lg:min-h-[41rem] lg:grid-cols-[23rem_minmax(0,1fr)_20rem]" role="status" aria-label="Opening the studio">
      <div className="grid h-[44dvh] min-h-72 place-items-center border-b border-line bg-soft p-8 lg:order-2 lg:h-auto lg:border-0">{design && <DesignSvg design={design} colors={hexMap(d.colors, colors)} showRing={showsRing(product, d)} className="max-h-full w-full max-w-xl" />}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {photo && <img src={photo.url} alt="" className="size-full min-h-0 rounded-lg object-contain" />}</div>
      <div className="grid content-start gap-5 border-line p-5 lg:order-1 lg:border-r"><p className="font-display text-h3 font-bold text-navy">{product.name}</p><Skeleton className="h-11" /><Skeleton className="h-11" /><Skeleton className="h-44" /></div>
      <div className="hidden content-start gap-4 border-l border-line p-5 lg:order-3 lg:grid"><Skeleton className="h-6 w-28" /><Skeleton className="h-40" /></div>
    </div>
  );
}

function Section({ title, value, children, open = true }: { title: string; value?: React.ReactNode; children: React.ReactNode; open?: boolean }) {
  return (
    <details open={open} className="group border-b border-line last:border-0">
      <summary className="flex list-none items-center justify-between gap-3 py-4 [&::-webkit-details-marker]:hidden">
        <h2 className="text-base">{title}</h2>
        <span className="flex min-w-0 items-center gap-2 text-sm text-muted"><span className="truncate">{value}</span><ChevronDown className="size-4 shrink-0 transition-transform duration-200 group-open:rotate-180" aria-hidden /></span>
      </summary>
      <div className="pb-6">{children}</div>
    </details>
  );
}

const pill = "flex w-full items-center justify-between gap-3 rounded-md border px-3.5 py-3 text-left text-[0.95rem] transition-colors duration-150 disabled:opacity-45";

/** One pick-one list: sizes, rings, or whatever the shop added. */
function Choices({ list, value, onPick }: { list: Choice[]; value: string | null | undefined; onPick: (key: string) => void }) {
  if (list.some((c) => c.group)) return <GroupedChoices list={list} value={value} onPick={onPick} />;
  return (
    <div className="grid gap-2">
      {list.map((c) => (
        <button key={c.key} type="button" disabled={c.unavailable} aria-pressed={c.key === value} onClick={() => onPick(c.key)} className={cn(pill, c.image && "py-2 pl-2", c.key === value ? "border-blue bg-sky font-semibold text-navy" : "border-line hover:border-faint")}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <span className="flex min-w-0 items-center gap-3">{c.image && <img src={thumbOf(c.image)} alt="" loading="lazy" className="size-12 shrink-0 rounded-[5px] bg-soft object-cover" />}{c.label}</span>
          <span className="tabular shrink-0 text-sm font-normal text-muted">{extra(c)}</span>
        </button>
      ))}
    </div>
  );
}

export function Studio({ product, start }: { product: Product; start: StudioStart }) {
  const { colors } = useCatalog();
  const { user, authReady } = useSession();
  const router = useRouter();
  const cart = useCart();
  const d = useDesigner(product, colors, start);
  const [quantity, setQuantity] = useState(start.quantity);
  const [saving, setSaving] = useState(false);
  const svgBox = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!start.editing) draft.save(product.slug, { design: d.design, variantKey: d.variantKey, quantity });
  }, [d.design, d.variantKey, quantity, product.slug, start.editing]);

  const t = textOption(product), font = fontOption(product), acc = accessoryOption(product), lists = choiceOptions(product);
  const accessory = acc?.config.choices.find((c) => c.key === d.design.accessory);
  const showRing = showsRing(product, d.design);
  const label = [`${product.name}${d.design.text ? ` that says ${d.design.text}` : ""}`, ...d.roles.map((r) => `${colors.find((c) => c.slug === d.design.colors[r.key])?.name ?? ""} ${r.label.toLowerCase()}`)].join(", ");
  const blocker = d.issues[0]?.message ?? null;
  const total = d.price.unit * quantity;

  function shuffle() {
    const inStock = d.roles.map((r) => colorsFor(r, colors).filter((c) => c.isAvailable));
    if (inStock.some((l) => !l.length)) return;
    for (let tries = 0; tries < 40; tries++) {
      const next = { ...d.design, colors: Object.fromEntries(d.roles.map((r, i) => [r.key, inStock[i][Math.floor(Math.random() * inStock[i].length)].slug])) };
      const used = Object.values(next.colors);
      // a short color list may not allow a different color for every part
      if (tries === 39 || (new Set(used).size === used.length && !contrastNote(product, next, colors))) return d.setDesign({ ...d.design, colors: { ...d.design.colors, ...next.colors } });
    }
  }

  function addToCart() {
    // read the live text, not the deferred copy, in case the button is pressed mid-keystroke
    const { design, issues } = checkDesign(product, d.design, colors, d.variantKey);
    if (issues.length) return toast.error(issues[0].message);
    const line: CartLine = { productSlug: product.slug, variantKey: d.variantKey, design, quantity };
    if (start.editing) {
      cart.replace(start.editing, line);
      toast.success("Design updated");
      router.push("/cart");
    } else {
      cart.add(line);
      draft.clear(product.slug);
      cart.setOpen(true);
    }
  }

  async function saveDesign() {
    if (!user) return router.push(`/login?next=${encodeURIComponent(`/customize/${product.slug}`)}`);
    setSaving(true);
    const r = await fetch("/api/designs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ productSlug: product.slug, variantKey: d.variantKey, design: d.design }) }).catch(() => null);
    const j = await r?.json().catch(() => null);
    setSaving(false);
    if (r?.ok) toast.success("Design saved", { action: { label: "View", onClick: () => router.push("/account/designs") } });
    else toast.error(j?.error ?? "The design wasn't saved. Check your connection and try again.");
  }

  async function downloadPng() {
    const svg = svgBox.current?.querySelector("svg");
    if (!svg) return;
    const [, , w, h] = svg.getAttribute("viewBox")!.split(" ").map(Number);
    const k = 1600 / w;
    const copy = svg.cloneNode(true) as SVGSVGElement;
    copy.setAttribute("width", String(w * k));
    copy.setAttribute("height", String(h * k));
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`;
    await img.decode();
    const canvas = Object.assign(document.createElement("canvas"), { width: w * k, height: h * k });
    const g = canvas.getContext("2d")!;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.drawImage(img, 0, 0);
    const a = Object.assign(document.createElement("a"), { href: canvas.toDataURL("image/png"), download: `${product.slug}-${d.design.text || "plain"}.png`.toLowerCase().replace(/[^a-z0-9.-]+/g, "-") });
    a.click();
  }

  const cta = start.editing ? "Update design" : "Add to cart";
  return (
    <div className="border-t border-line lg:grid lg:h-[calc(100dvh-4.25rem)] lg:min-h-[41rem] lg:grid-cols-[23rem_minmax(0,1fr)_20rem]">
      {/* preview: first on phones, centre on desktop */}
      <section aria-label="Preview" className="sticky top-17 z-20 h-[44dvh] min-h-72 border-b border-line bg-[radial-gradient(120%_90%_at_50%_30%,#fff,var(--color-soft)_70%,var(--color-sky))] lg:static lg:order-2 lg:h-auto lg:border-0">
        {product.generator === "preset"
          ? <PhotoPreview product={product} variantKey={d.variantKey} className="size-full" parts={d.roles.map((r) => ({ label: r.label, name: colors.find((c) => c.slug === d.design.colors[r.key])?.name ?? "", hex: d.hex[r.key] ?? "#ccc" }))} />
          : <Preview design={d.built} colors={d.hex} showRing={showRing} label={label} className="size-full" busy={d.pending} />}
        {accessory?.image && !showRing && product.generator !== "preset" && (
          <div className="pointer-events-none relative"><figure className="absolute bottom-3 right-3 z-10 flex items-center gap-2.5 rounded-md bg-white p-1.5 shadow-pop">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbOf(accessory.image)} alt="" className="size-12 object-contain lg:size-16" />
            <figcaption className="pr-2 text-sm leading-snug text-muted max-lg:sr-only">Comes with<span className="block max-w-36 font-semibold text-navy">{accessory.label}</span></figcaption>
          </figure></div>
        )}
        <div ref={svgBox} className="hidden">{d.built && <DesignSvg design={d.built} colors={d.hex} showRing={showRing} title={label} />}</div>
      </section>

      <section aria-label="Customize" className="overflow-y-auto border-line px-5 pb-6 lg:order-1 lg:border-r">
        <div className="flex items-center justify-between gap-3 pt-5">
          <div><h1 className="text-h3">{product.name}</h1><Link href={`/product/${product.slug}`} className="inline-block py-1 text-sm text-muted underline-offset-4 hover:text-navy hover:underline">Product details</Link></div>
          {d.roles.length > 0 && <button type="button" onClick={shuffle} className="flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-2 text-sm font-semibold text-blue hover:bg-sky"><Shuffle className="size-4" aria-hidden />Shuffle colors</button>}
        </div>
        {t && (
          <Section title={t.label} value={d.design.text || "Blank"}>
            <Field id="design-text" label={t.config.max === 1 ? "Letter or number" : "What should it say?"} error={d.issue("text")} hint={t.config.help}>
              <div className="relative">
                <Input id="design-text" value={d.design.text} maxLength={t.config.max} autoComplete="off" autoCapitalize={t.config.uppercase ? "characters" : "words"} spellCheck={false} className="pr-16" aria-invalid={!!d.issue("text") || undefined} aria-describedby="design-text-note"
                  onChange={(e) => d.setText(t.config.uppercase ? e.target.value.toUpperCase() : e.target.value)} />
                <span className="tabular pointer-events-none absolute inset-y-0 right-3.5 grid place-items-center text-sm text-muted">{[...d.design.text].length}/{t.config.max}</span>
              </div>
            </Field>
            {font && (
              <fieldset className="mt-5">
                <legend className="mb-1.5 text-sm font-semibold text-navy">Font</legend>
                <div className="grid gap-2">
                  {font.config.choices.map((k) => (
                    <button key={k} type="button" aria-pressed={d.design.font === k} onClick={() => d.setFont(k)} className={cn(pill, d.design.font === k ? "border-blue bg-sky font-semibold text-navy" : "border-line hover:border-faint")}>
                      {fontOptions.find((f) => f.key === k)?.label ?? k}<span className="text-sm font-normal text-muted">{fontOptions.find((f) => f.key === k)?.note}</span>
                    </button>
                  ))}
                </div>
              </fieldset>
            )}
          </Section>
        )}
        {d.roles.length > 0 && <Section title="Colors" value={<span className="flex gap-1">{d.roles.map((r) => <Swatch key={r.key} hex={d.hex[r.key] ?? "#ccc"} />)}</span>}>
          <ColorTabs d={d} colors={colors} idPrefix="studio" />
          <p className="mt-3 text-xs leading-relaxed text-muted">Screens vary, so expect the printed shade to differ a little.</p>
        </Section>}
        {product.variants.length > 1 && (
          <Section title={variantLabel(product)} value={d.variant?.name}>
            <Choices list={product.variants.map((v) => ({ key: v.key, label: v.name, amount: v.priceDelta, unavailable: v.unavailable, image: product.images.find((x) => x.variant === v.key)?.url }))} value={d.variantKey} onPick={d.setVariantKey} />
          </Section>
        )}
        {acc && (
          <Section title={acc.label} value={accessory?.label}>
            <Choices list={acc.config.choices} value={d.design.accessory} onPick={d.setAccessory} />
          </Section>
        )}
        {lists.map((o) => (
          <Section key={o.key} title={o.label} value={o.config.choices.find((c) => c.key === d.design.choices?.[o.key])?.label}>
            <Choices list={o.config.choices} value={d.design.choices?.[o.key]} onPick={(k) => d.setChoice(o.key, k)} />
          </Section>
        ))}
        {!isCustomizable(product) && product.variants.length < 2 && product.description && <p className="whitespace-pre-line border-t border-line pt-4 text-muted">{product.description}</p>}
      </section>

      <aside aria-label="Design summary" className="flex flex-col overflow-y-auto border-line px-5 py-5 max-lg:border-t max-lg:pb-32 lg:order-3 lg:border-l">
        <h2 className="text-base">{isCustomizable(product) ? "Your design" : "Your order"}</h2>
        <dl className="mt-4 grid gap-3 text-[0.95rem]">
          {d.design.text && <div className="flex justify-between gap-4"><dt className="text-muted">{t?.label}</dt><dd className="truncate font-semibold">{d.design.text}</dd></div>}
          {font && fontLabel(d.design) && <div className="flex justify-between gap-4"><dt className="text-muted">{font.label}</dt><dd className="font-medium">{fontLabel(d.design)}</dd></div>}
          {d.roles.map((r) => {
            const c = colors.find((x) => x.slug === d.design.colors[r.key]);
            return <div key={r.key} className="flex justify-between gap-4"><dt className="text-muted">{partLabel(product, r.key)}</dt><dd className="flex items-center gap-2 font-medium">{c?.name}<Swatch hex={c?.hex ?? "#ccc"} /></dd></div>;
          })}
          {accessory && <div className="flex justify-between gap-4"><dt className="shrink-0 text-muted">{acc?.label}</dt><dd className="text-right font-medium">{accessory.label}</dd></div>}
          {lists.map((o) => <div key={o.key} className="flex justify-between gap-4"><dt className="text-muted">{o.label}</dt><dd className="text-right font-medium">{o.config.choices.find((c) => c.key === d.design.choices?.[o.key])?.label}</dd></div>)}
          {product.variants.length > 1 && <div className="flex justify-between gap-4"><dt className="text-muted">{variantLabel(product)}</dt><dd className="font-medium">{d.variant?.name}</dd></div>}
          {d.built && <div className="flex justify-between gap-4"><dt className="text-muted">Printed size</dt><dd className="tabular font-medium">{d.built.size.map((n) => Math.round(n)).join(" × ")} mm</dd></div>}
          <div className="flex justify-between gap-4"><dt className="text-muted">Production</dt><dd className="font-medium">{product.productionDays[0] === product.productionDays[1] ? product.productionDays[0] : product.productionDays.join(" to ")} days</dd></div>
        </dl>

        <div className="mt-6 border-t border-line pt-5">
          <dl className="tabular grid gap-2 text-[0.95rem]">
            {d.price.lines.map((l) => <div key={l.label} className="flex justify-between gap-4"><dt className="text-muted">{l.label}</dt><dd>{peso(l.amount)}</dd></div>)}
          </dl>
          <div className="mt-4 flex items-center justify-between"><span className="text-[0.95rem] text-muted">Quantity</span><Quantity value={quantity} max={product.maxQuantity} onChange={setQuantity} /></div>
        </div>

        <div className="mt-auto grid gap-3 pt-7">
          <div className="flex items-baseline justify-between"><span className="font-display font-bold text-navy">Total</span><span className="tabular font-display text-[1.7rem] font-extrabold leading-none text-navy" aria-live="polite">{peso(total)}</span></div>
          {blocker && <Notice tone="bad">{blocker}</Notice>}
          <Button size="lg" onClick={addToCart} disabled={!!blocker} className="max-lg:hidden">{cta}</Button>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" size="sm" onClick={saveDesign} loading={saving} disabled={!authReady && !user} title={authReady || user ? undefined : "Accounts aren't connected yet"}><Heart className="size-4" aria-hidden />Save</Button>
            {product.generator !== "preset" && <Button variant="outline" size="sm" onClick={downloadPng} disabled={!d.built}><Download className="size-4" aria-hidden />Image</Button>}
          </div>
        </div>
      </aside>

      <div className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-4 border-t border-line bg-white px-5 pb-[max(0.9rem,env(safe-area-inset-bottom))] pt-3 lg:hidden">
        <div className="min-w-0 leading-tight"><p className="text-sm text-muted">{quantity > 1 ? `${quantity} pieces` : "Total"}</p><p className="tabular font-display text-xl font-extrabold text-navy">{peso(total)}</p></div>
        <Button size="lg" className="flex-1" onClick={addToCart} disabled={!!blocker}>{cta}</Button>
      </div>
    </div>
  );
}
