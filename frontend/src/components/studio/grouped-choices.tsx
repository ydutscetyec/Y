"use client";

import { Fragment, useRef } from "react";
import { groupChoices, shortLabel } from "@/lib/catalog/design";
import { thumbOf } from "@/lib/catalog/photos";
import type { Choice } from "@/lib/catalog/types";
import { cn } from "@/lib/cn";
import { peso } from "@/lib/money";

export const extra = (c: Choice) => (c.unavailable ? "Out of stock" : c.amount ? `${c.amount > 0 ? "+" : "−"}${peso(Math.abs(c.amount))}` : c.key === "none" ? "" : "Included");
const on = "border-blue bg-sky text-navy", off = "border-line hover:border-faint";

/** A list with photos where some choices are one thing in many colors: pick the kind, then its color. */
export function GroupedChoices({ list, value, onPick }: { list: Choice[]; value: string | null | undefined; onPick: (key: string) => void }) {
  const groups = groupChoices(list), colors = useRef<HTMLDivElement>(null);
  const face = (g: (typeof groups)[number]) => g.list.find((c) => c.key === value) ?? g.list.find((c) => !c.unavailable) ?? g.list[0];
  // the colors open right under the row that was pressed; kinds with a photo sit two to a row
  const at = groups.findIndex((g) => g.list.length > 1 && g.list.some((c) => c.key === value)), open = groups[at];
  const photosBefore = groups.slice(0, at).filter((g) => face(g).image).length, next = groups[at + 1];
  const after = open && face(open).image && photosBefore % 2 === 0 && next && face(next).image ? at + 1 : at;
  const pick = (g: (typeof groups)[number]) => {
    onPick(face(g).key);
    if (g.list.length > 1) requestAnimationFrame(() => colors.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  };
  return (
    <div className="grid grid-cols-2 gap-2">
      {groups.map((g, i) => {
        const f = face(g), picked = f.key === value;
        return (
          <Fragment key={g.list[0].key}>
            <button type="button" disabled={g.list.every((c) => c.unavailable)} aria-pressed={picked} onClick={() => { if (!picked) pick(g); }}
              className={cn("rounded-md border text-left text-[0.95rem] transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-45", picked ? on : off, f.image ? "grid content-start gap-1.5 p-2" : "col-span-2 flex items-center justify-between gap-3 px-4 py-3")}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {f.image && <img src={thumbOf(f.image)} alt="" loading="lazy" className="aspect-[4/3] w-full rounded-[5px] bg-soft object-contain p-1.5" />}
              <span className={cn("leading-snug", picked && "font-semibold", f.image && "px-1")}>{g.name}</span>
              <span className={cn("tabular text-sm text-muted", f.image && "px-1 pb-0.5")}>{[g.list.length > 1 ? `${g.list.length} colors` : f.group && shortLabel(f), extra(f)].filter(Boolean).join(" · ")}</span>
            </button>
            {open && i === after && (
              <div ref={colors} className="col-span-2 rounded-md bg-soft p-3 max-lg:scroll-mb-28 max-lg:scroll-mt-[calc(44dvh+5rem)]">
                <p className="mb-2 text-sm text-muted">{open.name} color: <span className="font-semibold text-navy">{shortLabel(face(open))}</span></p>
                <div role="radiogroup" aria-label={`${open.name} color`} className="grid grid-cols-5 gap-1.5">
                  {open.list.map((c) => (
                    <button key={c.key} type="button" role="radio" aria-checked={c.key === value} aria-label={shortLabel(c)} title={c.unavailable ? `${shortLabel(c)}, out of stock` : shortLabel(c)} disabled={c.unavailable} onClick={() => onPick(c.key)}
                      className={cn("aspect-square overflow-hidden rounded-md border-2 bg-white transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-30", c.key === value ? "border-blue" : "border-transparent hover:border-faint")}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {c.image ? <img src={thumbOf(c.image)} alt="" loading="lazy" className="size-full object-contain p-0.5" /> : <span className="text-xs">{shortLabel(c)}</span>}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </Fragment>
        );
      })}
    </div>
  );
}
