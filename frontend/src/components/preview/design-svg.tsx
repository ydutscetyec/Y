import { useId } from "react";
import { darken, isLight, lighten } from "@/lib/color";
import { P as params } from "@/lib/geometry/font";
import type { BuiltDesign, HardwareRole, Role } from "@/lib/geometry/types";

interface Props {
  design: BuiltDesign;
  colors: Partial<Record<Role, string>>;
  showRing?: boolean;
  title?: string;
  className?: string;
  pad?: number;
}

/**
 * The 2D view: the production outlines drawn from above, with a drawn edge for thickness.
 * Has no browser dependencies, so cart lines, orders and product cards render on the server.
 */
export function DesignSvg({ design, colors, showRing = false, title, className, pad = 5 }: Props) {
  const id = useId();
  const { bounds: b, ring } = design;
  const r = params.ring.outer_r - params.ring.wire_r;
  const [dx, dy] = ring.dir;
  const c = [ring.hole[0] + dx * r, -(ring.hole[1] + dy * r)];
  const box = { x0: b.minX, y0: -b.maxY, x1: b.maxX, y1: -b.minY + 3 };
  if (showRing) {
    box.x0 = Math.min(box.x0, c[0] - r - 1.5);
    box.y0 = Math.min(box.y0, c[1] - r - 1.5);
    box.x1 = Math.max(box.x1, c[0] + r + 1.5);
    box.y1 = Math.max(box.y1, c[1] + r + 1.5);
  }
  const color = (role: Role | HardwareRole) => (role in colors ? colors[role as Role]! : "#c4cbd8");

  // the stretch of ring that crosses in front of the rim, drawn over the part
  const span = 2 * Math.asin(Math.min(0.95, (ring.rim + 1.4) / (2 * r)));
  const a0 = Math.atan2(dy, -dx);
  const at = (a: number) => `${(c[0] + r * Math.cos(a)).toFixed(2)} ${(c[1] + r * Math.sin(a)).toFixed(2)}`;
  const arc = `M${at(a0)}A${r} ${r} 0 0 1 ${at(a0 + span)}`;
  const wire = (d: React.SVGProps<SVGPathElement>) => (
    <>
      <path {...d} fill="none" stroke="#7f8896" strokeWidth={2.1} />
      <path {...d} fill="none" stroke="#dfe3ea" strokeWidth={0.75} transform="translate(-0.25 -0.35)" />
    </>
  );

  return (
    <svg viewBox={`${box.x0 - pad} ${box.y0 - pad} ${box.x1 - box.x0 + pad * 2} ${box.y1 - box.y0 + pad * 2}`} className={className} role={title ? "img" : undefined} aria-hidden={title ? undefined : true} xmlns="http://www.w3.org/2000/svg">
      {title && <title>{title}</title>}
      {showRing && wire({ d: `M${at(0)}A${r} ${r} 0 1 1 ${at(Math.PI)}A${r} ${r} 0 1 1 ${at(0)}Z` })}
      {design.flat.map((l, i) => {
        const base = color(l.role);
        const face = l.tone === "recess" ? darken(base, 0.42) : l.tone === "skirt" ? darken(base, 0.14) : base;
        const edge = darken(base, isLight(base) ? 0.24 : 0.36);
        const key = `${id}-${i}`;
        return (
          <g key={i}>
            <defs><path id={key} d={l.d} fillRule="evenodd" clipRule="evenodd" /></defs>
            {l.lift > 0 && [1, 0.66, 0.33].map((k) => <use key={k} href={`#${key}`} y={l.lift * k * 0.62} fill={edge} />)}
            <use href={`#${key}`} fill={face} stroke={l.tone === "recess" ? "none" : lighten(face, 0.28)} strokeWidth={0.22} />
          </g>
        );
      })}
      {showRing && wire({ d: arc })}
    </svg>
  );
}
