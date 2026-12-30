/* The shop's own roll-on holder generator, from roll-on-holder-handoff.zip. Changed here:
   - the crush ribs start at 0 instead of 30 degrees. The body prints lying on its back, and a rib
     straight under the name would start in mid-air;
   - DETAIL sets how finely curves are cut, so a lighter copy can be drawn in the browser.
   scripts/build_holder.cjs runs it with the sizes in backend/app/geometry/params.json. */
/* Geometry for the roll-on holder. Units are mm, z is up, the name is on the -y face.
   Needs globals: THREE (triangulation), ClipperLib (2D union/offset). */

function Mesh() { this.v = []; this.t = []; this.map = new Map(); }
Mesh.prototype.vi = function (p) {
  const k = Math.round(p[0] * 1e4) + ',' + Math.round(p[1] * 1e4) + ',' + Math.round(p[2] * 1e4);
  let i = this.map.get(k);
  if (i === undefined) { i = this.v.length; this.v.push([p[0], p[1], p[2]]); this.map.set(k, i); }
  return i;
};
Mesh.prototype.tri = function (a, b, c) {
  const i = this.vi(a), j = this.vi(b), k = this.vi(c);
  if (i !== j && j !== k && i !== k) this.t.push([i, j, k]);
};
Mesh.prototype.quad = function (a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); };

/* Flat polygon (with holes) facing `n`, one of +x -x +y -y +z -z. */
const BASIS = {
  '+z': p => [p[0], p[1]], '-z': p => [p[0], -p[1]],
  '+x': p => [p[1], p[2]], '-x': p => [-p[1], p[2]],
  '-y': p => [p[0], p[2]], '+y': p => [-p[0], p[2]]
};
Mesh.prototype.poly = function (outer, holes, n) {
  const f = BASIS[n], to2 = p => { const q = f(p); return new THREE.Vector2(q[0], q[1]); };
  const c2 = outer.map(to2), h2 = holes.map(h => h.map(to2));
  const all = outer.concat(...holes), all2 = c2.concat(...h2);
  const faces = THREE.ShapeUtils.triangulateShape(c2, h2);
  let sum = 0;
  for (const [a, b, c] of faces) {
    const A = all2[a], B = all2[b], C = all2[c];
    sum += (B.x - A.x) * (C.y - A.y) - (C.x - A.x) * (B.y - A.y);
  }
  for (const [a, b, c] of faces) sum >= 0 ? this.tri(all[a], all[b], all[c]) : this.tri(all[a], all[c], all[b]);
};
/* Wall between two rings of equal length, both counter-clockwise seen from above. */
Mesh.prototype.stitch = function (lo, hi, outward, skip) {
  const n = lo.length;
  for (let j = 0; j < n; j++) {
    if (j === skip) continue;
    const k = (j + 1) % n;
    if (outward) this.quad(lo[j], lo[k], hi[k], hi[j]);
    else this.quad(hi[j], hi[k], lo[k], lo[j]);
  }
};

function badEdges(m) {
  const count = new Map();
  for (const [a, b, c] of m.t) for (const [i, j] of [[a, b], [b, c], [c, a]]) {
    const k = i + '_' + j; count.set(k, (count.get(k) || 0) + 1);
  }
  let bad = 0;
  for (const [k, c] of count) {
    const [i, j] = k.split('_');
    if (c !== 1 || count.get(j + '_' + i) !== 1) bad++;
  }
  return bad;
}
function volume(m) {
  let s = 0;
  for (const [a, b, c] of m.t) {
    const A = m.v[a], B = m.v[b], C = m.v[c];
    s += A[0] * (B[1] * C[2] - B[2] * C[1]) - A[1] * (B[0] * C[2] - B[2] * C[0]) + A[2] * (B[0] * C[1] - B[1] * C[0]);
  }
  return s / 6;
}

const DEFAULTS = {
  bottleD: 22, bottleH: 91, capD: 21, capH: 18,
  clearance: 0.3, grip: 0.15, wall: 2, floor: 2, top: 2.5, corner: 1.5, capLen: 32, design: 'tab'
};
/* The heart design: rounder corners and a thicker cap top that holds the heart's peg. */
const HEART_CAP = { top: 6.5, corner: 4, fillet: 1.5 };
/* Heart outline: two round lobes (radius R at x = +-c, z = zc) over a flat base of half-width b. */
const HEART = { R: 7.25, c: 5.15, zc: 9.9, tip: -1.5, tipR: 5, T: 12, soft: 4, hole: 2.3, lift: 0.9, dimple: 2.8, sink: 2.5, bulge: 0.07, pegW: 7, pegT: 6, pegL: 5, pin: 1, pinDeep: 3, gap: 0.15 };
const LUG = { T: 6, R: 4.5, a: 3.4, hole: 2.4 };
const RIBS = 6, DETAIL = { seg: 144, edge: 72, rows: 22 };

function dims(p) {
  const W = Math.max(p.bottleD, p.capD) + 2 * p.clearance + 2 * p.wall;
  const heart = p.design === 'heart';
  const top = heart ? HEART_CAP.top : p.top, rc = heart ? HEART_CAP.corner : p.corner;
  const total = p.floor + p.bottleH + 0.5 + top;
  const minCap = Math.max(p.capH + 0.3 + top + 3, 2 * LUG.R + 2);
  const maxCap = Math.max(minCap, total - p.floor - 20);
  const capLen = Math.min(Math.max(p.capLen, minCap), maxCap);
  return { W, h: W / 2, total, capLen, bodyH: total - capLen, top, rc };
}

/* Rounded square, counter-clockwise from above, starting at the +x +y corner. */
function outline(h, r, z) {
  const pts = [], n = 8;
  const centres = [[h - r, h - r], [-h + r, h - r], [-h + r, -h + r], [h - r, -h + r]];
  centres.forEach(([cx, cy], q) => {
    for (let i = 0; i <= n; i++) {
      const a = (q + i / n) * Math.PI / 2;
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a), z]);
    }
  });
  return pts;
}
/* Cavity cross-section. ribDepth > 0 adds crush ribs that press on the bottle. */
function bore(r, z, ribDepth) {
  const pts = [];
  for (let i = 0; i < DETAIL.seg; i++) {
    const a = i / DETAIL.seg * Math.PI * 2;
    let rr = r;
    if (ribDepth > 0) {
      const step = Math.PI * 2 / RIBS;
      let d = (a % step + step) % step;
      d = Math.min(d, step - d) * r;                  // arc distance to nearest rib
      const bump = d < 0.45 ? 1 : d < 1.3 ? 0.5 + 0.5 * Math.cos((d - 0.45) / 0.85 * Math.PI) : 0;
      rr = r - ribDepth * bump;
    }
    pts.push([rr * Math.cos(a), rr * Math.sin(a), z]);
  }
  return pts;
}

function buildBody(p) {
  const d = dims(p), m = new Mesh(), H = d.bodyH, h = d.h, rc = d.rc;
  const o0 = outline(h - 0.6, Math.max(rc - 0.6, 0.3), 0), o1 = outline(h, rc, 0.6);
  const o2 = outline(h, rc, H - 0.4), o3 = outline(h - 0.4, Math.max(rc - 0.4, 0.3), H);
  m.stitch(o0, o1, true); m.stitch(o1, o2, true); m.stitch(o2, o3, true);
  m.poly(o0, [], '-z');
  const r = p.bottleD / 2 + p.clearance, rib = p.clearance + p.grip;
  const c0 = bore(r, p.floor, rib), c1 = bore(r, H - 2, rib), c2 = bore(r + 0.6, H, 0);
  m.stitch(c0, c1, false); m.stitch(c1, c2, false);
  m.poly(c0, [], '+z');
  m.poly(o3, [c2], '+z');
  return m;
}

/* The cap with its key-ring tab built in, in assembled position (z = 0 at the seam). */
function buildCap(p) {
  if (p.design === 'heart') return buildHeartCap(p);
  const d = dims(p), m = new Mesh(), H = d.capLen, h = d.h, rc = d.rc;
  const { T, R, a, hole } = LUG;
  const o0 = outline(h - 0.4, Math.max(rc - 0.4, 0.3), 0), o1 = outline(h, rc, 0.4), o2 = outline(h, rc, H);
  const left = 17;                       // index of the straight -x edge (corner 2 end -> corner 3 start)
  m.stitch(o0, o1, true);
  m.stitch(o1, o2, true, left);

  const z0 = H - 2 * R, yb = h - rc, t = T / 2;
  // -x face, notched where the tab joins
  m.poly([[-h, yb, 0.4], [-h, yb, H], [-h, t, H], [-h, t, z0], [-h, -t, z0], [-h, -t, H], [-h, -yb, H], [-h, -yb, 0.4]], [], '-x');
  // tab profile in x/z, counter-clockwise seen from the front
  const prof = [[-h, H], [-h - a - R, H]];
  for (let i = 0; i <= 12; i++) {
    const ang = Math.PI + i / 12 * Math.PI / 2;
    prof.push([-h - a + R * Math.cos(ang), H - R + R * Math.sin(ang)]);
  }
  prof.push([-h, z0]);
  const ring = [];
  for (let i = 0; i < 40; i++) {
    const ang = -i / 40 * Math.PI * 2;    // clockwise = hole
    ring.push([-h - a + hole * Math.cos(ang), H - R + hole * Math.sin(ang)]);
  }
  const at = y => q => [q[0], y, q[1]];
  m.poly(prof.map(at(-t)), [ring.map(at(-t))], '-y');
  m.poly(prof.map(at(t)), [ring.map(at(t))], '+y');
  const wall = (P, Q) => m.quad(at(-t)(P), at(t)(P), at(t)(Q), at(-t)(Q));
  for (let i = 1; i < prof.length - 1; i++) wall(prof[i], prof[i + 1]);
  for (let i = 0; i < ring.length; i++) wall(ring[i], ring[(i + 1) % ring.length]);
  // top face, including the top of the tab
  const top = [];
  o2.forEach((pt, j) => {
    top.push(pt);
    if (j === left) top.push([-h, t, H], [-h - a - R, t, H], [-h - a - R, -t, H], [-h, -t, H]);
  });
  m.poly(top, [], '+z');

  addCavity(m, p, H - d.top, o0);
  return m;
}

/* Stepped cavity: loose around the glass shoulder, ribbed around the bottle cap. */
function addCavity(m, p, ceil, mouth) {
  const rg = Math.max(p.bottleD, p.capD) / 2 + p.clearance + 0.1, rcap = p.capD / 2 + p.clearance;  // the bottle cap has to pass the lower part
  const step = ceil - p.capH - 0.3;
  const k0 = bore(rg + 0.6, 0, 0), k1 = bore(rg, 1.2, 0), k2 = bore(rg, step, 0);
  const k3 = bore(rcap, step + 1.2, p.clearance + p.grip), k4 = bore(rcap, ceil, p.clearance + p.grip);
  m.stitch(k0, k1, false); m.stitch(k1, k2, false); m.stitch(k2, k3, false); m.stitch(k3, k4, false);
  m.poly(k4, [], '-z');
  m.poly(mouth, [k0], '-z');
}

/* Smooth cap with a rounded top edge and a socket for the heart. */
function buildHeartCap(p) {
  const d = dims(p), m = new Mesh(), H = d.capLen, h = d.h, rc = d.rc, F = HEART_CAP.fillet;
  const o0 = outline(h - 0.4, rc - 0.4, 0);
  const rings = [o0, outline(h, rc, 0.4)];
  for (let i = 0; i <= 6; i++) {
    const a = i / 6 * Math.PI / 2, inset = F * (1 - Math.cos(a));
    rings.push(outline(h - inset, rc - inset, H - F + F * Math.sin(a)));
  }
  for (let i = 1; i < rings.length; i++) m.stitch(rings[i - 1], rings[i], true);
  const x = HEART.pegW / 2 + HEART.gap, y1 = HEART.pegT / 2 + HEART.gap, y0 = -y1;
  const rect = z => [[-x, y0, z], [x, y0, z], [x, y1, z], [-x, y1, z]];
  const floor = H - HEART.pegL - 0.4;
  m.poly(rings[rings.length - 1], [rect(H)], '+z');
  m.stitch(rect(floor), rect(H), false);
  m.poly(rect(floor), [], '+z');
  addCavity(m, p, H - d.top, o0);
  return m;
}

/* The heart is a smooth pillow: at every point of its front view it has a half-thickness,
   falling to zero in a round edge. x is sideways, z is up from the top of the cap. */
function lobeDepth(x, z) {            // right lobe: the envelope of balls running from the tip to the lobe centre
  const { c, zc, R, tip, tipR } = HEART;
  const vz = zc - tip, dr = R - tipR, wz = z - tip;
  const t = Math.max(0, Math.min(1, (tipR * dr + x * c + wz * vz) / (c * c + vz * vz - dr * dr)));
  const r = tipR + t * dr;
  return Math.sqrt(Math.max(0, r * r - (x - t * c) ** 2 - (wz - t * vz) ** 2));
}
function heartDepth(x, z) {
  const { T, R, soft, hole, lift, dimple, sink, c, zc } = HEART;
  let h = Math.pow(lobeDepth(x, z) ** soft + lobeDepth(-x, z) ** soft, 1 / soft) * (T / 2 / R);
  const d = Math.hypot(x + c, z - zc - lift) - hole;        // round the faces down into the ring hole
  if (d < dimple) h -= sink * (1 - Math.max(d, 0) / dimple) ** 2;
  return h;
}

/* Triangles covering the front view, counter-clockwise seen from the front. */
function heartSheet() {
  const { R, c, zc, tip, tipR, pegW } = HEART;
  const side = Math.atan2(c, zc - tip) + Math.asin((R - tipR) / Math.hypot(c, zc - tip));   // lean of the lower sides
  const zn = zc + Math.sqrt(R * R - c * c), from = Math.atan2(zn - zc, -c), to = -side;
  const xb = c + (R - zc * Math.sin(side)) / Math.cos(side);
  const corner = [c + R * Math.cos(to), zc + R * Math.sin(to)];
  const arc = R * (from - to), line = Math.hypot(corner[0] - xb, corner[1]), N = DETAIL.edge, J = DETAIL.rows;
  const edge = [];
  for (let i = 0; i <= N; i++) {
    const s = (arc + line) * i / N;
    if (s <= arc) { const a = from - s / R; edge.push([c + R * Math.cos(a), zc + R * Math.sin(a), s]); }
    else { const k = (s - arc) / line; edge.push([corner[0] + (xb - corner[0]) * k, corner[1] * (1 - k), s]); }
  }
  edge[0] = [0, zn, 0]; edge[N] = [xb, 0, arc + line];
  const peg = pegW / 2 / xb, G = [peg];                      // steps from the middle to the edge, finest at the edge
  for (let j = 0; j <= J; j++) { const g = Math.sin(j / J * Math.PI / 2); if (Math.abs(g - peg) > 0.015) G.push(g); }
  G.sort((a, b) => a - b);
  const P = [], R_ = [], flat = [], seen = new Map();
  const add = (x, z, rim) => {
    const key = Math.round(x * 1e5) + ',' + Math.round(z * 1e5);
    let i = seen.get(key);
    if (i === undefined) { i = P.length; P.push([x, z]); R_.push(rim); seen.set(key, i); }
    return i;
  };
  for (const sign of [1, -1]) {
    const grid = edge.map(([bx, bz, s]) => {
      const mz = zn * (1 - s / (arc + line));
      return G.map(g => add(sign * g * bx, mz + g * (bz - mz), g === 1));
    });
    for (let i = 0; i < N; i++) for (let j = 0; j < G.length - 1; j++) {
      const q = [grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]];
      for (let [a, b, d] of [[q[0], q[1], q[2]], [q[0], q[2], q[3]]]) {
        if (a === b || b === d || a === d) continue;
        const area = (P[b][0] - P[a][0]) * (P[d][1] - P[a][1]) - (P[d][0] - P[a][0]) * (P[b][1] - P[a][1]);
        if (area < 0) [b, d] = [d, b];
        flat.push([a, b, d]);
      }
    }
  }
  const base = P.map((p, i) => i).filter(i => Math.abs(P[i][1]) < 1e-9).sort((a, b) => P[a][0] - P[b][0]);
  return { P, rim: R_, tris: flat, base };
}

/* Remove a round hole from a sheet of triangles. Returns the new triangles and the edges around the hole. */
function cutCircle(P, tris, cx, cz, r) {
  const d = i => { const v = Math.hypot(P[i][0] - cx, P[i][1] - cz) - r; return Math.abs(v) < 1e-7 ? 0 : v; };
  const near = new Set(tris.flat());
  for (const i of near) {                                    // pull close points onto the circle to avoid slivers
    const v = d(i);
    if (v && Math.abs(v) < 0.12) { const k = r / Math.hypot(P[i][0] - cx, P[i][1] - cz); P[i] = [cx + (P[i][0] - cx) * k, cz + (P[i][1] - cz) * k]; }
  }
  const made = new Map(), out = [];
  const cross = (i, j) => {
    const key = i < j ? i + '_' + j : j + '_' + i;
    let k = made.get(key);
    if (k === undefined) {
      let lo = d(i) > 0 ? i : j, hi = lo === i ? j : i, a = 0, b = 1;   // a outside, b inside
      for (let n = 0; n < 50; n++) {
        const m = (a + b) / 2;
        if (Math.hypot(P[lo][0] + (P[hi][0] - P[lo][0]) * m - cx, P[lo][1] + (P[hi][1] - P[lo][1]) * m - cz) > r) a = m; else b = m;
      }
      k = P.length; P.push([P[lo][0] + (P[hi][0] - P[lo][0]) * a, P[lo][1] + (P[hi][1] - P[lo][1]) * a]); made.set(key, k);
    }
    return k;
  };
  for (const t of tris) {
    const poly = [];
    for (let k = 0; k < 3; k++) {
      const a = t[k], b = t[(k + 1) % 3], da = d(a), db = d(b);
      if (da >= 0) poly.push(a);
      if (da * db < 0) poly.push(cross(a, b));
    }
    if (poly.length < 3) continue;
    const mx = poly.reduce((s, i) => s + P[i][0], 0) / poly.length, mz = poly.reduce((s, i) => s + P[i][1], 0) / poly.length;
    if (Math.hypot(mx - cx, mz - cz) < r - 0.05 && poly.every(i => d(i) === 0)) continue;
    for (let k = 2; k < poly.length; k++) out.push([poly[0], poly[k - 1], poly[k]]);
  }
  const have = new Set();
  for (const [a, b, c] of out) { have.add(a + '_' + b); have.add(b + '_' + c); have.add(c + '_' + a); }
  const loop = [];
  for (const [a, b, c] of out) for (const [i, j] of [[a, b], [b, c], [c, a]])
    if (!have.has(j + '_' + i) && Math.abs(d(i)) < 1e-5 && Math.abs(d(j)) < 1e-5) loop.push([i, j]);
  return { tris: out, loop };
}

/* The heart is printed as two halves, each lying on its flat inner face with the rounded side up.
   This builds the front half as it sits on the cap (y from -T/2 to 0) with half of the peg. */
function heartFront() {
  const { hole, lift, pegW, pegT, pegL, pin, pinDeep, c, zc } = HEART;
  const sheet = heartSheet(), P = sheet.P, m = new Mesh();
  const ring = cutCircle(P, sheet.tris, -c, zc + lift, hole);
  let face = ring.tris;
  const pins = [[c, zc + lift], [0, 4.6]].map(([x, z]) => { const cut = cutCircle(P, face, x, z, pin); face = cut.tris; return { x, z, loop: cut.loop }; });
  const depth = P.map((p, i) => sheet.rim[i] ? 0 : heartDepth(p[0], p[1]));
  const dome = i => [P[i][0], -depth[i], P[i][1]], flat = i => [P[i][0], 0, P[i][1]];
  for (const [a, b, d] of ring.tris) m.tri(dome(a), dome(b), dome(d));
  for (const [a, b, d] of face) m.tri(flat(a), flat(d), flat(b));
  for (const [a, b] of ring.loop) m.quad(dome(b), dome(a), flat(a), flat(b));
  for (const p of pins) {                                    // blind holes for two bits of filament as alignment pins
    const deep = i => [P[i][0], -pinDeep, P[i][1]];
    for (const [a, b] of p.loop) { m.quad(deep(b), deep(a), flat(a), flat(b)); m.tri([p.x, -pinDeep, p.z], deep(a), deep(b)); }
  }
  // flat underside, then half of the peg that drops into the cap
  const w = pegW / 2, t = pegT / 2, x = i => P[i][0], inPeg = v => Math.abs(v) <= w + 1e-6;
  const F = i => [x(i), 0, 0], B = i => [x(i), -t, 0], D = i => [x(i), -depth[i], 0];
  const low = y => [[-w, y, -pegL], [w, y, -pegL]];
  const [A, Br] = low(0), [C, E] = low(-t);
  let first = null, last = null;
  for (let k = 1; k < sheet.base.length; k++) {
    const i = sheet.base[k - 1], j = sheet.base[k];
    if (inPeg(x(i)) && inPeg(x(j))) {
      if (first === null) first = i;
      last = j;
      m.quad(D(j), D(i), B(i), B(j));
      m.tri(F(i), F(j), A);
      m.tri(B(j), B(i), C);
    } else m.quad(D(j), D(i), F(i), F(j));
  }
  m.tri(D(first), F(first), B(first));
  m.tri(D(last), B(last), F(last));
  m.tri(A, F(last), Br);
  m.tri(C, E, B(last));
  m.quad(F(first), A, C, B(first));
  m.quad(Br, F(last), B(last), E);
  m.quad(A, Br, E, C);
  // swell the lower sides outward so they curve instead of running straight
  const { bulge } = HEART;
  m.v = m.v.map(q => q[2] > 0 && q[2] < zc ? [q[0] * (1 + bulge * Math.sin(Math.PI * q[2] / zc) ** 2), q[1], q[2]] : q);
  return m;
}
let heartMade = null;
function buildHeart() {
  if (!heartMade || heartMade.edge !== DETAIL.edge) {
    const front = heartFront();
    heartMade = { edge: DETAIL.edge, front, back: { v: front.v.map(q => [q[0], -q[1], q[2]]), t: front.t.map(([a, b, d]) => [a, d, b]) } };
  }
  return heartMade;
}

/* Two short rings with the real cavity profiles, to check the fit before a full print. */
function buildFitTest(p) {
  const d = dims(p), m = new Mesh(), h = d.h, rc = d.rc, rib = p.clearance + p.grip;
  [[-(h + 2), p.bottleD / 2 + p.clearance, 10], [h + 2, p.capD / 2 + p.clearance, 10]].forEach(([dx, r, H]) => {
    const mv = pts => pts.map(q => [q[0] + dx, q[1], q[2]]);
    const o0 = mv(outline(h, rc, 0)), o1 = mv(outline(h, rc, H));
    const c0 = mv(bore(r, 0, rib)), c1 = mv(bore(r, H - 2, rib)), c2 = mv(bore(r + 0.6, H, 0));
    m.stitch(o0, o1, true); m.stitch(c0, c1, false); m.stitch(c1, c2, false);
    m.poly(o0, [c0], '-z'); m.poly(o1, [c2], '+z');
  });
  return m;
}

/* ---------- lettering ---------- */
function glyphContours(font, text) {
  const size = 100, s = size / font.unitsPerEm, out = [], missing = [];
  let x = 0, prev = null;
  for (const ch of text) {
    const g = font.charToGlyph(ch);
    if (g.index === 0 && ch.trim()) { missing.push(ch); continue; }
    if (prev) x += (font.getKerningValue(prev, g) || 0) * s;
    const cmds = g.getPath(x, 0, size).commands;
    let cur = [], last = null;
    const close = () => { if (cur.length > 2) out.push(cur); cur = []; };
    const curve = (pts) => {
      let len = 0;
      for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      const n = Math.max(2, Math.min(24, Math.ceil(len / 2.5)));
      for (let i = 1; i <= n; i++) {
        let q = pts;
        const t = i / n;
        while (q.length > 1) q = q.slice(1).map((b, j) => [q[j][0] + (b[0] - q[j][0]) * t, q[j][1] + (b[1] - q[j][1]) * t]);
        cur.push(q[0]);
      }
      last = pts[pts.length - 1];
    };
    for (const c of cmds) {
      if (c.type === 'M') { close(); last = [c.x, -c.y]; cur.push(last); }
      else if (c.type === 'L') { last = [c.x, -c.y]; cur.push(last); }
      else if (c.type === 'Q') curve([last, [c.x1, -c.y1], [c.x, -c.y]]);
      else if (c.type === 'C') curve([last, [c.x1, -c.y1], [c.x2, -c.y2], [c.x, -c.y]]);
      else if (c.type === 'Z') close();
    }
    close();
    x += g.advanceWidth * s;
    prev = g;
  }
  return { contours: out, missing };
}

const SCALE = 1000;
const area = c => c.reduce((t, p, i) => { const q = c[(i + 1) % c.length]; return t + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;

/* Grow clean integer paths by `delta` mm and return them as outlines with their holes. */
function toShapes(paths, delta) {
  const off = new ClipperLib.ClipperOffset(2, 8);
  off.AddPaths(paths, ClipperLib.JoinType.jtRound, ClipperLib.EndType.etClosedPolygon);
  const tree = new ClipperLib.PolyTree();
  off.Execute(tree, delta * SCALE);
  const shapes = [];
  // Triangulation skips points that sit on a straight line, which would leave cracks
  // against the side walls, so take them out of the outline first.
  const tidy = path => {
    const q = ClipperLib.Clipper.CleanPolygon(path, 4);
    for (let i = 0; q.length > 2 && i < q.length;) {
      const a = q[(i + q.length - 1) % q.length], b = q[i], c = q[(i + 1) % q.length];
      const cross = (b.X - a.X) * (c.Y - b.Y) - (b.Y - a.Y) * (c.X - b.X);
      if (Math.abs(cross) <= 2 * Math.hypot(c.X - a.X, c.Y - a.Y)) { q.splice(i, 1); i = Math.max(i - 1, 0); }
      else i++;
    }
    // Letter stems often line up exactly, and the triangulator then drops the sliver between
    // them. A shift of up to half a micron breaks the tie without changing the print.
    const nudge = (a, b) => (((Math.imul(a, 73856093) ^ Math.imul(b, 19349663)) >>> 0) % 997 / 997 - 0.5) * 0.001;
    return q.map(pt => [pt.X / SCALE + nudge(pt.X, pt.Y), pt.Y / SCALE + nudge(pt.Y + 7, pt.X + 13)]);
  };
  const walk = node => {
    for (const child of node.Childs()) {
      const outer = tidy(child.Contour());
      const holes = child.Childs().map(h => tidy(h.Contour())).filter(h => h.length > 2);
      if (outer.length > 2) {
        if (area(outer) < 0) outer.reverse();
        holes.forEach(h => { if (area(h) > 0) h.reverse(); });
        shapes.push({ outer, holes });
      }
      child.Childs().forEach(walk);
    }
  };
  walk(tree);
  return shapes;
}
function combine(type, subject, clip) {
  const c = new ClipperLib.Clipper(), out = new ClipperLib.Paths();
  c.StrictlySimple = true;
  c.AddPaths(subject, ClipperLib.PolyType.ptSubject, true);
  if (clip) c.AddPaths(clip, ClipperLib.PolyType.ptClip, true);
  c.Execute(type, out, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
  return out;
}

/* Seven-petal flower, D mm across, with an open centre that shows the holder colour. */
function flowerShapes(cu, D, nudge) {
  const disc = (x, y, r) => Array.from({ length: 36 }, (_, i) => {
    const a = i / 36 * Math.PI * 2;
    return { X: Math.round((x + r * Math.cos(a)) * SCALE), Y: Math.round((y + r * Math.sin(a)) * SCALE) };
  });
  const petals = [disc(cu, 0, 0.235 * D)];
  for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; petals.push(disc(cu + 0.34 * D * Math.cos(a), 0.34 * D * Math.sin(a), 0.158 * D)); }
  const flower = combine(ClipperLib.ClipType.ctDifference, combine(ClipperLib.ClipType.ctUnion, petals), [disc(cu, 0, 0.13 * D)]);
  return toShapes(flower, 0.012 + nudge);
}

/* Returns the lettering as 2D shapes in mm, u along the baseline, centred on 0,0. */
function layoutName(font, text, opt) {
  const { contours, missing } = glyphContours(font, text.normalize('NFC').trim());
  if (!contours.length) return { shapes: [], missing, capMM: 0 };
  let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
  for (const c of contours) for (const [u, v] of c) { u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  const capUnits = font.charToGlyph('H').getBoundingBox().y2 * 100 / font.unitsPerEm;
  const e = 2 * opt.bold, gap = 3.2;
  const D = opt.flower ? Math.min(8.6, opt.maxAcross * 0.62) : 0, extra = opt.flower ? gap + D : 0;
  const k = Math.min((opt.maxLen - extra - e) / (u1 - u0), (opt.maxAcross - e) / (v1 - v0), opt.capHeight / capUnits);
  const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2, nudge = opt.nudge || 0;
  const paths = contours.map(c => c.map(([u, v]) => ({ X: Math.round(((u - cu) * k - extra / 2) * SCALE), Y: Math.round((v - cv) * k * SCALE) })));
  let shapes = toShapes(combine(ClipperLib.ClipType.ctUnion, paths), opt.bold + 0.012 + nudge);
  if (opt.flower) shapes = shapes.concat(flowerShapes(((u1 - u0) * k + e) / 2 + gap / 2, D, nudge));
  return { shapes, missing, capMM: capUnits * k };
}

/* Extrude the lettering; map(u, v, w) places a point, w = height above the face. */
function extrude(shapes, map, w0, w1, faceDir, backDir) {
  const m = new Mesh();
  for (const s of shapes) {
    const at = w => c => c.map(([u, v]) => map(u, v, w));
    m.poly(at(w1)(s.outer), s.holes.map(at(w1)), faceDir);
    m.poly(at(w0)(s.outer), s.holes.map(at(w0)), backDir);
    for (const c of [s.outer, ...s.holes]) {
      for (let i = 0; i < c.length; i++) {
        const P = c[i], Q = c[(i + 1) % c.length];
        m.quad(map(...P, w1), map(...P, w0), map(...Q, w0), map(...Q, w1));
      }
    }
  }
  return m;
}

function buildName(font, text, p, style) {
  const d = dims(p), zc = d.bodyH / 2 + 0.1;
  const opt = {
    maxLen: d.bodyH - 8, maxAcross: 2 * (d.h - d.rc) - 3,
    capHeight: style.capHeight, bold: style.bold, flower: style.flower
  };
  let out;
  for (const nudge of [0, 0.004, 0.009, 0.017]) {
    const lay = layoutName(font, text, Object.assign({ nudge }, opt));
    const face = -d.h;
    const mesh = extrude(lay.shapes, (u, v, w) => [-v, face - w, zc + u], -0.02, style.depth, '-y', '+y');
    const flat = extrude(lay.shapes, (u, v, w) => [u, v, w], 0, Math.max(style.depth, 1.2), '+z', '-z');
    out = { mesh, flat, missing: lay.missing, capMM: lay.capMM, pieces: lay.shapes.length, bad: badEdges(mesh) + badEdges(flat) };
    if (!out.bad) break;
  }
  return out;
}

/* ---------- files ---------- */
function moveMesh(m, f) { return { v: m.v.map(f), t: m.t }; }
/* Cap as printed: flipped so the opening faces up and the tab sits on the bed. */
function capForPrint(cap, p) { const H = dims(p).capLen; return moveMesh(cap, q => [q[0], -q[1], H - q[2]]); }
/* Heart halves as printed: flat face on the bed, rounded side up, so neither needs supports. */
function heartForPrint(heart) {
  return { front: moveMesh(heart.front, q => [q[0], q[2], -q[1]]), back: moveMesh(heart.back, q => [q[0], -q[2], q[1]]) };
}

function stl(m) {
  const buf = new ArrayBuffer(84 + m.t.length * 50), dv = new DataView(buf);
  dv.setUint32(80, m.t.length, true);
  let o = 84;
  for (const [a, b, c] of m.t) {
    const A = m.v[a], B = m.v[b], C = m.v[c];
    const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const l = Math.hypot(...n) || 1;
    for (const x of [n[0] / l, n[1] / l, n[2] / l, ...A, ...B, ...C]) { dv.setFloat32(o, x, true); o += 4; }
    o += 2;
  }
  return new Uint8Array(buf);
}

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }

/* Deflate where the browser can, so big orders stay small. */
async function deflate(text) {
  try {
    return new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
  } catch (e) { return undefined; }          // an older browser: the file is stored as it is
}

function zip(files) {             // [[name, Uint8Array|string, deflated?]]
  const enc = new TextEncoder(), parts = [], central = [];
  let offset = 0;
  for (const [name, data, small] of files) {
    const nm = enc.encode(name), body = typeof data === 'string' ? enc.encode(data) : data, crc = crc32(body), kept = small || body;
    const head = new DataView(new ArrayBuffer(30));
    head.setUint32(0, 0x04034b50, true); head.setUint16(4, 20, true); head.setUint16(6, 0x800, true); head.setUint16(8, small ? 8 : 0, true); head.setUint16(12, 0x21, true);
    head.setUint32(14, crc, true); head.setUint32(18, kept.length, true); head.setUint32(22, body.length, true); head.setUint16(26, nm.length, true);
    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true); cd.setUint16(4, 20, true); cd.setUint16(6, 20, true); cd.setUint16(8, 0x800, true); cd.setUint16(10, small ? 8 : 0, true); cd.setUint16(14, 0x21, true);
    cd.setUint32(16, crc, true); cd.setUint32(20, kept.length, true); cd.setUint32(24, body.length, true); cd.setUint16(28, nm.length, true);
    cd.setUint32(42, offset, true);
    parts.push(new Uint8Array(head.buffer), nm, kept);
    central.push(new Uint8Array(cd.buffer), nm);
    offset += 30 + nm.length + kept.length;
  }
  const cdSize = central.reduce((s, a) => s + a.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((s, a) => s + a.length, 0));
  let o = 0; for (const a of all) { out.set(a, o); o += a.length; }
  return out;
}

const xml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));

/* items: [{ name, parts: [{ name, mesh, color }] }]. Each item is laid on the plate in a row,
   and the parts inside an item keep their position, each with its own colour. */
async function threeMF(items) {
  const colors = [...new Set(items.flatMap(it => it.parts.map(q => q.color.toUpperCase())))];
  let id = 2, cursor = 30, objects = '', build = '';
  for (const item of items) {
    const ids = [];
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const part of item.parts) {
      const m = part.mesh;
      for (const v of m.v) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], v[k]); hi[k] = Math.max(hi[k], v[k]); }
      objects += `<object id="${id}" name="${xml(part.name)}" type="model" pid="1" pindex="${colors.indexOf(part.color.toUpperCase())}"><mesh><vertices>` +
        m.v.map(v => `<vertex x="${v[0].toFixed(4)}" y="${v[1].toFixed(4)}" z="${v[2].toFixed(4)}"/>`).join('') +
        '</vertices><triangles>' + m.t.map(t => `<triangle v1="${t[0]}" v2="${t[1]}" v3="${t[2]}"/>`).join('') + '</triangles></mesh></object>';
      ids.push(id++);
    }
    let top = ids[0];
    if (ids.length > 1) {
      top = id++;
      objects += `<object id="${top}" name="${xml(item.name)}" type="model"><components>` + ids.map(i => `<component objectid="${i}"/>`).join('') + '</components></object>';
    }
    build += `<item objectid="${top}" transform="1 0 0 0 1 0 0 0 1 ${(cursor - lo[0]).toFixed(2)} ${(100 - (lo[1] + hi[1]) / 2).toFixed(2)} ${(-lo[2]).toFixed(4)}"/>`;
    cursor += hi[0] - lo[0] + 8;
  }
  const model = '<?xml version="1.0" encoding="UTF-8"?>' +
    '<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources>' +
    '<basematerials id="1">' + colors.map((c, i) => `<base name="Colour ${i + 1}" displaycolor="${c}FF"/>`).join('') + '</basematerials>' +
    objects + '</resources><build>' + build + '</build></model>';
  return zip([
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'],
    ['3D/3dmodel.model', model, await deflate(model)]
  ]);
}

if (typeof module !== 'undefined') module.exports = { Mesh, DEFAULTS, DETAIL, HEART_CAP, heartSheet, outline, dims, buildBody, buildCap, buildHeart, buildFitTest, buildName, capForPrint, heartForPrint, stl, zip, threeMF, badEdges, volume, LUG, HEART };
