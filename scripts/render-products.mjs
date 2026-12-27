#!/usr/bin/env node
/**
 * Product photography from the real geometry. Start `npm run dev` in frontend, then:
 *   cd scripts && npm i && node render-products.mjs [name ...]
 * Writes transparent WebP files to frontend/public/renders.
 *
 * Pass --fit after a geometry change: instead of failing on a product that has
 * outgrown its frame, the camera backs off until it fits and shots.json is saved
 * with the new distances. Commit that alongside the renders.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import sharp from "sharp";

const root = path.resolve(import.meta.dirname, "..");
const out = process.env.OUT ?? path.join(root, "frontend/public/renders");
const shots = JSON.parse(readFileSync(path.join(import.meta.dirname, "shots.json"), "utf8"));
const args = process.argv.slice(2);
const fit = args.includes("--fit");
const only = args.filter((a) => !a.startsWith("--"));
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? "/usr/bin/google-chrome",
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage();
page.on("pageerror", (e) => console.error("page:", e.message));
await page.goto(`${process.env.BASE ?? "http://localhost:3000"}/dev/render`, { waitUntil: "networkidle" });
await page.waitForFunction(() => "shoot" in window);
await page.addStyleTag({ content: "html,body{background:transparent!important} nextjs-portal{display:none}" });
for (const [name, shot] of Object.entries(shots)) {
  const { size, scene } = shot;
  if (only.length && !only.includes(name)) continue;
  await page.setViewportSize({ width: size[0] / 2, height: size[1] / 2 });

  let png, box, margin;
  for (let framing = 1; !box; framing++) {
    png = null;
    for (let attempt = 1; !png; attempt++) {
      await page.evaluate((s) => window.shoot(s), scene);
      await page.waitForFunction(() => document.body.dataset.ready === "1", null, { timeout: 120_000 });
      const url = await page.evaluate(() => document.querySelector("canvas")?.toDataURL("image/png") ?? "");
      const got = Buffer.from(url.split(",")[1] ?? "", "base64");
      // a canvas that hasn't mounted yet is 300 x 150 and empty
      const ok = got.length && (await sharp(got).metadata()).width === size[0] && (await sharp(got).stats()).channels[3].max === 255;
      if (ok) png = got;
      else if (attempt === 6) throw new Error(`${name} never finished drawing`);
      else await page.waitForTimeout(800);
    }
    // crop to the product itself, keep a margin for its shadow, and fade only that margin
    const { data, info: raw } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let [x0, y0, x1, y1] = [raw.width, raw.height, 0, 0];
    for (let y = 0; y < raw.height; y++) for (let x = 0; x < raw.width; x++) if (data[(y * raw.width + x) * 4 + 3] > 225) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const m = scene.shadow === false ? 4 : Math.round(Math.max(x1 - x0, y1 - y0) * 0.085);
    const want = { left: x0 - m, top: y0 - m, width: x1 - x0 + 2 * m, height: y1 - y0 + 2 * m };
    if (want.left >= 0 && want.top >= 0 && want.left + want.width <= raw.width && want.top + want.height <= raw.height) { box = want; margin = m; }
    else if (!fit) throw new Error(`${name} is too close to the edge of the frame; re-run with --fit`);
    else if (framing === 10) throw new Error(`${name} will not fit its frame even with the camera pulled back`);
    else {
      scene.cam = scene.cam.map((v) => Math.round(v * 1.07 * 10) / 10);
      console.log(`  ${name} outgrew its frame; camera back to ${scene.cam.join(", ")}`);
    }
  }
  let image = await sharp(png).extract(box).png().toBuffer();
  if (scene.shadow !== false)
    for (const [x2, y2, side] of [[1, 0, box.width], [0, 1, box.height]]) {
      const e = ((margin * 0.95) / side) * 100;
      const stops = `<stop stop-color="#fff" stop-opacity="0"/><stop offset="${e}%" stop-color="#fff"/><stop offset="${100 - e}%" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>`;
      const mask = `<svg xmlns="http://www.w3.org/2000/svg" width="${box.width}" height="${box.height}"><linearGradient id="g" x2="${x2}" y2="${y2}">${stops}</linearGradient><rect width="100%" height="100%" fill="url(#g)"/></svg>`;
      image = await sharp(image).composite([{ input: Buffer.from(mask), blend: "dest-in" }]).png().toBuffer();
    }
  // the site serves these as they are, so this is the size customers download
  const width = name === "hero" ? 1500 : name.startsWith("card-") ? 800 : 900;
  const info = await sharp(image).resize({ width, withoutEnlargement: true }).webp({ quality: 84, alphaQuality: 90, effort: 6 }).toFile(path.join(out, `${name}.webp`));
  console.log(name, `${info.width}x${info.height}`, `${Math.round(info.size / 1024)} KB`);
}
if (fit) {
  writeFileSync(path.join(import.meta.dirname, "shots.json"), JSON.stringify(shots, null, 1) + "\n");
  console.log("shots.json saved with the new camera distances");
}
await browser.close();
