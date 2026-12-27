"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useCatalog } from "@/components/layout/catalog-context";
import { Preview } from "@/components/preview/preview";
import { ColorTabs } from "@/components/studio/color-tabs";
import { useDesigner } from "@/components/studio/use-designer";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { showsRing, textOption } from "@/lib/catalog/design";
import type { Product } from "@/lib/catalog/types";
import { draft } from "@/lib/cart/store";
import { cn } from "@/lib/cn";
import { peso } from "@/lib/money";

/** The studio's own engine, trimmed to a name and colors. "Design your own" carries the result into the studio. */
export function Showcase() {
  const { products } = useCatalog();
  const list = products.filter((p) => p.isAvailable);
  const [slug, setSlug] = useState(list[0]?.slug);
  const product = list.find((p) => p.slug === slug) ?? list[0];
  if (!product) return null;
  return (
    <div>
      {list.length > 1 && (
        <div role="tablist" aria-label="Product" className="mb-6 flex flex-wrap gap-x-7 gap-y-2 border-b border-line">
          {list.map((p) => (
            <button key={p.slug} type="button" role="tab" aria-selected={p === product} onClick={() => setSlug(p.slug)}
              className={cn("-mb-px border-b-[3px] pb-3 pt-1 font-display text-[1.05rem] font-bold transition-colors duration-150", p === product ? "border-navy text-navy" : "border-transparent text-muted hover:text-navy")}>
              {p.name.replace(/^Customized /, "")}
            </button>
          ))}
        </div>
      )}
      <Editor key={product.slug} product={product} />
    </div>
  );
}

function Editor({ product }: { product: Product }) {
  const { colors } = useCatalog();
  const router = useRouter();
  const d = useDesigner(product, colors);
  const t = textOption(product);
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNear(true); io.disconnect(); } }, { rootMargin: "300px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div className="grid items-stretch gap-8 lg:grid-cols-[1.55fr_1fr] lg:gap-12">
      <div ref={box} className="relative min-h-[20rem] overflow-hidden rounded-lg bg-white sm:min-h-[27rem]">
        {near && <Preview design={d.built} colors={d.hex} showRing={showsRing(product, d.design)} label={`${product.name}: ${d.design.text}`} className="absolute inset-0" busy={d.pending} zoom={false} />}
      </div>
      <div className="flex flex-col gap-7">
        {t && (
          <Field id="showcase-text" label={t.label} hint={t.config.help} error={d.issue("text")}>
            <Input id="showcase-text" value={d.design.text} maxLength={t.config.max} autoComplete="off" spellCheck={false} aria-invalid={!!d.issue("text") || undefined}
              onChange={(e) => d.setText(t.config.uppercase ? e.target.value.toUpperCase() : e.target.value)} />
          </Field>
        )}
        <ColorTabs d={d} colors={colors} idPrefix="showcase" />
        <div className="mt-auto flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-line pt-6">
          <Button size="lg" onClick={() => { draft.save(product.slug, { design: d.design, variantKey: d.variantKey, quantity: 1 }); router.push(`/customize/${product.slug}`); }}>Design Your Own</Button>
          <p className="tabular text-muted">This one: <span className="font-semibold text-ink">{peso(d.price.unit)}</span></p>
        </div>
      </div>
    </div>
  );
}
