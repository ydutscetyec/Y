import { DRAWN_RING, fontLabel } from "@/lib/catalog/design";
import { ItemArt } from "@/components/shop/item-art";
import { Swatch } from "@/components/studio/palette";
import { tryBuild } from "@/lib/geometry";
import { peso } from "@/lib/money";
import type { OrderSnapshot } from "@/lib/server/orders";

/** From the snapshot, with the colors or photo as they were when the order was placed. */
export function SnapshotArt({ s }: { s: OrderSnapshot }) {
  const { design } = tryBuild({ ...s.design, scale: s.scale ?? undefined });
  return <ItemArt design={design} colors={Object.fromEntries(s.colors.map((c) => [c.role, c.hex]))} showRing={s.design.accessory === DRAWN_RING} photo={s.photo} title={`${s.name} ${s.design.text}`.trim()} />;
}

/** "Mika, Large" for a name, "With a face" for a product without one. */
export const itemDetail = (s: OrderSnapshot) => [s.design.text || (s.generator === "preset" ? "" : "Blank key"), s.variant].filter(Boolean).join(", ");

export function OrderItemRow({ item, children }: { item: { snapshot: OrderSnapshot; unit_price: number; quantity: number; line_total: number }; children?: React.ReactNode }) {
  const s = item.snapshot;
  return (
    <li className="grid grid-cols-[6.5rem_1fr] gap-x-5 gap-y-3 py-5 sm:grid-cols-[11rem_1fr]">
      <div className="grid h-24 place-items-center self-start rounded-md bg-soft p-2 sm:h-32"><SnapshotArt s={s} /></div>
      <div className="min-w-0">
        <div className="flex items-start justify-between gap-3">
          <div><p className="font-display font-bold text-navy">{s.name}</p><p>{itemDetail(s)}</p></div>
          <div className="tabular text-right"><p className="font-semibold">{peso(item.line_total)}</p><p className="text-sm text-muted">{item.quantity} × {peso(item.unit_price)}</p></div>
        </div>
        <ul className="mt-2 flex flex-wrap gap-x-3.5 gap-y-1 text-sm text-muted">
          {s.colors.map((c) => <li key={c.role} className="flex items-center gap-1.5"><Swatch hex={c.hex} className="size-3.5" />{c.label}: {c.name}</li>)}
          {fontLabel(s.design) && <li>Font: {fontLabel(s.design)}</li>}
          {s.accessory && <li>{s.accessory}</li>}
          {s.choices?.map((c) => <li key={c.label}>{c.label}: {c.name}</li>)}
          {s.sizeMm && <li className="tabular">{s.sizeMm.map((n) => Math.round(n)).join(" × ")} mm</li>}
        </ul>
        {children}
      </div>
    </li>
  );
}
