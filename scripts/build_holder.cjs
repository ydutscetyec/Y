#!/usr/bin/env node
/**
 * Makes the fixed parts of the roll-on holder from assets/cad/roll-on-holder/core.js, at the
 * bottle sizes in backend/app/geometry/params.json. Only the name differs between orders, so
 * everything else is made once, here. Needs `npm ci` in frontend.
 *
 *   node scripts/build_holder.cjs [folder for the fit test]
 *   python scripts/export_geometry.py
 *
 * Parts are written the way the shop looks at them: lying on their back, the name up, length
 * along +X from the closed end, on z = 0.
 */
const fs = require("node:fs"), path = require("node:path"), { createRequire } = require("node:module");
const root = path.resolve(__dirname, ".."), need = createRequire(path.join(root, "frontend/package.json"));
global.THREE = need("three");
global.ClipperLib = need("clipper-lib");
const C = require(path.join(root, "assets/cad/roll-on-holder/core.js"));
const h = JSON.parse(fs.readFileSync(path.join(root, "backend/app/geometry/params.json"), "utf8")).holder;
const out = path.join(root, "backend/app/geometry/parts");

const sizes = (top) => ({
  ...C.DEFAULTS, bottleD: h.glass_d, bottleH: h.bottle_h, capD: h.lid_d - h.cap_tighten, capH: h.lid_h, clearance: h.clearance, grip: h.grip,
  wall: h.wall, floor: h.floor, capLen: h.tops[top].cap_len, design: top === "heart" ? "heart" : "tab",
});
const r = (v) => Math.round(v * 1e4) / 1e4;
const save = (name, m) => {
  if (C.badEdges(m) || C.volume(m) <= 0) throw new Error(`${name} is not a closed solid`);
  fs.writeFileSync(path.join(out, `${name}.stl`), C.stl(m));
};
/** standing, name to the front -> lying, name up */
const lay = (m, half, from) => ({ v: m.v.map(([x, y, z]) => [z + from, -x, half - y]), t: m.t });

const info = { tops: {} };
for (const [detail, suffix] of [[{ seg: 144, edge: 72, rows: 22 }, ""], [{ seg: 48, edge: 28, rows: 7 }, "_view"]]) {
  Object.assign(C.DETAIL, detail);
  for (const top of Object.keys(h.tops)) {
    const p = sizes(top), d = C.dims(p);
    if (Math.abs(d.capLen - h.tops[top].cap_len) > 1e-6) throw new Error(`${top}: the cap has to be ${d.capLen} mm long`);
    save(`holder_body_${top}${suffix}`, lay(C.buildBody(p), d.h, 0));
    save(`holder_cap_${top}${suffix}`, lay(C.buildCap(p), d.h, d.bodyH));
    info.width = r(d.W);
    info.tops[top] = { body: r(d.bodyH), total: r(d.total), corner: d.rc };
  }
  const p = sizes("heart"), d = C.dims(p), heart = C.buildHeart();
  save(`holder_heart_front${suffix}`, lay(heart.front, d.h, d.total));
  save(`holder_heart_back${suffix}`, lay(heart.back, d.h, d.total));
}

/* Outlines for the flat drawing, in the same lying position, and where the ring goes through. */
const bend = ([x, z]) => [z, -x * (z > 0 && z < C.HEART.zc ? 1 + C.HEART.bulge * Math.sin(Math.PI * z / C.HEART.zc) ** 2 : 1)];
const sheet = C.heartSheet(), rim = sheet.P.filter((_, i) => sheet.rim[i]).map(bend);
const from = info.tops.heart.total, mid = [C.HEART.zc, 0];
rim.sort((a, b) => Math.atan2(a[1] - mid[1], a[0] - mid[0]) - Math.atan2(b[1] - mid[1], b[0] - mid[0]));
info.heart = {
  outline: rim.map(([x, y]) => [r(x + from), r(y)]), top: r(Math.max(...rim.map((q) => q[0])) + from),
  hole: [r(C.HEART.zc + C.HEART.lift + from), r(C.HEART.c)], hole_r: C.HEART.hole, rim: r(C.HEART.R - C.HEART.hole),
};
const { R, a, hole, T } = C.LUG, end = info.tops.side.total, half = info.width / 2;
const tab = [[end, half - 1], [end, half + a + R]];
for (let i = 0; i <= 12; i++) { const g = i / 12 * Math.PI / 2; tab.push([end - R - R * Math.sin(g), half + a + R * Math.cos(g)]); }
tab.push([end - 2 * R, half - 1]);
info.tab = { outline: tab.map((q) => q.map(r)), hole: [r(end - R), r(half + a)], hole_r: hole, rim: r(R), thickness: T };
fs.writeFileSync(path.join(out, "holder.json"), JSON.stringify(info) + "\n");
if (process.argv[2]) { Object.assign(C.DETAIL, { seg: 144 }); fs.writeFileSync(path.join(process.argv[2], "Roll-on-holder-fit-test.stl"), C.stl(C.buildFitTest(sizes("heart")))); }
console.log(info.width, info.tops, "heart top", info.heart.top, info.heart.hole, "tab", info.tab.hole);
