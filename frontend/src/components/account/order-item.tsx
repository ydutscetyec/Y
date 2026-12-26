import { DesignSvg } from "@/components/preview/design-svg";
import { Swatch } from "@/components/studio/palette";
import { tryBuild } from "@/lib/geometry";
import { peso } from "@/lib/money";
import type { OrderSnapshot } from "@/lib/server/orders";

/** Drawn from the snapshot, with the colors as they were when the order was placed. */
export function SnapshotSvg({ s, className }: { s: OrderSnapshot; className?: string }) {
  const { design } = tryBuild({ ...s.design, scale: s.scale ?? undefined });
  if (!design) return null;
  return <DesignSvg design={design} colors={Object.fromEntries(s.colors.map((c) => [c.role, c.hex]))} showRing={s.design.accessory !== "none"} title={`${s.name} ${s.design.text}`} className={className} />;
}

export function OrderItemRow({ item, children }: { item: { snapshot: OrderSnapshot; unit_price: number; quantity: number; line_total: number }; children?: React.ReactNode }) {
  const s = item.snapshot;
  return (
    <li className="grid grid-cols-[6.5rem_1fr] gap-x-5 gap-y-3 py-5 sm:grid-cols-[11rem_1fr]">
      <div className="grid h-24 place-items-center self-start rounded-md bg-soft p-2 sm:h-32"><SnapshotSvg s={s} className="size-full" /></div>
      <div className="min-w-0">
        <div className="flex items-start justify-between gap-3">
          <div><p className="font-display font-bold text-navy">{s.name}</p><p>{s.design.text || "Blank key"}{s.variant && <span className="text-muted">, {s.variant}</span>}</p></div>
          <div className="tabular text-right"><p className="font-semibold">{peso(item.line_total)}</p><p className="text-sm text-muted">{item.quantity} × {peso(item.unit_price)}</p></div>
        </div>
        <ul className="mt-2 flex flex-wrap gap-x-3.5 gap-y-1 text-sm text-muted">
          {s.colors.map((c) => <li key={c.role} className="flex items-center gap-1.5"><Swatch hex={c.hex} className="size-3.5" />{c.label}: {c.name}</li>)}
          {s.accessory && <li>{s.accessory}</li>}
          <li className="tabular">{s.sizeMm.map((n) => Math.round(n)).join(" × ")} mm</li>
        </ul>
        {children}
      </div>
    </li>
  );
}
