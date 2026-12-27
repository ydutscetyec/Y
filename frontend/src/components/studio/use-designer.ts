"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { checkDesign, contrastNote, defaultDesign, variantOf, visibleColorOptions } from "@/lib/catalog/design";
import { priceOf } from "@/lib/catalog/pricing";
import type { FilamentColor, Product } from "@/lib/catalog/types";
import { hexMap } from "@/lib/color";
import type { DesignConfig } from "@/lib/geometry/types";

/**
 * One design object drives the 2D view, the 3D view, the price and the cart line.
 * Typing stays instant: the shape is rebuilt from a deferred copy of the text.
 */
export function useDesigner(product: Product, colors: FilamentColor[], start?: { design: DesignConfig; variantKey: string | null }) {
  const [design, setDesign] = useState<DesignConfig>(() => start?.design ?? defaultDesign(product));
  const [variantKey, setVariantKey] = useState<string | null>(start?.variantKey ?? variantOf(product)?.key ?? null);
  const deferredText = useDeferredValue(design.text);
  const slow = useMemo(() => ({ ...design, text: deferredText }), [design, deferredText]);
  const checked = useMemo(() => checkDesign(product, slow, colors, variantKey), [product, slow, colors, variantKey]);
  const roles = visibleColorOptions(product, design);
  return {
    design,
    setDesign,
    variantKey,
    setVariantKey,
    variant: variantOf(product, variantKey),
    setText: (text: string) => setDesign((d) => ({ ...d, text })),
    setColor: (role: string, slug: string) => setDesign((d) => ({ ...d, colors: { ...d.colors, [role]: slug } })),
    setAccessory: (accessory: string) => setDesign((d) => ({ ...d, accessory })),
    setChoice: (list: string, choice: string) => setDesign((d) => ({ ...d, choices: { ...d.choices, [list]: choice } })),
    setFont: (font: string) => setDesign((d) => ({ ...d, font })),
    built: checked.built,
    issues: checked.issues,
    issue: (field: string) => checked.issues.find((i) => i.field === field)?.message ?? null,
    clean: checked.design,
    pending: deferredText !== design.text,
    roles,
    hex: useMemo(() => hexMap(design.colors, colors), [design.colors, colors]),
    price: useMemo(() => priceOf(product, slow, variantKey), [product, slow, variantKey]),
    contrast: contrastNote(product, slow, colors),
  };
}
export type Designer = ReturnType<typeof useDesigner>;
