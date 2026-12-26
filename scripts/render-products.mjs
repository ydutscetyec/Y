#!/usr/bin/env node
/**
 * Product photography from the real geometry. Start `npm run dev` in frontend, then:
 *   cd scripts && npm i && node render-products.mjs [name ...]
 * Writes transparent WebP files to frontend/public/renders.
 */
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import sharp from "sharp";

const root = path.resolve(import.meta.dirname, "..");
const out = process.env.OUT ?? path.join(root, "frontend/public/renders");
const shots = JSON.parse(readFileSync(path.join(import.meta.dirname, "shots.json"), "utf8"));
const only = process.argv.slice(2);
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
for (const [name, { size, scene }] of Object.entries(shots)) {
  if (only.length && !only.includes(name)) continue;
  await page.setViewportSize({ width: size[0] / 2, height: size[1] / 2 });
  await page.evaluate((s) => window.shoot(s), scene);
  await page.waitForFunction(() => document.body.dataset.ready === "1", null, { timeout: 120_000 });
  const url = await page.evaluate(() => document.querySelector("canvas").toDataURL("image/png"));
  const cut = await sharp(Buffer.from(url.split(",")[1], "base64")).trim({ threshold: 3 }).toBuffer({ resolveWithObject: true });
  // fade the last few percent so a soft shadow never ends in a straight line
  const { width: w, height: h } = cut.info, e = scene.shadow === false ? 0 : 7;
  const fade = (id, x2, y2) => `<linearGradient id="${id}" x2="${x2}" y2="${y2}"><stop stop-color="#fff" stop-opacity="0"/><stop offset="${e}%" stop-color="#fff"/><stop offset="${100 - e}%" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`;
  const mask = (id, x2, y2) => ({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${fade(id, x2, y2)}<rect width="100%" height="100%" fill="url(#${id})"/></svg>`), blend: "dest-in" });
  const soft = e ? await sharp(cut.data).composite([mask("a", 1, 0)]).png().toBuffer().then((b) => sharp(b).composite([mask("b", 0, 1)]).png().toBuffer()) : cut.data;
  const info = await sharp(soft).webp({ quality: 88, alphaQuality: 92 }).toFile(path.join(out, `${name}.webp`));
  console.log(name, `${info.width}x${info.height}`, `${Math.round(info.size / 1024)} KB`);
}
await browser.close();
