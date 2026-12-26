import * as THREE from "three";
import type { Pt, Ring, Solid } from "@/lib/geometry/types";

/** Edge softness of a 0.4 mm nozzle. Visual only: the STL keeps sharp edges. */
const SOFT = 0.22;
const CREASE = Math.cos((38 * Math.PI) / 180);

class Builder {
  pos: number[] = [];
  nor: number[] = [];
  tri(a: number[], b: number[], c: number[], na: number[], nb = na, nc = na) {
    this.pos.push(...a, ...b, ...c);
    this.nor.push(...na, ...nb, ...nc);
  }
  done() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.computeBoundingSphere();
    return g;
  }
}

const signedArea = (r: Ring) => r.reduce((s, [x, y], i) => { const [u, v] = r[(i + 1) % r.length]; return s + x * v - u * y; }, 0) / 2;
const oriented = (r: Ring, ccw: boolean): Ring => (signedArea(r) > 0 === ccw ? r : [...r].reverse());

/** Outward normals per edge, plus the inset direction per vertex. Material is on the left of each edge. */
function frame(ring: Ring) {
  const n = ring.length;
  const edge: Pt[] = ring.map(([x, y], i) => {
    const [u, v] = ring[(i + 1) % n];
    const l = Math.hypot(u - x, v - y) || 1;
    return [(v - y) / l, -(u - x) / l];
  });
  const inset: Pt[] = edge.map(([bx, by], i) => {
    const [ax, ay] = edge[(i + n - 1) % n];
    const k = Math.min(1 / (1 + ax * bx + ay * by || 1e-3), 1.6);
    return [-(ax + bx) * k, -(ay + by) * k];
  });
  /** start and end normals of edge i, shared with the neighbour unless the corner is sharp */
  const smooth = (i: number): [Pt, Pt] => {
    const e = edge[i];
    const blend = (o: Pt): Pt => {
      if (e[0] * o[0] + e[1] * o[1] < CREASE) return e;
      const x = e[0] + o[0], y = e[1] + o[1], l = Math.hypot(x, y) || 1;
      return [x / l, y / l];
    };
    return [blend(edge[(i + n - 1) % n]), blend(edge[(i + 1) % n])];
  };
  return { inset, smooth };
}

const shift = (r: Ring, d: Pt[], k: number): Ring => r.map(([x, y], i) => [x + d[i][0] * k, y + d[i][1] * k]);

function band(b: Builder, low: Ring, z0: number, high: Ring, z1: number, smooth: (i: number) => [Pt, Pt], tilt: number) {
  const c = Math.sqrt(1 - tilt * tilt);
  for (let i = 0; i < low.length; i++) {
    const j = (i + 1) % low.length;
    const [s, e] = smooth(i);
    const ns = [s[0] * c, s[1] * c, tilt], ne = [e[0] * c, e[1] * c, tilt];
    const p0 = [...low[i], z0], p1 = [...low[j], z0], q0 = [...high[i], z1], q1 = [...high[j], z1];
    b.tri(p0, p1, q1, ns, ne, ne);
    b.tri(p0, q1, q0, ns, ne, ns);
  }
}

function cap(b: Builder, outer: Ring, holes: Ring[], z: number, up: boolean) {
  const v = (r: Ring) => r.map(([x, y]) => new THREE.Vector2(x, y));
  const all = [outer, ...holes].flat();
  const n = [0, 0, up ? 1 : -1];
  for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(v(outer), holes.map(v))) {
    const [p, q, r] = [all[i], all[j], all[k]].map(([x, y]) => [x, y, z]);
    const ccw = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]) > 0;
    if (ccw === up) b.tri(p, q, r, n);
    else b.tri(p, r, q, n);
  }
}

function extrude(b: Builder, s: Extract<Solid, { kind: "extrude" }>) {
  const soft = Math.min(SOFT, (s.z1 - s.z0) * 0.4);
  const top = s.soft === "top" || s.soft === "both" ? soft : 0;
  const bottom = s.soft === "bottom" || s.soft === "both" ? soft : 0;
  for (const p of s.polys) {
    const rings = [oriented(p.outer, true), ...p.holes.map((h) => oriented(h, false))];
    const lo: Ring[] = [], hi: Ring[] = [];
    for (const r of rings) {
      const { inset, smooth } = frame(r);
      const hiR = top ? shift(r, inset, top) : r, loR = bottom ? shift(r, inset, bottom) : r;
      if (bottom) band(b, loR, s.z0, r, s.z0 + bottom, smooth, -Math.SQRT1_2);
      band(b, r, s.z0 + bottom, r, s.z1 - top, smooth, 0);
      if (top) band(b, r, s.z1 - top, hiR, s.z1, smooth, Math.SQRT1_2);
      lo.push(loR);
      hi.push(hiR);
    }
    cap(b, lo[0], lo.slice(1), s.z0, false);
    cap(b, hi[0], hi.slice(1), s.z1, true);
  }
}

function roundedRing(w: number, r: number, [cx, cy]: Pt, seg = 10): Ring {
  const out: Ring = [];
  const corners: Pt[] = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  corners.forEach(([sx, sy], i) => {
    for (let k = 0; k <= seg; k++) {
      const a = (Math.PI / 2) * (i + k / seg);
      out.push([cx + sx * (w / 2 - r) + r * Math.cos(a), cy + sy * (w / 2 - r) + r * Math.sin(a)]);
    }
  });
  return out;
}

function loft(b: Builder, s: Extract<Solid, { kind: "loft" }>) {
  const soft = SOFT * 2;
  const at = (w: number, r: number) => roundedRing(w, r, s.at);
  const k = s.topWidth / s.width;
  const low = at(s.width, s.radius), high = at(s.topWidth, s.radius * k);
  const { inset, smooth } = frame(low);
  const slope = (s.width - s.topWidth) / 2 / (s.z1 - s.z0);
  const rim = shift(high, inset, soft);
  band(b, low, s.z0, high, s.z1 - soft, smooth, slope / Math.hypot(1, slope));
  band(b, high, s.z1 - soft, rim, s.z1, smooth, Math.SQRT1_2);
  cap(b, low, [], s.z0, false);
  cap(b, rim, [], s.z1, true);
}

export function toGeometry(solids: Solid[]): THREE.BufferGeometry {
  const b = new Builder();
  for (const s of solids) (s.kind === "extrude" ? extrude(b, s as never) : loft(b, s as never));
  return b.done();
}
