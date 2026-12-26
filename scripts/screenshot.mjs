// node screenshot.mjs <url path> <out.png> [width] [height] [full] [wait ms]
import { chromium } from "playwright-core";
const [, , url, out, w = 1440, h = 900, full = "", wait = 1500] = process.argv;
const b = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const p = await b.newPage({ viewport: { width: +w, height: +h }, reducedMotion: "reduce", hasTouch: +w < 700 });
p.on("pageerror", (e) => console.log("pageerror", e.message));
p.on("console", (m) => m.type() === "error" && console.log("console", m.text().slice(0, 300)));
await p.goto((process.env.BASE ?? "http://localhost:3000") + url, { waitUntil: "load" });
await p.addStyleTag({ content: "nextjs-portal{display:none}" });
if (full) await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 150)); } scrollTo(0, 0); });
await p.waitForTimeout(+wait);
await p.screenshot({ path: out, fullPage: !!full });
await b.close();
