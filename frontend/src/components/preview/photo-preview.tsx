"use client";

import { ImageOff } from "lucide-react";
import { useState } from "react";
import { Swatch } from "@/components/studio/palette";
import { photoFor, photosOf, thumbOf } from "@/lib/catalog/photos";
import type { Product } from "@/lib/catalog/types";
import { cn } from "@/lib/cn";

/** The studio's picture for a product sold from photos. Choosing a version shows that version's photo. */
export function PhotoPreview({ product, variantKey, parts, className }: { product: Product; variantKey: string | null; parts: { label: string; name: string; hex: string }[]; className?: string }) {
  const photos = photosOf(product);
  // a thumbnail pick lasts until another version is chosen
  const [picked, setPicked] = useState<{ url: string; variant: string | null } | null>(null);
  const shown = photos.find((p) => picked?.variant === variantKey && p.url === picked.url) ?? photoFor(product, variantKey);
  return (
    <div className={cn("relative flex flex-col", className)}>
      <div className="grid min-h-0 flex-1 place-items-center p-4 lg:p-8">
        {shown
          // eslint-disable-next-line @next/next/no-img-element
          ? <img key={shown.url} src={shown.url} alt={shown.alt || product.name} className="size-full min-h-0 animate-[fade_200ms] rounded-lg object-contain" />
          : <p className="grid justify-items-center gap-2 text-muted"><ImageOff className="size-8 text-faint" aria-hidden />No photo yet</p>}
      </div>
      {photos.length > 1 && (
        <ul className="flex shrink-0 justify-center gap-2 overflow-x-auto px-4 pb-2">
          {photos.map((p, i) => (
            <li key={p.url}><button type="button" aria-label={p.alt || `Photo ${i + 1}`} aria-pressed={p.url === shown?.url} onClick={() => setPicked({ url: p.url, variant: variantKey })} className="block size-12 overflow-hidden rounded-md border-2 border-transparent bg-white aria-pressed:border-blue lg:size-15">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumbOf(p.url)} alt="" loading="lazy" className="size-full object-cover" />
            </button></li>
          ))}
        </ul>
      )}
      {parts.length > 0 && (
        <div className="shrink-0 px-4 pb-3 text-center text-xs text-muted">
          <ul className="flex flex-wrap justify-center gap-x-3 gap-y-1">{parts.map((c) => <li key={c.label} className="flex items-center gap-1.5"><Swatch hex={c.hex} className="size-3.5" />{c.label}: <b className="font-semibold text-ink">{c.name}</b></li>)}</ul>
          <p className="mt-1 max-lg:hidden">The photo shows our sample. Yours is printed in the colors you choose.</p>
        </div>
      )}
    </div>
  );
}
