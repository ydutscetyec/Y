"use client";

import { useState } from "react";
import { colorsFor } from "@/lib/catalog/design";
import type { FilamentColor } from "@/lib/catalog/types";
import { cn } from "@/lib/cn";
import { Palette, Swatch } from "./palette";
import type { Designer } from "./use-designer";

/** Pick a part, then press a color. Same control on the homepage and in the studio. */
export function ColorTabs({ d, colors, idPrefix }: { d: Designer; colors: FilamentColor[]; idPrefix: string }) {
  const [picked, setPicked] = useState<string | null>(null);
  const active = d.roles.find((r) => r.key === picked) ?? d.roles[0];
  if (!active) return null;
  const chosen = colors.find((c) => c.slug === d.design.colors[active.key]);
  return (
    <div>
      <div role="tablist" aria-label="Part to color" className={cn("mb-4 flex gap-1 rounded-md bg-soft p-1", d.roles.length > 4 && "flex-wrap")}>
        {d.roles.map((r) => {
          const c = colors.find((x) => x.slug === d.design.colors[r.key]);
          const on = r.key === active.key;
          return (
            <button key={r.key} type="button" role="tab" id={`${idPrefix}-tab-${r.key}`} aria-selected={on} aria-controls={`${idPrefix}-panel`} onClick={() => setPicked(r.key)}
              className={cn("flex min-w-0 flex-auto items-center justify-center gap-1.5 rounded-[5px] px-1.5 py-2 text-sm font-semibold transition-colors duration-150", on ? "bg-white text-navy shadow-[0_1px_3px_rgb(8_27_73/0.16)]" : "text-muted hover:text-navy")}>
              {c && <Swatch hex={c.hex} />}<span className="truncate">{r.label}</span>
            </button>
          );
        })}
      </div>
      <div role="tabpanel" id={`${idPrefix}-panel`} aria-labelledby={`${idPrefix}-tab-${active.key}`}>
        <Palette colors={colorsFor(active, colors)} value={d.design.colors[active.key]} onChange={(slug) => d.setColor(active.key, slug)} label={`${active.label} color`} />
        <p className="mt-3 text-sm text-muted" aria-live="polite">{active.label}: <span className="font-semibold text-ink">{chosen?.name ?? "not chosen"}</span></p>
      </div>
      {d.contrast && <p className="mt-2 text-sm text-warn" role="status">{d.contrast}</p>}
    </div>
  );
}
