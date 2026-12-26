"use client";

import { Check } from "lucide-react";
import { useRef } from "react";
import { cn } from "@/lib/cn";
import type { FilamentColor } from "@/lib/catalog/types";
import { darken, isLight, lighten } from "@/lib/color";
import { columnStyle } from "@/lib/palette-grid";

/**
 * The filament colors as keycaps. The chosen one stays pressed down.
 * One tab stop, arrow keys move and select, as a radio group should.
 */
export function Palette({ colors, value, onChange, label, className }: {
  colors: FilamentColor[]; value: string | undefined; onChange: (slug: string) => void; label: string; className?: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const current = Math.max(0, colors.findIndex((c) => c.slug === value));
  const move = (from: number, step: number) => {
    for (let n = 1; n <= colors.length; n++) {
      const i = (from + step * n + colors.length * n) % colors.length;
      if (colors[i].isAvailable) {
        onChange(colors[i].slug);
        refs.current[i]?.focus();
        return;
      }
    }
  };
  return (
    <div
      role="radiogroup" aria-label={label} className={cn("grid max-w-sm gap-x-1.5 gap-y-3", className)}
      style={columnStyle(colors.length)}
      onKeyDown={(e) => {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (!step) return;
        e.preventDefault();
        move(refs.current.findIndex((r) => r === document.activeElement), step);
      }}
    >
      {colors.map((c, i) => {
        const on = c.slug === value;
        const name = c.isAvailable ? c.name : `${c.name}, out of stock`;
        return (
          <button
            key={c.slug} ref={(el) => { refs.current[i] = el; }} type="button" role="radio" aria-checked={on} aria-disabled={!c.isAvailable || undefined} aria-label={name}
            tabIndex={i === current ? 0 : -1} onClick={() => c.isAvailable && onChange(c.slug)}
            className="group/key relative mx-auto h-11 w-10 rounded-[9px] outline-offset-4 aria-disabled:cursor-not-allowed"
          >
            <span aria-hidden className="absolute inset-x-0 bottom-0 top-1 rounded-[9px]" style={{ background: darken(c.hex, 0.3) }} />
            <span
              aria-hidden
              className={cn("absolute inset-x-0 top-0 grid h-10 place-items-center rounded-[9px] transition-transform duration-150 ease-(--ease-key)", on ? "translate-y-1" : "group-hover/key:translate-y-[1px]")}
              style={{ background: darken(c.hex, 0.08), boxShadow: `inset 0 0 0 1px ${darken(c.hex, 0.16)}` }}
            >
              <span className="grid h-7.5 w-7.5 -translate-y-px place-items-center rounded-[7px]" style={{ background: lighten(c.hex, 0.05) }}>
                {on && <Check className="size-4" strokeWidth={3} style={{ color: isLight(c.hex) ? "#081b49" : "#fff" }} />}
              </span>
            </span>
            {!c.isAvailable && <span aria-hidden className="absolute inset-0 rounded-[9px] bg-white/55 bg-[linear-gradient(to_top_right,transparent_47%,#b3261e_47%,#b3261e_53%,transparent_53%)]" />}
            <span aria-hidden className="pointer-events-none absolute -top-8 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-sm bg-deep px-2 py-1 text-xs font-medium text-white opacity-0 transition-opacity duration-150 group-hover/key:opacity-100 group-focus-visible/key:opacity-100">
              {c.isAvailable ? c.name : `${c.name} (out of stock)`}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export const Swatch = ({ hex, className }: { hex: string; className?: string }) => (
  <span aria-hidden className={cn("inline-block size-4 shrink-0 rounded-[4px]", className)} style={{ background: hex, boxShadow: `inset 0 0 0 1px ${darken(hex, 0.2)}, 0 1px 0 ${darken(hex, 0.35)}` }} />
);
