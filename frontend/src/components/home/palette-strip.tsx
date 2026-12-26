import type { FilamentColor } from "@/lib/catalog/types";
import { darken, lighten } from "@/lib/color";
import { cn } from "@/lib/cn";
import { columnStyle } from "@/lib/palette-grid";

/** The filament colors as a small keyboard. Decorative; the studio has the real control.
 *
 * Every color is drawn. It used to stop at fifteen, which was fine while the shop had
 * exactly fifteen and silently dropped the sixteenth the day anyone added one. */
export function Palette15({ colors, className, size = 30 }: { colors: FilamentColor[]; className?: string; size?: number }) {
  return (
    <div aria-hidden className={cn("grid justify-items-center", className)} style={columnStyle(colors.length)}>
      {colors.map((c) => (
        <span key={c.slug} className="block rounded-[8px]" style={{ width: size, height: size + 3, background: darken(c.hex, 0.28) }}>
          <span className="grid place-items-center rounded-[8px]" style={{ height: size, background: darken(c.hex, 0.08) }}>
            <span className="block rounded-[6px]" style={{ width: size - 9, height: size - 9, background: lighten(c.hex, 0.05) }} />
          </span>
        </span>
      ))}
    </div>
  );
}
