import ClipperLib from "clipper-lib";
import type { Poly, Pt, Ring } from "./types";

/** Thin polygon toolkit over Clipper. Integer grid of 0.1 micron. */
const S = 10_000;
/** Matches shapely's 16 segments per quarter circle at the radii we use. */
const ARC_TOLERANCE = 0.004 * S;

type Paths = { X: number; Y: number }[][];

const toPath = (r: Ring) => r.map(([x, y]) => ({ X: Math.round(x * S), Y: Math.round(y * S) }));
const fromPath = (p: Paths[number]): Ring => p.map(({ X, Y }) => [X / S, Y / S]);

function toPaths(polys: Poly[]): Paths {
  const out: Paths = [];
  for (const p of polys) {
    const outer = toPath(p.outer);
    if (!ClipperLib.Clipper.Orientation(outer)) outer.reverse();
    out.push(outer);
    for (const h of p.holes) {
      const hole = toPath(h);
      if (ClipperLib.Clipper.Orientation(hole)) hole.reverse();
      out.push(hole);
    }
  }
  return out;
}

interface TreeNode {
  Contour(): Paths[number];
  Childs(): TreeNode[];
}

function fromTree(tree: TreeNode): Poly[] {
  const out: Poly[] = [];
  const walk = (node: TreeNode) => {
    for (const shell of node.Childs()) {
      out.push({ outer: fromPath(shell.Contour()), holes: shell.Childs().map((h) => fromPath(h.Contour())) });
      for (const hole of shell.Childs()) walk(hole);
    }
  };
  walk(tree);
  return out;
}

function run(op: number, subject: Paths, clip: Paths = []): Poly[] {
  const c = new ClipperLib.Clipper();
  c.AddPaths(subject, ClipperLib.PolyType.ptSubject, true);
  if (clip.length) c.AddPaths(clip, ClipperLib.PolyType.ptClip, true);
  const tree = new ClipperLib.PolyTree();
  const nz = ClipperLib.PolyFillType.pftNonZero;
  c.Execute(op, tree, nz, nz);
  return fromTree(tree as unknown as TreeNode);
}

export const union = (polys: Poly[]) => run(ClipperLib.ClipType.ctUnion, toPaths(polys));
export const difference = (a: Poly[], b: Poly[]) => run(ClipperLib.ClipType.ctDifference, toPaths(a), toPaths(b));

export function offset(polys: Poly[], by: number): Poly[] {
  const co = new ClipperLib.ClipperOffset(2, ARC_TOLERANCE);
  co.AddPaths(toPaths(polys), ClipperLib.JoinType.jtRound, ClipperLib.EndType.etClosedPolygon);
  const paths: Paths = [];
  co.Execute(paths, by * S);
  // drop points closer than half a micron, then rebuild the hole hierarchy
  return run(ClipperLib.ClipType.ctUnion, ClipperLib.Clipper.CleanPolygons(paths, 0.0005 * S) as Paths);
}

export function circle([cx, cy]: Pt, r: number, n = 128): Poly {
  const outer: Ring = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    outer.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return { outer, holes: [] };
}

export function rect(x0: number, y0: number, x1: number, y1: number): Poly {
  return { outer: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], holes: [] };
}

export function roundedRect(w: number, d: number, r: number, [cx, cy]: Pt = [0, 0], seg = 10): Poly {
  const outer: Ring = [];
  const corners: Pt[] = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  corners.forEach(([sx, sy], i) => {
    for (let k = 0; k <= seg; k++) {
      const a = (Math.PI / 2) * (i + k / seg);
      outer.push([cx + sx * (w / 2 - r) + r * Math.cos(a), cy + sy * (d / 2 - r) + r * Math.sin(a)]);
    }
  });
  return { outer, holes: [] };
}

export function transform(polys: Poly[], k: number, dx: number, dy: number): Poly[] {
  const f = (r: Ring): Ring => r.map(([x, y]) => [x * k + dx, y * k + dy]);
  return polys.map((p) => ({ outer: f(p.outer), holes: p.holes.map(f) }));
}

export function bounds(polys: Poly[]) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of polys)
    for (const [x, y] of p.outer) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  return { minX, minY, maxX, maxY };
}

const ringArea = (r: Ring) =>
  Math.abs(r.reduce((s, [x, y], i) => { const [u, v] = r[(i + 1) % r.length]; return s + x * v - u * y; }, 0)) / 2;

export const area = (polys: Poly[]) =>
  polys.reduce((s, p) => s + ringArea(p.outer) - p.holes.reduce((h, r) => h + ringArea(r), 0), 0);

function pointSegment(px: number, py: number, a: Pt, b: Pt): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / l)) : 0;
  return Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy);
}

const cross = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
const crosses = (a: Pt, b: Pt, c: Pt, d: Pt) =>
  cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0;

/** Shortest gap between two shapes; 0 if they touch. */
export function distance(a: Poly[], b: Poly[]): number {
  let best = Infinity;
  // seed with vertex gaps so most segment pairs are rejected on x or y alone
  for (const p of a) for (const q of b)
    for (let i = 0; i < p.outer.length; i += 3) for (let j = 0; j < q.outer.length; j += 3)
      best = Math.min(best, Math.hypot(p.outer[i][0] - q.outer[j][0], p.outer[i][1] - q.outer[j][1]));
  for (const p of a)
    for (const q of b) {
      const A = p.outer, B = q.outer;
      for (let i = 0; i < A.length; i++) {
        const a0 = A[i], a1 = A[(i + 1) % A.length];
        const right = Math.max(a0[0], a1[0]) + best;
        const low = Math.min(a0[1], a1[1]) - best, high = Math.max(a0[1], a1[1]) + best;
        for (let j = 0; j < B.length; j++) {
          const b0 = B[j], b1 = B[(j + 1) % B.length];
          if (b0[0] > right && b1[0] > right) continue;
          if ((b0[1] > high && b1[1] > high) || (b0[1] < low && b1[1] < low)) continue;
          if (crosses(a0, a1, b0, b1)) return 0;
          best = Math.min(best, pointSegment(a0[0], a0[1], b0, b1), pointSegment(b0[0], b0[1], a0, a1));
        }
      }
    }
  return best;
}

export function distanceToPoint(polys: Poly[], [x, y]: Pt): number {
  let best = Infinity;
  for (const p of polys)
    for (const r of [p.outer, ...p.holes])
      for (let i = 0; i < r.length; i++) best = Math.min(best, pointSegment(x, y, r[i], r[(i + 1) % r.length]));
  return best;
}

/** Smallest x where the horizontal line at y crosses the outline. */
export function leftEdgeAt(polys: Poly[], y: number): number | null {
  let left: number | null = null;
  for (const p of polys)
    for (let i = 0; i < p.outer.length; i++) {
      const [x0, y0] = p.outer[i], [x1, y1] = p.outer[(i + 1) % p.outer.length];
      if ((y0 - y) * (y1 - y) > 0 || y0 === y1) continue;
      const x = x0 + ((y - y0) / (y1 - y0)) * (x1 - x0);
      if (left === null || x < left) left = x;
    }
  return left;
}

/** Ramer-Douglas-Peucker on a closed ring; 0.03 mm is invisible at any zoom we offer. */
function simplify(ring: Ring, tol = 0.03): Ring {
  if (ring.length < 8) return ring;
  const keep = new Uint8Array(ring.length);
  const mid = ring.length >> 1;
  keep[0] = keep[mid] = 1;
  const stack: [number, number][] = [[0, mid], [mid, ring.length]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let far = -1, best = tol;
    for (let i = a + 1; i < b; i++) {
      const d = pointSegment(ring[i][0], ring[i][1], ring[a], ring[b % ring.length]);
      if (d > best) [best, far] = [d, i];
    }
    if (far > 0) {
      keep[far] = 1;
      stack.push([a, far], [far, b]);
    }
  }
  return ring.filter((_, i) => keep[i]);
}

/** SVG path data, Y flipped to screen space. */
export function pathData(polys: Poly[]): string {
  const f = (n: number) => String(Math.round(n * 100) / 100);
  const ring = (r: Ring) => `M${simplify(r).map(([x, y]) => `${f(x)} ${f(-y)}`).join("L")}Z`;
  return polys.map((p) => ring(p.outer) + p.holes.map(ring).join("")).join("");
}
