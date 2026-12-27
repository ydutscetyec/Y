"use client";

import { thumbOf } from "@/lib/catalog/photos";
import { useState } from "react";
import { cn } from "@/lib/cn";

/* eslint-disable @next/next/no-img-element -- these come from the shop's own storage, already sized for the web */
/** The shop's own photos: one large, the rest to press. */
export function ProductGallery({ images, name }: { images: { url: string; alt: string }[]; name: string }) {
  const [at, setAt] = useState(0);
  const shown = images[at] ?? images[0];
  return (
    <div>
      <img key={shown.url} src={shown.url} alt={shown.alt || name} className="aspect-[4/3] w-full animate-[fade_200ms] rounded-lg bg-soft object-contain" />
      {images.length > 1 && (
        <ul className="mt-4 grid grid-cols-5 gap-3 sm:grid-cols-6">
          {images.map((m, i) => (
            <li key={m.url}><button type="button" onClick={() => setAt(i)} aria-label={m.alt || `Photo ${i + 1}`} aria-pressed={i === at} className={cn("block aspect-square w-full overflow-hidden rounded-md border-2 transition-colors duration-150", i === at ? "border-blue" : "border-transparent hover:border-line")}>
              <img src={thumbOf(m.url)} alt="" loading="lazy" className="size-full object-cover" />
            </button></li>
          ))}
        </ul>
      )}
    </div>
  );
}
