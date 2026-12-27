"use client";

import { Minus, Plus } from "lucide-react";
import { Link } from "@/components/ui/link";
import { useMemo } from "react";
import { useCatalog } from "@/components/layout/catalog-context";
import { ItemArt } from "@/components/shop/item-art";
import { Swatch } from "@/components/studio/palette";
import { accessoryOption, checkDesign, choiceOptions, colorOptions, fontLabel, fontOption, showsRing, variantOf } from "@/lib/catalog/design";
import { photoFor } from "@/lib/catalog/photos";
import { priceOf } from "@/lib/catalog/pricing";
import { keyOf, useCart, type CartLine } from "@/lib/cart/store";
import { hexMap } from "@/lib/color";
import { cn } from "@/lib/cn";
import { peso } from "@/lib/money";

export function Quantity({ value, max, onChange, label = "Quantity" }: { value: number; max: number; onChange: (n: number) => void; label?: string }) {
  const b = "grid size-9 place-items-center text-navy hover:bg-sky disabled:opacity-35 disabled:hover:bg-transparent";
  return (
    <div role="group" aria-label={label} className="inline-flex items-center overflow-hidden rounded-md border border-line bg-white">
      <button type="button" className={b} disabled={value <= 1} onClick={() => onChange(value - 1)} aria-label="One less"><Minus className="size-4" /></button>
      <span className="tabular w-8 text-center text-[0.95rem] font-semibold" aria-live="polite">{value}</span>
      <button type="button" className={b} disabled={value >= max} onClick={() => onChange(value + 1)} aria-label="One more"><Plus className="size-4" /></button>
    </div>
  );
}

/** Prices and checks a saved line against today's catalogue. */
export function useLine(line: CartLine) {
  const { products, colors } = useCatalog();
  return useMemo(() => {
    const product = products.find((p) => p.slug === line.productSlug);
    if (!product) return null;
    const { built, issues } = checkDesign(product, line.design, colors, line.variantKey);
    const unit = priceOf(product, line.design, line.variantKey).unit;
    return { product, built, photo: photoFor(product, line.variantKey)?.url, issues, unit, total: unit * line.quantity, hex: hexMap(line.design.colors, colors), colors };
  }, [line, products, colors]);
}

export function CartLineView({ line, compact = false, onNavigate }: { line: CartLine; compact?: boolean; onNavigate?: () => void }) {
  const { setQuantity, remove } = useCart();
  const v = useLine(line);
  const key = keyOf(line);
  if (!v)
    return (
      <li className="flex items-center justify-between gap-4 py-5 text-sm text-muted">
        This product is no longer sold.
        <button type="button" className="font-semibold text-bad hover:underline" onClick={() => remove(key)}>Remove</button>
      </li>
    );
  const { product: p } = v;
  const ring = accessoryOption(p)?.config.choices.find((c) => c.key === line.design.accessory);
  const variant = p.variants.length > 1 ? variantOf(p, line.variantKey)?.name : null;
  const parts = colorOptions(p).filter((o) => line.design.colors[o.key] && !(o.config.needsText && !line.design.text));
  return (
    <li className={cn("grid gap-x-5 gap-y-3 py-5", compact ? "grid-cols-[6.5rem_1fr]" : "grid-cols-[7rem_1fr] sm:grid-cols-[13rem_1fr]")}>
      <div className={cn("grid place-items-center self-start rounded-md bg-soft p-2", compact ? "h-24" : "h-24 sm:h-36")}>
        <ItemArt design={v.built} colors={v.hex} showRing={showsRing(p, line.design)} photo={p.generator === "preset" ? v.photo : null} title={`${p.name} ${line.design.text}`.trim()} />
      </div>
      <div className="min-w-0">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-display font-bold leading-snug text-navy">{p.name}</p>
            {line.design.text && <p className="truncate text-[0.95rem]">{line.design.text}</p>}
          </div>
          <p className="tabular shrink-0 font-semibold">{peso(v.total)}</p>
        </div>
        <ul className="mt-2 flex flex-wrap gap-x-3.5 gap-y-1 text-sm text-muted">
          {parts.map((o) => {
            const c = v.colors.find((x) => x.slug === line.design.colors[o.key]);
            return <li key={o.key} className="flex items-center gap-1.5"><Swatch hex={c?.hex ?? "#ccc"} className="size-3.5" />{o.label}: {c?.name ?? "unavailable"}</li>;
          })}
          {fontOption(p) && fontLabel(line.design) && <li>Font: {fontLabel(line.design)}</li>}
          {ring && <li>{ring.label}</li>}
          {choiceOptions(p).map((o) => { const c = o.config.choices.find((x) => x.key === line.design.choices?.[o.key]); return c && <li key={o.key}>{o.label}: {c.label}</li>; })}
          {variant && <li>{variant}</li>}
        </ul>
        {v.issues[0] && <p role="alert" className="mt-2 text-sm text-bad">{v.issues[0].message}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <Quantity value={line.quantity} max={p.maxQuantity} onChange={(n) => setQuantity(key, n)} label={`Quantity of ${p.name} ${line.design.text}`} />
          {line.quantity > 1 && <span className="tabular text-sm text-muted">{peso(v.unit)} each</span>}
          <Link href={`/customize/${p.slug}?item=${encodeURIComponent(key)}`} onClick={onNavigate} className="text-sm font-semibold text-blue underline-offset-4 hover:underline">Edit design</Link>
          <button type="button" className="text-sm font-semibold text-muted underline-offset-4 hover:text-bad hover:underline" onClick={() => remove(key)}>Remove</button>
        </div>
      </div>
    </li>
  );
}

export function useCartTotals() {
  const { products, colors } = useCatalog();
  const lines = useCart((s) => s.lines);
  return useMemo(() => {
    let total = 0, count = 0, blocked = false;
    for (const l of lines) {
      const p = products.find((x) => x.slug === l.productSlug);
      if (!p) { blocked = true; continue; }
      total += priceOf(p, l.design, l.variantKey).unit * l.quantity;
      count += l.quantity;
      if (l.quantity > p.maxQuantity || checkDesign(p, l.design, colors, l.variantKey).issues.length) blocked = true;
    }
    return { lines, total, count, blocked };
  }, [lines, products, colors]);
}
