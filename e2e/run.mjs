#!/usr/bin/env node
/**
 * End-to-end check in a real browser against a running site and the local stack.
 * See docs/TESTING.md. Every line printed as "ok" was executed.
 */
import { createHmac } from "node:crypto";
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const need = createRequire(path.join(root, "scripts/package.json"));
const { chromium } = need("playwright-core"), sharp = need("sharp");
const pgm = createRequire(path.join(root, "frontend/package.json"))("postgres");
const sql = (pgm.default ?? pgm)(process.env.DATABASE_URL);
const BASE = process.env.SITE_URL ?? "http://localhost:3000", STACK = process.env.SUPABASE_URL;
const shots = process.env.SHOTS;
if (shots) mkdirSync(shots, { recursive: true });
let passed = 0; const failed = [];
const check = (name, ok, extra = "") => { if (ok) { passed++; console.log("ok  ", name); } else { failed.push(name); console.log("FAIL", name, extra); } };
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const errors = [];
async function person(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce", ...opts });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${page.url()} ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" && !/status of (4\d\d|5\d\d)/.test(m.text()) && !m.text().includes(`Loading the image '${STACK}/storage/`) /* plain http here, https live */) errors.push(`${page.url()} ${m.text().slice(0, 240)}`); });
  // same cookies as the page, so these calls are what an attacker with an account could send
  page.api = (method, url, data, headers = {}) => page.evaluate(async ([m, u, d, h]) => { const r = await fetch(u, { method: m, headers: { ...(d ? { "Content-Type": "application/json" } : {}), ...h }, body: d ? JSON.stringify(d) : undefined }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t.slice(0, 200); } return { status: r.status, body: j }; }, [method, url, data, headers]);
  return page;
}
const snap = async (page, name, full = false) => shots && page.screenshot({ path: path.join(shots, `${name}.png`), fullPage: full });
/** the newest email to someone whose subject contains the words */
const mail = async (to, words) => (await (await fetch(`${STACK}/outbox`)).json()).filter((m) => m.to === to && m.type === "brevo" && m.subject.includes(words)).at(-1);
const run = Date.now().toString(36), EMAIL = `mika.${run}@example.com`, PASS = "keychain-2026!";
/** true once the text shows up, false after 8 s: pages stream in, so an instant read can be too early */
const shows = (page, text, scope = "main") => page.waitForFunction(([s, t]) => [...document.querySelectorAll(s)].some((e) => e.innerText?.includes(t)), [scope, text], { timeout: 8000 }).then(() => true, () => false);
const go = (page, url) => page.goto(BASE + url, { waitUntil: "load" });

async function register(page, email, name, next = "") {
  await go(page, `/register${next}`);
  await page.fill("#name", name); await page.fill("#email", email); await page.fill("#password", PASS);
  await page.click('button:has-text("Create account")');
  await page.waitForSelector("text=Check " + email);
}

/* ---------------------------------------------------------------- browsing */
const mika = await person();
await go(mika, "/");
check("homepage headline", (await mika.textContent("h1")).includes("Make It Yours."));
check("homepage lists three products", (await mika.locator("article").count()) === 3);
/* the range the shop asked for in migration 0010 */
await go(mika, "/shop"); check("the shop sells its own three products", (await mika.locator("article").count()) === 3, String(await mika.locator("article").count()));
await go(mika, "/product/ghost-clicker"); check("an archived clicker has no page", await shows(mika, "This page isn't here"));
/* the rings the shop stocks (migration 0011) */
{ const p = await person(); await go(p, "/customize/customized-name-keychain"); await p.waitForSelector('aside[aria-label="Design summary"]'); const summary = () => p.innerText('aside[aria-label="Design summary"]'); const kinds = p.locator('details:has(h2:text-is("Keychain ring")) button[aria-pressed]');
  check("the studio starts with the silver ring, at no extra cost", (await summary()).includes("Silver ring with chain") && /Total\s*₱35/.test(await summary()));
  check("four kinds of ring and none, black only", (await kinds.allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim()).join("|") === "Silver ring with chain Included|Gold ring with chain Included|Ball chain Black · +₱5|Swivel clip Black · +₱5|No ring", (await kinds.allInnerTexts()).join("|"));
  for (const k of ["Ball chain", "Swivel clip"]) { await p.click(`button[aria-pressed]:has-text("${k}")`); check(`a black ${k.toLowerCase()} costs 5 pesos more`, (await summary()).includes(`${k}, Black`) && /Total\s*₱40/.test(await summary())); }
  check("every ring photo loads", await p.evaluate(async () => { const l = [...document.querySelectorAll('img[src*="/renders/rings/"]')]; const ok = await Promise.all(l.map((i) => fetch(i.src).then((r) => r.ok))); return l.length >= 5 && ok.every(Boolean); }));
  check("the ring shows beside the preview and covers nothing", (await p.innerText('section[aria-label="Preview"] figure')).includes("Swivel clip, Black") && await p.evaluate(() => { const b = [...document.querySelectorAll("aside button")].find((x) => x.textContent === "Add to cart").getBoundingClientRect(); return [0.05, 0.5, 0.95].every((k) => document.elementFromPoint(b.left + b.width * k, b.top + b.height / 2)?.closest("button")?.textContent === "Add to cart"); }));
  await snap(p, "studio-rings"); await p.click('aside button:has-text("Add to cart")'); check("and in the cart", await shows(p, "Swivel clip, Black", "[role=dialog]"));
  await go(p, "/product/clicker"); check("the product page lists the rings", await shows(p, "Swivel clip, Black +₱5") && await shows(p, "Ball chain, Black +₱5")); await snap(p, "product-rings", true); await p.context().close(); }
const metal = (page) => page.evaluate(() => document.querySelectorAll('main svg [stroke="#7f8896"]').length);
await go(mika, "/product/clicker"); check("the old ring isn't drawn", (await mika.locator('svg:has-text("Example"), svg[aria-label^="Example"]').count()) === 3 && (await metal(mika)) === 0);
// the bought-in clickers are the only products sold from photos, so the checks below put them back
await sql`update products set status = 'active' where status = 'archived'`;
for (let i = 0; i < 50 && !(await (await fetch(`${BASE}/api/catalog`)).text()).includes("ghost-clicker"); i++) await new Promise((r) => setTimeout(r, 1000));
await go(mika, "/shop?q=clicker");
const [{ n: clickers }] = await sql`select count(*)::int as n from products where status = 'active' and name ilike '%clicker%'`;
check("shop search finds every clicker", clickers > 2 && (await mika.locator("article").count()) === clickers, String(clickers));
await go(mika, "/shop?q=zzz");
check("shop shows an empty state", await mika.isVisible("text=Nothing matches"));
await go(mika, "/shop?sort=price-desc");
check("shop sorts by price", (await mika.locator("article h2").first().textContent()) !== "Customized Name Keychain");

/* ---------------------------------------------------------------- customizing as a visitor */
/* a product sold from photos: no shape of ours, but it must open, show its picture and reach the cart */
const cups = await person();
await go(cups, "/customize/coffee-cups-clicker"); await cups.waitForSelector('section[aria-label="Preview"] img');
check("a photo product opens in the studio with its picture", await cups.locator('section[aria-label="Preview"] img').first().evaluate((i) => i.complete && i.naturalWidth > 0));
await cups.click('button:has-text("With a face")'); await cups.click('[role=radio][aria-label="Red"]');
check("its version and color show in the summary", /Red[\s\S]*With a face/.test(await cups.textContent('aside[aria-label="Design summary"]')));
await snap(cups, "studio-photo");
await cups.click('aside button:has-text("Add to cart")'); await cups.waitForSelector("[role=dialog]");
check("and it lands in the cart with its picture", (await cups.locator("[role=dialog] li img").count()) === 1 && await shows(cups, "With a face", "[role=dialog]"));
await cups.context().close();

await go(mika, "/customize/customized-name-keychain");
await mika.waitForSelector("canvas");
await mika.fill("#design-text", "Bernard");
await mika.waitForFunction(() => document.querySelector('aside[aria-label="Design summary"]').textContent.includes("₱45"));
check("price follows name length (7 letters, ₱45)", true);
await mika.click('[role=tab]:has-text("Letters")');
await mika.click('[role=radio][aria-label="Yellow"]');
await mika.click('[role=tab]:has-text("Backplate")');
await mika.click('[role=radio][aria-label="Grape"]');
check("chosen colors show in the summary", /Yellow.*Grape/s.test(await mika.textContent('aside[aria-label="Design summary"]')));
await mika.keyboard.press("ArrowRight");
check("arrow keys change the color", (await mika.textContent('aside[aria-label="Design summary"]')).includes("Skin"));
await mika.keyboard.press("ArrowLeft");
/** Share of the 3D view whose hue matches a filament color. Reads the screen, so it sees what a customer sees. */
const inView = async (page, hex) => {
  const box = await page.locator('section[aria-label="Preview"] canvas').boundingBox();
  const { data } = await sharp(await page.screenshot({ clip: box })).resize(200).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const hsv = (r, g, b) => { const x = Math.max(r, g, b), d = x - Math.min(r, g, b); const h = !d ? 0 : x === r ? ((g - b) / d + 6) % 6 : x === g ? (b - r) / d + 2 : (r - g) / d + 4; return [h * 60, x ? d / x : 0]; };
  const [want] = hsv(...[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
  let hit = 0;
  for (let i = 0; i < data.length; i += 3) { const [h, s] = hsv(data[i], data[i + 1], data[i + 2]); if (s > 0.28 && Math.min(Math.abs(h - want), 360 - Math.abs(h - want)) < 14) hit++; }
  return hit / (data.length / 3);
};
await mika.waitForTimeout(1500);
check("3D view shows the chosen colors", (await inView(mika, "#4C2B5F")) > 0.015 && (await inView(mika, "#F8CB1C")) > 0.02 && (await inView(mika, "#1489B8")) < 0.004, `${await inView(mika, "#4C2B5F")} ${await inView(mika, "#1489B8")}`);
for (const [name, hex] of [["Red", "#D1232C"], ["Matcha Green", "#9CB86B"], ["Lake Blue", "#1489B8"], ["Grape", "#4C2B5F"]]) {
  await mika.click(`[role=radio][aria-label="${name}"]`); await mika.waitForTimeout(700);
  check(`3D view follows a change to ${name} without being touched`, (await inView(mika, hex)) > 0.015, String(await inView(mika, hex)));
}
await mika.hover('[role=radio][aria-label="Orange"]'); await mika.waitForTimeout(250);
check("hovering a color names that color only", (await mika.evaluate(() => [...document.querySelectorAll("[role=radio] > span:last-child")].filter((e) => getComputedStyle(e).opacity > 0.5).map((e) => e.textContent).filter((t) => t !== "Grape").join())) === "Orange");
await mika.mouse.move(5, 5);
await snap(mika, "studio-3d");
const label3d = await mika.getAttribute("canvas >> xpath=ancestor-or-self::*[@role='img'][1]", "aria-label").catch(() => null);
await mika.click('button:has-text("2D")');
const svg = mika.locator('section[aria-label="Preview"] svg[role=img]').first();
check("2D and 3D describe the same design", label3d === (await svg.locator("title").textContent()), label3d);
const fills = await svg.evaluate((s) => [...s.querySelectorAll("use")].map((u) => u.getAttribute("fill")));
check("2D uses the selected filament values", fills.includes("#f8cb1c") || fills.includes("#F8CB1C"), fills.join());
await snap(mika, "studio-2d");
await mika.waitForTimeout(900);
await mika.click('button:has-text("3D")'); await mika.waitForSelector('section[aria-label="Preview"] canvas'); await mika.waitForTimeout(900);
check("3D can be reopened after using 2D", await mika.isVisible('section[aria-label="Preview"] canvas'));
await mika.fill("#design-text", "Мика");
check("unprintable letters are explained", await mika.locator("text=can't be printed").first().waitFor({ timeout: 8000 }).then(() => true, () => false));
check("and cannot be added to the cart", await mika.locator('aside button:has-text("Add to cart")').isDisabled());
await mika.fill("#design-text", "Wwwwwwwwwwwwww");
await mika.waitForSelector("text=The longest we can print");
check("names longer than the print bed are refused", true);
await mika.fill("#design-text", "Bernard");
await mika.reload(); await mika.waitForSelector("#design-text");
check("the design survives a refresh", (await mika.inputValue("#design-text")) === "Bernard" && (await mika.textContent('aside[aria-label="Design summary"]')).includes("Grape"));
await mika.waitForFunction(() => document.querySelector("aside button.key")?.disabled === false);
const [dl] = await Promise.all([mika.waitForEvent("download"), mika.click('aside button:has-text("Image")')]);
check("PNG export", readFileSync(await dl.path()).subarray(1, 4).toString() === "PNG");

await mika.click('aside button:has-text("Add to cart")');
await mika.waitForSelector("text=Your cart");
check("cart drawer opens with the design", await shows(mika, "Bernard", "[role=dialog]"));
await snap(mika, "cart-drawer");
await go(mika, "/customize/customized-name-clicker");
await mika.waitForSelector("#design-text"); await mika.fill("#design-text", "josh");
check("clicker names are upper case", (await mika.inputValue("#design-text")) === "JOSH");
await mika.waitForFunction(() => document.querySelector('aside[aria-label="Design summary"]').textContent.includes("₱130"));
await mika.click('button[aria-pressed]:has-text("Lobster")');
check("clicker letters come in the shop's fonts, at the same price", (await mika.textContent('aside[aria-label="Design summary"]')).includes("Lobster") && (await mika.textContent('aside[aria-label="Design summary"]')).includes("₱130") && (await mika.locator('fieldset:has(legend:text-is("Font")) button').count()) === 10);
await mika.waitForTimeout(1200);
// press a key in the 3D view
const box = await mika.locator("canvas").boundingBox();
{ const look = () => mika.locator("canvas").screenshot(); let moved = 0, back = 0; // a still finger: the key has to go down and come back by itself
  for (const [x, y] of [[0.26, 0.55], [0.42, 0.49], [0.6, 0.45], [0.76, 0.41]]) { await mika.mouse.move(box.x + box.width * x, box.y + box.height * y); await mika.waitForTimeout(250); const rest = await look(); await mika.mouse.down(); await mika.waitForTimeout(500); const held = await look(); if (!held.equals(rest)) moved++; if (x === 0.42) await snap(mika, "clicker-pressed"); await mika.mouse.up(); await mika.waitForTimeout(700); if (!(await look()).equals(held)) back++; }
  check("a pressed clicker key goes down and comes back", moved === 4 && back === 4, JSON.stringify([moved, back])); }
await mika.click('aside button:has-text("Add to cart")'); await mika.waitForSelector("[role=dialog]");
await go(mika, "/customize/customized-name-keychain"); await mika.waitForSelector("#design-text");
await mika.fill("#design-text", "Bernard"); await mika.click('[role=tab]:has-text("Letters")'); await mika.click('[role=radio][aria-label="Red"]');
await mika.waitForFunction(() => document.querySelector("aside button.key")?.disabled === false);
await mika.click('aside button:has-text("Add to cart")'); await mika.waitForSelector("[role=dialog]");
await go(mika, "/cart"); await mika.waitForSelector("main li");
check("the cart names the font", (await mika.textContent('main li:has-text("JOSH")')).includes("Font: Lobster"));
check("same name in other colors is a separate line", (await mika.locator("main ul.divide-y > li").count()) === 3);
await mika.locator('main li:has-text("JOSH") >> button[aria-label="One more"]').click();
await mika.waitForSelector("text=₱350");
check("quantity changes the total (45 + 130×2 + 45 = ₱350)", true);
await snap(mika, "cart", true);
await mika.locator("main li").filter({ hasText: ": Red" }).locator('button:has-text("Remove")').click();
check("remove works", (await mika.locator("main ul.divide-y > li").count()) === 2);
await mika.locator('main li:has-text("Bernard") >> text=Edit design').click();
await mika.waitForSelector('aside button:has-text("Update design")');
check("editing opens the exact design", (await mika.inputValue("#design-text")) === "Bernard" && (await mika.textContent('aside[aria-label="Design summary"]')).includes("Grape"));
await mika.waitForFunction(() => document.querySelector("aside button.key")?.disabled === false);
await mika.click('[role=tab]:has-text("Letters")'); await mika.click('[role=radio][aria-label="White"]'); await mika.click('aside button:has-text("Update design")');
await mika.waitForURL("**/cart"); await mika.waitForSelector("main li");
check("editing replaces the line instead of adding one", (await mika.locator("main ul.divide-y > li").count()) === 2 && (await mika.textContent("main")).includes("White"));

/* ---------------------------------------------------------------- account */
await mika.click('main a:has-text("Checkout")');
await mika.waitForURL("**/login?next=*");
check("checkout asks visitors to sign in", true);
await mika.fill("#email", EMAIL); await mika.fill("#password", "nope-nope"); await mika.click('form button:has-text("Log in")');
check("wrong password is refused", await mika.locator("text=don't match").waitFor().then(() => true));
check("and what was typed is still there", (await mika.inputValue("#email")) === EMAIL && (await mika.inputValue("#password")) === "nope-nope");
await mika.click('button[aria-label="Show password"]'); check("the password can be shown", (await mika.getAttribute("#password", "type")) === "text");
await register(mika, EMAIL, "Mika Santos", "?next=%2Fcheckout");
check("registration asks for email confirmation", true);
await go(mika, "/login"); await mika.fill("#email", EMAIL); await mika.fill("#password", PASS); await mika.click('form button:has-text("Log in")');
check("unconfirmed accounts can't sign in", await mika.locator("text=isn't confirmed yet").waitFor().then(() => true));
/* never got the email, so signs up again with another password: the newest one counts */
await register(mika, EMAIL, "Mika Santos", "?next=%2Fcheckout");
await go(mika, "/login?next=%2Fcheckout"); await mika.fill("#email", EMAIL); await mika.fill("#password", PASS); await mika.click('form button:has-text("Log in")');
await mika.click('button:has-text("Send a new link")'); await mika.waitForSelector("text=a new link is on its way");
const confirm = await mail(EMAIL, "Confirm your");
check("the confirmation email comes from the shop", confirm.from === "shop@example.com" && confirm.text.includes("Hi Mika"), JSON.stringify(confirm));
await mika.goto(confirm.link);
check("the emailed link signs in and returns to checkout", mika.url().endsWith("/checkout"), mika.url());
const used = await person(); await used.goto(confirm.link); check("a used link says so and offers the way in", used.url().includes("/login?error=link") && await shows(used, "already used")); await used.context().close();
{ const p = await person(); await p.goto(`${BASE}/?code=from-supabase`); check("an email link that lands on the homepage is still handled", p.url().includes("/login?error=browser"), p.url()); await p.context().close(); }
await mika.waitForSelector("text=Your details");
check("the cart came along", (await mika.textContent("main")).includes("Bernard") && (await mika.textContent("main")).includes("JOSH"));
check("name is filled in from the account", (await mika.inputValue("#name")) === "Mika Santos");
const cookies = await mika.context().cookies();
check("session cookie is hidden from scripts", cookies.filter((c) => c.name.includes("auth-token")).every((c) => c.httpOnly) && cookies.some((c) => c.name.includes("auth-token")));

/* ---------------------------------------------------------------- checkout */
check("deposit is 50% of ₱305, rounded up to a whole peso", (await mika.textContent('aside[aria-label="Order summary"]')).includes("₱153"));
await mika.fill("#phone", "12345"); await mika.click('aside button:has-text("Pay ₱153")');
check("bad phone number is explained", await mika.locator("text=Philippine mobile number").waitFor().then(() => true));
await mika.fill("#phone", "0917 123 4567"); await mika.fill("#notes", "Please wrap them separately");
await snap(mika, "checkout", true);
await mika.click('aside button:has-text("Pay ₱153")');
await mika.waitForURL("**/pay/cs_*");
const sid = mika.url().split("/pay/")[1];
let [order] = await sql`select o.*, u.id as uid from orders o join profiles u on u.id = o.user_id where u.email = ${EMAIL}`;
const pmSession = await (await fetch(`${STACK}/debug/session?id=${sid}`)).json();
check("PayMongo was asked for exactly the deposit, by GCash", pmSession.attributes.line_items[0].amount === 15300 && pmSession.attributes.payment_method_types[0] === "gcash");
check("order starts as pending payment", order.status === "pending_payment" && order.total === 30500 && order.deposit_due === 15300 && order.amount_paid === 0);

/* a browser coming back proves nothing */
await go(mika, `/checkout/return?order=${order.order_number}`);
check("the return page does not claim payment", await shows(mika, "Confirming your payment"));
[order] = await sql`select * from orders where id = ${order.id}`;
check("visiting the return page does not mark it paid", order.status === "pending_payment");

/* forged webhooks */
const secret = process.env.PAYMONGO_WEBHOOK_SECRET;
const event = (over = {}, live = false) => JSON.stringify({ event_type: "send.webhook", data: { type: "checkout_session.payment.paid", livemode: live, data: { id: sid, attributes: { payments: [{ id: "pay_forged", attributes: { status: "paid", amount: 15300, currency: "PHP", source: { type: "gcash" }, ...over } }] } } } });
const sig = (raw, key = secret, field = "te") => { const t = Math.floor(Date.now() / 1000); return `t=${t},te=${field === "te" ? createHmac("sha256", key).update(`${t}.${raw}`).digest("hex") : ""},li=${field === "li" ? createHmac("sha256", key).update(`${t}.${raw}`).digest("hex") : ""}`; };
const hook = async (raw, header) => { const r = await fetch(`${BASE}/api/webhooks/paymongo`, { method: "POST", headers: { "Content-Type": "application/json", ...(header ? { "Paymongo-Signature": header } : {}) }, body: raw }); return { status: r.status, ...(await r.json()) }; };
check("unsigned webhook is refused", (await hook(event())).status === 401);
check("webhook signed with the wrong secret is refused", (await hook(event(), sig(event(), "guess"))).status === 401);
check("altered webhook body is refused", (await hook(event({ amount: 1 }), sig(event()))).status === 401);
check("live-mode signature field is not accepted in test mode", (await hook(event(), sig(event(), secret, "li"))).status === 401);
const short = event({ amount: 100 });
check("a signed payment of the wrong amount is not applied", (await hook(short, sig(short))).outcome === "amount_mismatch");
[order] = await sql`select * from orders where id = ${order.id}`;
check("after all forgeries the order is still unpaid", order.status === "pending_payment" && order.amount_paid === 0);

/* failed attempt, then success through the webhook */
await mika.goto(`${STACK}/pay/${sid}/fail`);
await mika.click("#pay"); await mika.waitForURL("**/checkout/return*");
await mika.waitForSelector("text=Payment received");
[order] = await sql`select * from orders where id = ${order.id}`;
check("signed webhook confirms the deposit", order.status === "down_payment_received" && order.amount_paid === 15300 && order.balance === 15200);
await snap(mika, "payment-received");
const real = (await (await fetch(`${STACK}/debug/session?id=${sid}`)).json()).webhook;
const again = await Promise.all([1, 2, 3].map(() => hook(real, sig(real))));
[order] = await sql`select * from orders where id = ${order.id}`;
check("replayed webhooks change nothing", again.every((r) => r.outcome === "duplicate") && order.amount_paid === 15300);
check("the cart is empty after ordering", (await mika.api("GET", "/api/cart")).body.items.length === 0);

/* ---------------------------------------------------------------- tampering with a real session */
const design = (await sql`select snapshot from order_items where order_id = ${order.id} order by position limit 1`)[0].snapshot.design;
const place = (over) => ({ checkoutKey: crypto.randomUUID(), items: [{ productSlug: "customized-name-keychain", variantKey: "standard", design, quantity: 1, price: 1, unit: 1, ...over.item }], name: "Mika Santos", email: EMAIL, phone: "09171234567", notes: "", method: "gcash", payInFull: false, total: 1, deposit: 1, ...over.body });
let r = await mika.api("POST", "/api/checkout", place({}));
let [o2] = await sql`select * from orders where order_number = ${r.body.orderNumber}`;
check("prices sent by the browser are ignored", r.status === 200 && o2.total === 4500 && o2.deposit_due === 2300);
r = await mika.api("POST", "/api/checkout", place({ item: { productSlug: "coffee-cups-clicker", variantKey: "face", design: { generator: "preset", text: "", font: "fredoka-one", colors: { body: "wood" }, accessory: "split-ring" } } }));
check("a photo product can be ordered", r.status === 200, JSON.stringify(r));
await go(mika, `/account/orders/${r.body.orderNumber}`); check("its order page shows the picture and version", await mika.waitForSelector("main ul li img").then(() => true, () => false) && await shows(mika, "With a face"));
const twice = place({});
const pair = await Promise.all([mika.api("POST", "/api/checkout", twice), mika.api("POST", "/api/checkout", twice)]);
const sameKey = await sql`select count(*)::int as n from orders where checkout_key = ${twice.checkoutKey}`;
check("pressing pay twice makes one order", sameKey[0].n === 1 && pair.some((p) => p.status === 200), JSON.stringify(pair));
for (const [name, over] of [
  ["negative quantity", { item: { quantity: -5 } }], ["huge quantity", { item: { quantity: 400 } }], ["unknown product", { item: { productSlug: "gold-bar" } }],
  ["unknown color", { item: { design: { ...design, colors: { letters: "neon", plate: "white" } } } }], ["unprintable text", { item: { design: { ...design, text: "😀😀" } } }],
  ["name too long", { item: { design: { ...design, text: "WWWWWWWWWWWWWWW" } } }], ["empty cart", { body: { items: [] } }], ["in-person payment while it's off", { body: { method: "in-person" } }],
]) { r = await mika.api("POST", "/api/checkout", place(over)); check(`checkout refuses ${name}`, r.status >= 400 && r.status < 500 && typeof r.body.error === "string", JSON.stringify(r)); }
const cross = await fetch(`${BASE}/api/checkout`, { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://evil.example", Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") }, body: JSON.stringify(place({})) });
check("requests from another site are refused", cross.status === 403);
const item = (await sql`select id from order_items where order_id = ${order.id} order by position`).map((x) => x.id);
for (const [m, u] of [["GET", `/api/admin/models/${item[0]}`], ["POST", `/api/admin/models/${item[0]}`], ["GET", `/api/admin/models/${item[0]}/plate`], ["POST", "/api/admin/upload"], ["POST", "/api/admin/products"], ["POST", "/api/admin/rings"]]) check(`customer can't call ${m} ${u.replace(item[0], "…")}`, (await mika.api(m, u)).status === 403);
await go(mika, "/admin/orders"); check("customer is sent away from admin pages", new URL(mika.url()).pathname === "/account");
r = await fetch(`${BASE}/admin`, { redirect: "manual" }); check("visitor is sent to sign in from admin", r.status === 307 && r.headers.get("location").includes("/login"));
check("visitor can't read the cart API", (await fetch(`${BASE}/api/cart`)).status === 401);
r = await fetch(`${BASE}/login?next=https://evil.example`); check("open redirects are ignored", !(await r.text()).includes('value="https://evil.example"'));

const ben = await person(); const BEN = `ben.${run}@example.com`;
await register(ben, BEN, "Ben Cruz"); await ben.goto((await mail(BEN, "Confirm your")).link);
check("a new account lands on its own page", ben.url().endsWith("/account"), ben.url());
{ const p = await person(); await go(p, "/register"); await p.fill("#name", "Ben Again"); await p.fill("#email", BEN); await p.fill("#password", PASS); await p.click('button:has-text("Create account")'); await p.waitForSelector("text=Check " + BEN);
  await p.waitForTimeout(500); check("signing up twice tells only the owner, by email", !!(await mail(BEN, "You already have"))); await p.context().close(); }
await go(ben, "/orders"); check("a customer without orders sees an empty orders page", await shows(ben, "You haven't ordered yet"));
{ const p = await person(); await go(p, "/orders"); check("visitors are asked to log in on the orders page", await shows(p, "Log in to follow your orders")); await snap(p, "orders-visitor"); await go(p, "/account/orders"); check("the old orders address still leads there", p.url().includes("/login?next=%2Faccount%2Forders")); await p.context().close(); }
await go(ben, `/account/orders/${order.order_number}`); check("another customer can't open the order", await shows(ben, "This page isn't here"));
check("another customer can't pay it", (await ben.api("POST", `/api/orders/${order.order_number}/pay`, { method: "gcash", amount: "balance" })).status === 404);
check("another customer can't poll it", (await ben.api("GET", `/api/orders/${order.order_number}/status`)).status === 404);

/* ---------------------------------------------------------------- customer dashboard */
await go(mika, "/account"); check("overview greets by name", await shows(mika, "Hello, Mika")); await snap(mika, "account", true);
await go(mika, `/account/orders/${order.order_number}`); check("order page shows progress and balance", await shows(mika, "Remaining balance")); await snap(mika, "account-order", true);
await go(mika, "/customize/clicker"); await mika.waitForSelector("#design-text"); await mika.fill("#design-text", "K"); await mika.waitForTimeout(300); await mika.click('aside button:has-text("Save")'); await mika.waitForSelector("text=Design saved");
await go(mika, "/account/designs"); await mika.waitForSelector("main ul li h2"); check("saved design is listed", (await mika.locator("main ul li h2").first().textContent()) === "K");
const [saved] = await sql`select id from saved_designs where user_id = ${order.user_id}`;
await go(ben, `/customize/clicker?saved=${saved.id}`); await ben.waitForSelector("#design-text"); check("saved designs are private", (await ben.inputValue("#design-text")) !== "K");
await mika.click('a:has-text("Open")'); await mika.waitForSelector("#design-text"); check("saved design reopens", (await mika.inputValue("#design-text")) === "K");
await go(mika, "/account/profile"); await mika.fill("#phone", "0918 222 3333"); await mika.click('button:has-text("Save profile")'); await mika.waitForSelector("text=Profile saved"); check("profile saves", true);
await go(mika, "/account/payments"); check("payment history has the reference", await shows(mika, "pay_"));

/* ---------------------------------------------------------------- administrator */
const boss = await person({ bypassCSP: true }); const BOSS = `boss.${run}@example.com`; // photos come from the stand-in over plain http
await register(boss, BOSS, "Shop Owner"); await sql`select public.grant_admin(${BOSS})`; await boss.goto((await mail(BOSS, "Confirm your")).link);
{ const p = await person(); await go(p, "/login"); await p.fill("#email", BOSS); await p.fill("#password", PASS); await p.click('form button:has-text("Log in")'); await p.waitForURL("**/admin"); check("administrators land in the dashboard after logging in", true); await p.context().close(); }
await go(boss, "/admin"); check("admin overview loads", await shows(boss, "Verified payments")); await snap(boss, "admin", true);
await go(boss, `/admin/orders?q=${order.order_number}`); await shows(boss, order.order_number); check("admin finds the order", (await boss.locator("tbody tr").count()) === 1);
await go(boss, "/admin/orders?q=josh"); await shows(boss, "JOSH"); check("admin can search by printed name", (await boss.locator("tbody tr").count()) >= 1);
await go(boss, `/admin/orders/${order.id}`); await snap(boss, "admin-order", true);
const [zip] = await Promise.all([boss.waitForEvent("download"), boss.locator('button:has-text("Download print files")').first().click()]);
const zipBytes = readFileSync(await zip.path());
check("STL zip comes from the Python service", zipBytes.subarray(0, 2).toString() === "PK" && zipBytes.includes("Bernard_plate.stl") && zipBytes.includes("Bernard_letters.stl"));
if (shots) writeFileSync(path.join(shots, "bernard.zip"), zipBytes);
await boss.locator('button:has-text("Save to storage")').nth(1).click(); await boss.waitForSelector("text=JOSH_body.stl");
const [m] = await sql`select models, snapshot from order_items where id = ${item[1]}`;
check("models are stored with measurements", m.models.parts.length === 3 && m.models.parts.every((p) => p.watertight));
check("STL size matches the size the customer was shown", Math.abs(m.models.parts.find((p) => p.role === "body").size_mm[0] - m.snapshot.sizeMm[0]) < 0.11, JSON.stringify([m.models.parts[0].size_mm, m.snapshot.sizeMm]));
const link = await boss.request.get(`${BASE}/api/admin/models/${item[1]}/body`);
check("admin downloads through a signed link", link.status() === 200 && link.url().includes("token=") && link.headers()["content-disposition"].includes("JOSH_body.stl"));
check("a clicker comes with its two-color keys file", m.models.keys?.file === "JOSH_buttons_with_letters.3mf" && await shows(boss, "JOSH_buttons_with_letters.3mf") && await shows(boss, "Filament 1 is the button"));
const keysFile = await boss.request.get(`${BASE}/api/admin/models/${item[1]}/keys`), keysBytes = await keysFile.body();
check("the two-color file downloads too", keysFile.status() === 200 && keysFile.headers()["content-disposition"].includes("JOSH_buttons_with_letters.3mf") && keysBytes.subarray(0, 2).toString() === "PK" && keysBytes.includes("Metadata/model_settings.config"));
check("the storage bucket is private", (await fetch(`${STACK}/storage/v1/object/production-models/${m.models.parts[0].path}`)).status === 403);
await boss.click('button:has-text("Inspect 3D model")'); await boss.waitForSelector("[role=dialog] canvas"); await boss.waitForTimeout(2500); await snap(boss, "admin-glb"); await boss.keyboard.press("Escape");
const step = async (label) => { await boss.locator(`main button:has-text("${label}")`).first().click(); };
await step("Confirm order"); await boss.waitForSelector("text=is now Confirmed"); await step("Start production"); await boss.waitForSelector("text=is now In Production"); 
/* the customer has the orders page open while the shop works */
await go(mika, "/orders"); check("orders page shows the stage", await shows(mika, "Next: Ready for Pickup") && await shows(mika, order.order_number)); await snap(mika, "orders-progress", true);
await mika.waitForTimeout(2500);
await boss.fill('input[name="note"]', "It came out great!"); await step("Mark ready for pickup"); await boss.waitForSelector("text=is now Ready for Pickup");
check("order moves through production", true);
check("the shop is told that the customer was emailed", await shows(boss, `Emailed ${EMAIL}`, "[data-sonner-toast]"));
const pickup = await mail(EMAIL, "Ready for Pickup");
check("the ready email says what to bring", pickup?.text.includes("It came out great! Bring your order number and the remaining ₱152") && pickup.link.endsWith(`/account/orders/${order.order_number}`), JSON.stringify(pickup?.text));
if (shots) writeFileSync(path.join(shots, "email-ready.html"), pickup.html);
await mika.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
check("an open orders page updates by itself", await shows(mika, "It came out great!") && await mika.locator('section[aria-label="Ready for pickup"]').count() === 1);
check("and says so in a message", await shows(mika, "Ready for Pickup", "[data-sonner-toast]")); await snap(mika, "orders-ready", true);
check("news is marked as read once seen", await mika.waitForFunction(() => !document.querySelector("header nav")?.textContent.includes("new"), null, { timeout: 9000 }).then(() => true, () => false) && (await sql`select count(*)::int as n from notifications where user_id = ${order.user_id} and read_at is null`)[0].n === 0);
await go(mika, "/shop"); check("every other page shows the pickup banner", await shows(mika, `Order ${order.order_number} is ready for pickup`, "[role=status]")); await snap(mika, "pickup-banner");
await go(mika, `/account/orders/${order.order_number}`); check("the order page has the pickup details and the updates", await shows(mika, "₱152 left to pay") && await shows(mika, "Updates")); await snap(mika, "order-ready", true);
check("other customers see none of it", (await ben.api("GET", "/api/session")).body.updates.ready.length === 0 && !(await ben.api("GET", "/api/session")).body.updates.latest);
await boss.waitForSelector('button:has-text("Record pickup")'); await step("Record pickup");
check("pickup is blocked while money is owed", await boss.locator("text=The balance must be paid before pickup").waitFor().then(() => true));
/* customer pays the balance online with Maya */
await go(mika, `/account/orders/${order.order_number}`); await mika.click('button:has-text("Pay with Maya")'); await mika.waitForURL("**/pay/cs_*");
const bal = await (await fetch(`${STACK}/debug/session?id=${mika.url().split("/pay/")[1]}`)).json();
check("balance checkout is for the remaining ₱152 by Maya", bal.attributes.line_items[0].amount === 15200 && bal.attributes.payment_method_types[0] === "paymaya");
const oldLink = mika.url();
await go(mika, `/account/orders/${order.order_number}`); await mika.click('button:has-text("Pay with GCash")'); await mika.waitForURL((u) => u.href.includes("/pay/cs_") && u.href !== oldLink);
check("switching method closes the first payment link", (await (await fetch(oldLink)).text()).includes("expired"));
/* PayMongo took the money but the webhook never arrived: the return page asks PayMongo itself */
await mika.goto(`${mika.url()}/silent`); await mika.waitForSelector("text=Payment received");
[order] = await sql`select * from orders where id = ${order.id}`;
check("a lost webhook is recovered by asking PayMongo", order.balance === 0);
check("a fully paid order can't be paid again", (await mika.api("POST", `/api/orders/${order.order_number}/pay`, { method: "gcash", amount: "balance" })).status === 409);
await go(boss, `/admin/orders/${order.id}`); await step("Record pickup"); await boss.waitForSelector("text=is now Completed"); check("pickup is recorded once paid", true);
/* manual payment on the second order */
await go(boss, `/admin/orders/${o2.id}`); await boss.selectOption("#method", "gcash"); await boss.check('input[name=seen]'); await step("Record payment");
check("manual GCash payment needs a reference", await boss.locator("text=Enter the GCash reference number").waitFor().then(() => true));
await fetch(`${STACK}/debug/brevo?down=1`);
await boss.fill("#reference", "1234567890"); await step("Record payment"); await boss.waitForSelector("text=₱23 recorded");
check("a failed email is reported and doesn't undo the payment", await shows(boss, "didn't go out", "[data-sonner-toast]")); await fetch(`${STACK}/debug/brevo?down=0`);
[o2] = await sql`select * from orders where id = ${o2.id}`; check("recorded deposit moves the order on", o2.status === "down_payment_received" && o2.amount_paid === 2300);
/* settings that customers see */
await go(boss, "/admin/payments"); await snap(boss, "admin-payments", true); await boss.fill("#percent", "30"); await step("Save payment settings"); await boss.waitForSelector("text=Payment settings saved");
await go(boss, "/admin/settings"); await boss.fill("#announcement", `Hello ${run}`); await step("Save website settings"); await boss.waitForSelector("text=Website settings saved");
await go(boss, "/admin/pickup"); await boss.fill("#name", "Test counter"); await boss.fill("#hours", "Mon to Fri: 3 PM to 5 PM"); await step("Save pickup details"); await boss.waitForSelector("text=Pickup details saved");
await go(boss, "/admin/colors"); await snap(boss, "admin-colors", true);
const white = boss.locator('li:has(input[value="White"])'); await white.locator("input[name=available]").uncheck(); await white.locator('button:has-text("Save")').click(); await boss.waitForSelector("text=White saved");
await go(ben, "/customize/customized-name-keychain"); await ben.waitForSelector("#design-text");
check("announcement, stock changes reach customers at once", (await ben.textContent("body")).includes(`Hello ${run}`) && (await ben.locator('[role=radio][aria-label="White, out of stock"]').getAttribute("aria-disabled")) === "true");
r = await mika.api("POST", "/api/checkout", place({ item: { design: { ...design, colors: { letters: "white", plate: "grape" } } } })); check("server refuses an out-of-stock color", r.status === 409 && r.body.error.includes("White is out of stock"), JSON.stringify(r));
r = await mika.api("POST", "/api/checkout", place({ item: { design: { ...design, colors: { letters: "red", plate: "sakura-pink" } } } })); const [o3] = await sql`select * from orders where order_number = ${r.body.orderNumber}`;
check("new orders use the new 30% deposit", o3?.deposit_due === 1400, JSON.stringify(r)); check("old orders keep their terms", Number((await sql`select deposit_percent from orders where id = ${o2.id}`)[0].deposit_percent) === 50);
await white.locator("input[name=available]").check(); await white.locator('button:has-text("Save")').click(); await boss.waitForTimeout(600);
/* cancelling: a customer's own order, and only while nothing has been paid */
const cancel = (p, number) => p.api("POST", `/api/orders/${number}/cancel`), cancelButton = (number) => mika.locator(`main button[aria-label="Cancel order ${number}"]`);
const newOrder = async () => { const x = await mika.api("POST", "/api/checkout", place({ item: { design: { ...design, colors: { letters: "red", plate: "sakura-pink" } } } })); return (await sql`select o.*, p.checkout_session_id as sid from orders o left join payments p on p.order_id = o.id where o.order_number = ${x.body.orderNumber}`)[0]; };
const orderNow = async (o) => (await sql`select status, amount_paid from orders where id = ${o.id}`)[0];
{ const c1 = await newOrder();
  check("another customer can't cancel an order", (await cancel(ben, c1.order_number)).status === 404); check("nor can a visitor", (await fetch(`${BASE}/api/orders/${c1.order_number}/cancel`, { method: "POST" })).status === 401);
  check("nor can another website, in the customer's name", (await fetch(`${BASE}/api/orders/${c1.order_number}/cancel`, { method: "POST", headers: { Origin: "https://evil.example" } })).status === 403);
  r = await cancel(mika, o2.order_number); check("an order with a payment can't be cancelled", r.status === 409 && r.body.error.includes("already received a payment") && (await orderNow(o2)).status === "down_payment_received", JSON.stringify(r));
  await go(mika, "/orders"); await cancelButton(c1.order_number).waitFor(); check("My Orders offers it on unpaid orders only", (await cancelButton(o2.order_number).count()) === 0 && await shows(mika, o2.order_number)); await snap(mika, "orders-cancel", true);
  await cancelButton(c1.order_number).click(); check("it asks first", await shows(mika, "this can't be undone", "[role=dialog]")); await snap(mika, "cancel-dialog");
  await mika.click('[role=dialog] button:has-text("Keep order")'); await mika.waitForSelector("[role=dialog]", { state: "detached" }); check("keeping the order changes nothing", (await orderNow(c1)).status === "pending_payment");
  await cancelButton(c1.order_number).click(); await mika.click('[role=dialog] button:has-text("Yes, cancel order")');
  check("the customer is told once", await shows(mika, `${c1.order_number}: Cancelled`, "[data-sonner-toast]") && (await mika.locator("[data-sonner-toast]").count()) === 1); check("a cancelled order moves to past orders", await mika.waitForFunction((n) => [...document.querySelectorAll('section[aria-labelledby="past"] li')].some((l) => l.innerText.includes(n) && l.innerText.includes("Cancelled")), c1.order_number, { timeout: 8000 }).then(() => true, () => false)); await snap(mika, "orders-cancelled", true);
  const [log] = await sql`select note, actor_id from order_status_history where order_id = ${c1.id} and to_status = 'cancelled'`;
  check("the order is cancelled, and the history says by whom", (await orderNow(c1)).status === "cancelled" && log.note === "Cancelled by the customer" && log.actor_id === c1.user_id);
  check("its payment link is closed", (await (await fetch(`${STACK}/pay/${c1.sid}`)).text()).includes("expired") && (await sql`select count(*)::int as n from payments where order_id = ${c1.id} and status = 'pending'`)[0].n === 0);
  r = await mika.api("POST", `/api/orders/${c1.order_number}/pay`, { method: "gcash", amount: "deposit" }); check("a cancelled order can't be paid", r.status === 409 && r.body.error.includes("cancelled"), JSON.stringify(r));
  check("an email confirms it", !!(await mail(EMAIL, `${c1.order_number}: Cancelled`)));
  await go(mika, `/account/orders/${c1.order_number}?placed=1`); check("its page says so, and asks for nothing", await shows(mika, "This order was cancelled") && await shows(mika, "There's nothing to pay") && !(await mika.innerText("main")).includes("Your order is in") && (await mika.locator("#pay").count()) === 0 && (await cancelButton(c1.order_number).count()) === 0); await snap(mika, "order-cancelled", true);
  await go(boss, `/admin/orders/${c1.id}`); check("the shop sees who cancelled it, and that nothing is owed", await shows(boss, "Cancelled by the customer") && !(await boss.innerText("main")).includes("Still owed")); await snap(boss, "admin-cancelled", true);
  const c2 = await newOrder(), many = await Promise.all([1, 2, 3].map(() => cancel(mika, c2.order_number)));
  check("pressing it three times cancels once", many.every((x) => x.status === 200) && (await sql`select count(*)::int as n from order_status_history where order_id = ${c2.id} and to_status = 'cancelled'`)[0].n === 1, JSON.stringify(many));
  const c3 = await newOrder(); await fetch(`${STACK}/pay/${c3.sid}/silent`, { redirect: "manual" }); r = await cancel(mika, c3.order_number); const kept = await orderNow(c3);
  check("money that arrived a moment ago stops the cancel", r.status === 409 && kept.status === "down_payment_received" && kept.amount_paid === c3.deposit_due, JSON.stringify([r, kept])); }
/* products: a photo product from nothing to a paid order */
const photo = async (color) => ({ name: "from phone.jpg", mimeType: "image/jpeg", buffer: await sharp({ create: { width: 3000, height: 2000, channels: 3, background: color } }).jpeg().toBuffer() });
await go(boss, "/admin/products"); await snap(boss, "admin-products", true); await boss.click('a:has-text("Add product")'); await boss.waitForURL("**/admin/products/new"); await boss.waitForSelector("#name");
const NAME = `Panda ${run}`, slug = `panda-${run}`;
await boss.fill("#name", NAME); await boss.fill("#price", "120.50"); await boss.selectOption("#category", "new"); await boss.fill("#new-category", `Pets ${run}`); await boss.fill("#short", "A clicky panda");
await step("Publish to the shop"); check("a product without a photo can't be published", await boss.waitForSelector("text=Add a photo before you publish").then(() => true)); check("and the form keeps what was typed", (await boss.inputValue("#name")) === NAME && (await boss.inputValue("#price")) === "120.50");
await boss.setInputFiles("#photo-files", [await photo("#202638"), await photo("#e9b7c4")]); await boss.waitForFunction(() => document.querySelectorAll('input[aria-label^="Describe photo"]').length === 2);
const stored = await boss.locator('li:has(input[aria-label="Describe photo 1"]) img').first().evaluate((i) => [i.naturalWidth, i.naturalHeight, i.src]);
check("phone photos are made smaller before they're sent", stored[0] === 1600 && stored[1] === 1067, stored.join());
{ const small = await boss.evaluate((src) => new Promise((done) => { const i = new Image(); i.onload = () => done(i.naturalWidth); i.onerror = () => done(0); i.src = src; }), stored[2].replace("-l.", "-s.")); check("and a small copy is kept for cards", /-l\.webp$/.test(stored[2]) && small === 640, `${small} ${stored[2]}`); }
await step("Add version"); await boss.fill('[aria-label="Name of version 1"]', "Sleepy"); await step("Add version"); await boss.fill('[aria-label="Name of version 2"]', "Awake"); await boss.fill('[aria-label="Price difference of version 2"]', "15");
await step("Add version"); await boss.fill('[aria-label="Name of version 3"]', "Winking"); await boss.locator('li:has([aria-label="Name of version 3"]) input[type=checkbox]').uncheck();
await boss.selectOption('[aria-label="Version shown in photo 2"]', { label: "Awake" });
const addOption = (name) => boss.locator('section:has(h2:text-is("Options")) button', { hasText: new RegExp(`^${name}$`) }).last().click();
await addOption("Color"); await boss.fill("#label-0", "Ears"); await boss.locator('label:has-text("Only these") input').check(); await boss.locator('button[aria-pressed]:has-text("Red")').click(); await boss.selectOption('[id^="start-"]', { label: "Red" });
await addOption("Keychain ring"); await boss.waitForSelector('[aria-label="Choice 1 of Keychain ring"], [aria-label^="Choice 1 of"]');
await boss.locator('button:has-text("Add choice")').click(); const ringName = `Ball chain ${run}`; const rings = await boss.locator('[aria-label^="Choice "]').count(); await boss.locator('[aria-label^="Choice "]').last().fill(ringName); await boss.locator(`[aria-label="Extra charge for ${ringName}"]`).fill("10");
await boss.locator(`li:has([aria-label="Extra charge for ${ringName}"]) input[type=file]`).last().setInputFiles(await photo("#8fcbee")); await boss.waitForSelector(`[aria-label="Remove the photo of ${ringName}"]`);
await addOption("Pick-one list"); await boss.fill("#label-2", "Gift box"); await boss.locator('[aria-label^="Choice 1 of"]').fill("No box"); await boss.locator('button:has-text("Add choice")').click(); await boss.locator('[aria-label^="Choice 2 of"]').fill("Kraft box"); await boss.locator('[aria-label="Extra charge for Kraft box"]').fill("20");
await snap(boss, "admin-product-new", true);
await step("Save as draft"); await boss.waitForURL(/admin\/products\/[0-9a-f-]{36}/); check("a new product starts as a draft customers can't see", (await fetch(`${BASE}/product/${slug}`)).status === 404);
await boss.waitForSelector("#slug"); await step("Publish to the shop"); await boss.waitForSelector("text=is now in the shop"); await snap(boss, "admin-product-edit", true);
const [made] = await sql`select p.*, (select jsonb_agg(o.key order by o.sort_order) from customization_options o where o.product_id = p.id) as keys, (select count(*)::int from product_variants v where v.product_id = p.id) as versions from products p where slug = ${slug}`;
check("everything typed is stored", made.base_price === 12050 && made.images.length === 2 && !!made.images[1].variant && made.versions === 3 && made.keys.join() === "ears,accessory,gift-box", JSON.stringify([made.base_price, made.images, made.keys]));
const cara = await person({ bypassCSP: true }); await go(cara, `/product/${slug}`); check("the product is in the shop with its price and versions", await shows(cara, "₱120.50") && await shows(cara, "₱135.50") && await shows(cara, "Out of stock")); await snap(cara, "product-photo", true);
await go(cara, `/shop?category=pets-${run}`); check("and in its new category", (await cara.locator("article").count()) === 1);
await go(cara, `/customize/${slug}`); await cara.waitForSelector('button:has-text("Awake")'); const pic = () => cara.locator('section[aria-label="Preview"] img').first().getAttribute("src"); const firstPic = await pic();
await cara.click('button:has-text("Awake")'); check("choosing a version shows its photo", (await pic()) !== firstPic && (await pic()) === made.images[1].url);
check("a version that's out of stock can't be chosen", await cara.locator('button:has-text("Winking")').isDisabled()); check("only the offered colors are there", (await cara.locator('[role=radiogroup][aria-label="Ears color"] [role=radio]').count()) === 2);
await cara.click(`button:has-text("${ringName}")`); await cara.click('button:has-text("Kraft box")'); check("the price adds up (120.50 + 15 + 10 + 20)", await shows(cara, "₱165.50", "aside")); await snap(cara, "studio-new-product");
await cara.click('aside button:has-text("Add to cart")'); await cara.waitForSelector("[role=dialog] >> text=Kraft box"); check("the cart lists every choice", await shows(cara, ringName, "[role=dialog]") && await shows(cara, "Awake", "[role=dialog]")); await cara.context().close();
const panda = { productSlug: slug, variantKey: made.images[1].variant, design: { generator: "preset", text: "", font: "fredoka-one", colors: { ears: "red" }, accessory: "silver-chain", choices: { "gift-box": "nothing-like-this" } } };
r = await mika.api("POST", "/api/checkout", place({ item: panda })); check("the server refuses a made-up choice", r.status === 409 && r.body.error.includes("gift box"), JSON.stringify(r));
panda.design.colors.ears = "grape"; r = await mika.api("POST", "/api/checkout", place({ item: panda })); check("and a color this product doesn't come in", r.status === 409 && r.body.error.includes("doesn't come in Grape"), JSON.stringify(r));
const kraft = (await sql`select config from customization_options where product_id = ${made.id} and key = 'gift-box'`)[0].config.choices.find((c) => c.label === "Kraft box").key;
panda.design.colors.ears = "red"; panda.design.choices["gift-box"] = kraft; r = await mika.api("POST", "/api/checkout", place({ item: panda }));
const [o4] = await sql`select o.total, i.snapshot from orders o join order_items i on i.order_id = o.id where o.order_number = ${r.body.orderNumber}`; check("an order for it has the right price and choices", o4?.total === 15550 && o4.snapshot.choices[0].name === "Kraft box" && o4.snapshot.photo === made.images[1].url, JSON.stringify(o4));
/* one ring list for the whole shop */
boss.on("dialog", (d) => d.accept()); await boss.locator('button:has-text("Rings,")').click(); await step("Use on every product"); await boss.waitForSelector("text=use this ring list now");
const lists = await sql`select jsonb_array_length(config->'choices') as n from customization_options o join products p on p.id = o.product_id where o.key = 'accessory' and p.status <> 'archived'`; check("one press puts the ring list on every product", lists.length > 3 && lists.every((l) => l.n === rings), JSON.stringify(lists));
/* the owner adds a color of a ring */
{ const [key] = await sql`select id from products where slug = 'customized-name-keychain'`; const o = await boss.context().newPage(); o.on("dialog", (d) => d.accept()); await go(o, `/admin/products/${key.id}`); await o.locator('button:has-text("Rings,")').click();
  await o.click('[aria-label="Add a color of Swivel clip"]'); const boxes = o.locator('li:has(> div > span > [aria-label="Extra charge for every Swivel clip"]) [aria-label^="Choice "]'); check("Add color opens an empty row at the same price", (await boxes.count()) === 2 && (await boxes.last().inputValue()) === "" && await boxes.last().isVisible());
  await o.click('button:has-text("Save changes")'); check("a color needs a name", await o.waitForSelector("text=Name every choice").then(() => true, () => false));
  await boxes.last().fill("Hot Pink"); await o.locator('li:has(> div > span > [aria-label="Extra charge for every Swivel clip"]) ul > li').last().locator("input[type=file]").setInputFiles(await photo("#ce4683")); await o.waitForSelector('[aria-label="Remove the photo of Swivel clip, Hot Pink"]');
  await o.click('button:has-text("Save changes")'); await o.waitForSelector("text=Customers see the changes now"); const [saved] = await sql`select config from customization_options where product_id = ${key.id} and key = 'accessory'`; const pink = saved.config.choices.find((c) => c.label === "Swivel clip, Hot Pink"); check("and is saved under its kind", pink?.group === "Swivel clip" && pink.amount === 500 && !!pink.image, JSON.stringify(pink));
  await o.close(); const c = await person(); await go(c, "/customize/customized-name-keychain"); await c.click('button[aria-pressed]:has-text("Swivel clip")'); check("customers then choose between two colors", (await c.locator('[role=radiogroup][aria-label="Swivel clip color"] [role=radio]').count()) === 2); await c.click('[aria-label="Swivel clip color"] [aria-label="Hot Pink"]'); check("and pay the same 5 pesos", /Swivel clip, Hot Pink[\s\S]*Total\s*₱40/.test(await c.innerText('aside[aria-label="Design summary"]'))); await snap(c, "studio-ring-colors"); await c.context().close(); }
/* the roll-on holder: hidden until the owner gives it a price */
{ const [h] = await sql`select id, status from products where slug = 'customized-roll-on-holder'`; check("the holder waits for a price", h.status === "draft" && (await fetch(`${BASE}/product/customized-roll-on-holder`)).status === 404);
  const o = await boss.context().newPage(); o.on("dialog", (d) => d.accept()); await go(o, `/admin/products/${h.id}`); await o.waitForSelector("#price"); await o.click('button:has-text("Publish to the shop")'); check("it can't be sold for nothing", await o.waitForSelector("text=Set a price before you publish").then(() => true, () => false)); await snap(o, "admin-holder", true);
  await o.fill("#price", "85"); await o.locator('button:has-text("Top")').click(); await o.fill('[aria-label="Extra charge for Heart top"]', "15"); await o.click('button:has-text("Publish to the shop")'); await o.waitForSelector("text=is now in the shop"); await o.close();
  const c = await person({ bypassCSP: true }); await go(c, "/customize/customized-roll-on-holder"); await c.waitForSelector("canvas"); await c.fill("#design-text", "Rol"); const sum = () => c.innerText('aside[aria-label="Design summary"]');
  await c.waitForFunction(() => /Total\s*₱100/.test(document.querySelector('aside[aria-label="Design summary"]').innerText)); check("heart top costs what the owner set", /Printed size\s*112 × 25 × 26 mm/.test(await sum()) && (await sum()).includes("Heart\n"), await sum()); await c.waitForTimeout(1800); await snap(c, "studio-holder");
  await c.click('button:has-text("Side tab")'); await c.waitForFunction(() => /Total\s*₱85/.test(document.querySelector('aside[aria-label="Design summary"]').innerText)); check("a side tab has no heart color to pick", !/\nHeart\n/.test(await sum()) && (await c.locator('[role=tab]:has-text("Heart")').count()) === 0, await sum()); await c.click('button:has-text("Dancing Script")'); await c.click('button:has-text("Name only")'); await c.waitForTimeout(1800); await snap(c, "studio-holder-side");
  await c.click('[aria-label="Preview type"] button:has-text("2D")'); await c.waitForTimeout(300); await snap(c, "studio-holder-2d"); await go(c, "/product/customized-roll-on-holder"); await snap(c, "product-holder", true); await c.context().close();
  const design = { generator: "roll-on-holder", text: "Rol", font: "caveat", colors: { body: "pink", cap: "sakura-pink", heart: "pink", letters: "white" }, accessory: "silver-chain", choices: { top: "heart", flower: "flower" } };
  r = await mika.api("POST", "/api/checkout", place({ item: { productSlug: "customized-roll-on-holder", variantKey: "standard", design: { ...design, choices: { top: "star", flower: "flower" } } } })); check("the server refuses a top that doesn't exist", r.status === 409, JSON.stringify(r));
  r = await mika.api("POST", "/api/checkout", place({ item: { productSlug: "customized-roll-on-holder", variantKey: "standard", design } })); const [ord] = await sql`select o.id, o.total, i.id as item from orders o join order_items i on i.order_id = o.id where o.order_number = ${r.body.orderNumber}`; check("a holder can be ordered at the right price", ord?.total === 10000, JSON.stringify(r));
  const w = await boss.context().newPage(); await go(w, `/admin/orders/${ord.id}`); check("the shop is told how to print it", await shows(w, "_body_with_name.3mf")); await snap(w, "admin-order-holder", true);
  const got = await w.evaluate(async (id) => { const x = await fetch(`/api/admin/models/${id}`); const t = new TextDecoder("latin1").decode(await x.arrayBuffer()); return [x.status, ["Rol_body_with_name.3mf", "Rol_cap.stl", "Rol_heart.stl", "Rol_preview.glb"].filter((n) => t.includes(n)).length]; }, ord.item); check("and gets its print files", got.join() === "200,4", got.join()); await w.close(); }
await step("Archive product"); await boss.waitForSelector("text=is archived"); check("archived product disappears", (await fetch(`${BASE}/product/${slug}`)).status === 404);
/* a product drawn in 3D keeps the parts its model needs */
await go(boss, "/admin/products/new"); await boss.waitForSelector("#name"); await boss.click('[role=radio]:has-text("Name keychain")'); await boss.fill("#name", `Mini keychain ${run}`); await boss.fill("#price", "28.50"); await step("Publish to the shop"); await boss.waitForURL(/admin\/products\/[0-9a-f-]{36}/);
await go(ben, `/product/mini-keychain-${run}`); check("a generated product can still be added", await shows(ben, "₱28.50"));
const [mini] = await sql`select id from products where slug = ${`mini-keychain-${run}`}`;
r = await boss.api("POST", "/api/admin/products", { id: mini.id, generator: "name-keychain", name: "Mini", slug: `mini-keychain-${run}`, category: "", newCategory: "Keychains", price: 2850, short: "", description: "", status: "active", available: true, days: [3, 5], maxQuantity: 10, position: null, images: [], variants: [], options: [] });
check("its 3D parts can't be removed", r.status === 400 && r.body.error.includes("part of the 3D model"), JSON.stringify(r)); await sql`update products set status = 'archived' where id = ${mini.id}`;
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const up = (bytes, name) => boss.evaluate(async ([b, n]) => { const f = new FormData(); f.set("file", new File([Uint8Array.from(b)], n, { type: "image/png" })); return (await fetch("/api/admin/upload", { method: "POST", body: f })).status; }, [[...bytes], name]);
check("image upload works", (await up(png, "a.png")) === 200); check("a script renamed to .png is refused", (await up(Buffer.from("<script>alert(1)</script>"), "b.png")) === 415);
await go(boss, "/admin/activity"); check("changes are in the activity log", await shows(boss, "Save payment settings")); 
for (const p of ["categories", "options", "customers"]) { await go(boss, `/admin/${p}`); check(`admin ${p} page loads`, await boss.waitForSelector("h1", { timeout: 8000 }).then(() => true, () => false)); }
await sql`update payment_settings set deposit_percent = 50`;

/* ---------------------------------------------------------------- password reset and sign out */
await go(ben, "/forgot-password"); await ben.fill("#email", BEN); await ben.click('button:has-text("Send reset link")'); await ben.waitForSelector("text=reset link is on its way");
await ben.goto((await mail(BEN, "Reset your")).link); check("reset link opens the new password form", ben.url().endsWith("/reset-password"), ben.url());
await ben.fill("#password", "another-pass-1"); await ben.fill("#confirm", "another-pass-1"); await ben.click('button:has-text("Save password")'); await ben.waitForSelector("text=Your password was changed"); check("password is changed", true);
await ben.locator('main button:has-text("Log out")').last().click(); await ben.waitForURL("**/login*"); await go(ben, "/account"); check("signing out ends the session", ben.url().includes("/login"));
check("and only on this device", (await (await fetch(`${STACK}/debug/logouts`)).json()).every((x) => x === "local"));
await ben.fill("#email", BEN); await ben.fill("#password", "another-pass-1"); await ben.click('form button:has-text("Log in")'); await ben.waitForURL("**/account"); check("new password works", true);

/* ---------------------------------------------------------------- the cart on a slow connection */
{ const p = await person(); await go(p, "/login"); await p.fill("#email", BEN); await p.fill("#password", "another-pass-1"); await p.click('form button:has-text("Log in")'); await p.waitForURL("**/account"); await p.waitForTimeout(1500);
  await p.route("**/api/cart", async (x) => { if (x.request().method() === "GET") await new Promise((d) => setTimeout(d, 2500)); await x.continue().catch(() => {}); });
  const add = async (slug) => { await go(p, `/customize/${slug}`); await p.waitForFunction(() => document.querySelector("aside button.key")?.disabled === false); await p.click('aside button:has-text("Add to cart")'); await p.waitForSelector("[role=dialog] >> text=Checkout"); };
  await add("clicker"); await p.waitForTimeout(3200); const lines = () => p.evaluate(() => JSON.parse(localStorage.getItem("yt-cart")).state.lines.map((l) => l.productSlug).sort().join());
  check("an item added while the saved cart loads isn't lost", (await lines()) === "clicker", await lines());
  await add("customized-name-clicker"); await go(p, "/shop"); await p.waitForTimeout(3500); check("nor one added just before leaving the page", (await lines()) === "clicker,customized-name-clicker", await lines());
  check("and both reach the account", (await p.api("GET", "/api/cart")).body.items.length === 2);
  await p.evaluate(() => { const c = JSON.parse(localStorage.getItem("yt-cart")); c.state.lines = c.state.lines.filter((l) => l.productSlug !== "clicker"); localStorage.setItem("yt-cart", JSON.stringify(c)); }); await go(p, "/shop"); await p.waitForTimeout(3500); check("a removed item stays removed", (await lines()) === "customized-name-clicker", await lines()); await p.context().close(); }

/* ---------------------------------------------------------------- GCash with an uploaded receipt */
await go(boss, "/admin/payments"); await boss.fill("#gcash-number", "+63 917 123 4567"); await step("Save account details"); check("a wallet needs the account name", await shows(boss, "Enter the name on your GCash account", "[data-sonner-toast]"));
await boss.fill("#gcash-name", "YR*L M."); await boss.locator('fieldset:has(#gcash-number) input[type=file]').setInputFiles(await photo("#0a5fd8")); await boss.waitForSelector('[aria-label="Remove the photo of the GCash QR code"]');
await step("Save account details"); await boss.waitForSelector("text=Customers see these details"); const [purse] = await sql`select * from payment_wallets where method = 'gcash'`;
check("the wallet is stored tidily", purse.account_number === "09171234567" && purse.qr_url.includes("/product-images/"), JSON.stringify(purse)); await snap(boss, "admin-wallets", true);
check("visitors never get the wallet number", !(await (await fetch(`${BASE}/api/catalog`)).text()).includes("09171234567") && !(await (await fetch(`${BASE}/shop`)).text()).includes("09171234567"));
r = await mika.api("POST", "/api/checkout", place({ item: { productSlug: "ghost-clicker", variantKey: "standard", design: { generator: "preset", text: "", font: "fredoka-one", colors: { body: "black", button: "black", legend: "red" }, accessory: "none" } } }));
check("a price nobody confirmed can't take real money", r.status === 409 && r.body.error.includes("confirming the price"), JSON.stringify(r));
await go(boss, "/admin/products"); await boss.locator('button:has-text("Confirm all"), button:has-text("Confirm this price")').click(); await boss.waitForSelector("[data-sonner-toast] >> text=confirmed"); check("all prices can be confirmed at once", (await sql`select count(*)::int as n from products where status = 'active' and not price_confirmed`)[0].n === 0);
await go(mika, "/customize/clicker"); await mika.waitForFunction(() => document.querySelector("aside button.key")?.disabled === false); await mika.click('aside button:has-text("Add to cart")'); await mika.waitForSelector("[role=dialog] >> text=Checkout");
await go(mika, "/checkout"); await mika.waitForSelector("#phone"); await mika.fill("#phone", "0917 123 4567"); await mika.locator('input[name=method][value=gcash]').check(); check("checkout says how GCash works", await shows(mika, "then upload the receipt")); await snap(mika, "checkout-proof", true);
await mika.click('button:has-text("Place order")'); await mika.waitForURL("**/account/orders/YT-*"); await mika.waitForSelector("#pay");
const manualNo = /YT-\d+-\d+/.exec(mika.url())[0], find = async () => (await sql`select * from orders where order_number = ${manualNo}`)[0], paper = async () => sql`select p.* from payments p join orders o on o.id = p.order_id where o.order_number = ${manualNo} order by p.created_at`;
check("the order says where to send the money", await shows(mika, "0917 123 4567", "#pay") && await shows(mika, "YR*L M.", "#pay") && await shows(mika, "Send ₱20", "#pay")); await snap(mika, "proof-empty", true);
await mika.fill("#reference", "9021 884 312 456"); await mika.click('button:has-text("Send proof of payment")'); check("the receipt picture is required", await shows(mika, "Add a screenshot of your receipt first", "#pay"));
await mika.setInputFiles("#proof-file", await photo("#dfe9ff")); await mika.waitForSelector('img[alt="Your receipt"]'); await snap(mika, "proof-filled", true);
await mika.click('button:has-text("Send proof of payment")'); await mika.waitForSelector("text=We're checking your payment"); await snap(mika, "proof-checking", true);
let [claim] = await paper(); check("a receipt is only a claim", claim.status === "pending" && claim.amount === 2000 && claim.reference === "9021884312456" && (await find()).status === "pending_payment" && (await find()).amount_paid === 0, JSON.stringify(claim));
await go(mika, "/orders"); check("the orders page says it's being checked", await shows(mika, "We're checking your payment. Production starts"));
/** posts a receipt straight to the API */
const receipt = (p, number, over = {}) => p.evaluate(async ([n, o]) => { const f = new FormData(); f.set("method", "gcash"); f.set("amount", "deposit"); f.set("reference", "1112223334445"); for (const [k, v] of Object.entries(o)) if (k !== "text") f.set(k, v); const c = document.createElement("canvas"); c.width = c.height = 8; const b = await new Promise((d) => c.toBlob(d, "image/png")); f.set("file", new File(o.text ? [o.text] : [b], "r.png", { type: "image/png" })); const x = await fetch(`/api/orders/${n}/proof`, { method: "POST", body: f }); return { status: x.status, body: await x.json() }; }, [number, over]);
r = await receipt(mika, manualNo); check("a second receipt waits for the first", r.status === 409 && r.body.error.includes("already checking"), JSON.stringify(r));
r = await cancel(mika, manualNo); check("an order can't be cancelled while its receipt is checked", r.status === 409 && r.body.error.includes("checking a payment") && (await cancelButton(manualNo).count()) === 0 && (await find()).status === "pending_payment", JSON.stringify(r));
check("another customer can't add a receipt to it", (await receipt(ben, manualNo)).status === 404);
check("nor open the receipt", (await ben.api("GET", `/api/payments/${claim.id}/proof`)).status === 404 && (await fetch(`${BASE}/api/payments/${claim.id}/proof`)).status === 401);
check("the receipt isn't public in storage", (await fetch(`${STACK}/storage/v1/object/public/payment-proofs/${claim.proof_path}`)).status >= 400);
check("the shop is told by email", !!(await mail(BOSS, `Payment to check: ${manualNo}`)));
await go(boss, "/admin"); check("the dashboard lists it first", await shows(boss, "1 receipt to check") && await shows(boss, "1", 'nav[aria-label="Admin"]')); await snap(boss, "admin-to-check");
const orderId = (await find()).id; await go(boss, `/admin/orders/${orderId}`); await boss.waitForFunction(() => document.querySelector('img[alt^="Receipt from"]')?.naturalWidth > 0); check("the receipt opens for the administrator", true); await snap(boss, "admin-review", true);
await step("Cancel order"); check("an order can't be cancelled over a waiting receipt", await shows(boss, "Approve or reject it first", "[data-sonner-toast]"));
await step("Reject instead"); await step("The receipt is too blurry to read."); await step("Reject and tell the customer"); await boss.waitForSelector(`text=Receipt for ${manualNo} rejected`);
check("the customer hears why, by email", (await mail(EMAIL, "Payment not confirmed"))?.text.includes("too blurry to read. Open your order to send a new receipt."));
await go(mika, `/account/orders/${manualNo}`); check("and on the order", await shows(mika, "We couldn't confirm your ₱20 payment", "#pay") && await shows(mika, "too blurry", "#pay")); await snap(mika, "proof-refused", true);
check("a script renamed to a picture is refused", (await receipt(mika, manualNo, { text: "<script>alert(1)</script>" })).status === 415); check("and a made-up reference", (await receipt(mika, manualNo, { reference: "x" })).status === 400);
const both = await Promise.all([receipt(mika, manualNo, { reference: "9021884312456" }), receipt(mika, manualNo, { reference: "9021884312456" })]);
check("the same receipt can be sent again, once", both.map((x) => x.status).sort().join() === "200,409" && (await paper()).filter((x) => x.status === "pending").length === 1, JSON.stringify(both));
await go(boss, `/admin/orders/${orderId}`); await boss.waitForSelector("#received"); await step("Approve payment"); check("approving takes a real look", await shows(boss, "Confirm that you've seen this money", "[data-sonner-toast]"));
await boss.fill("#received", "25"); await boss.check('input[name="seen"]'); await step("Approve payment"); await boss.waitForSelector(`text=₱25 approved for ${manualNo}`); let paidNow = await find();
check("approving records what arrived and starts the order", paidNow.status === "down_payment_received" && paidNow.amount_paid === 2500 && (await paper()).at(-1).recorded_by !== null, JSON.stringify([paidNow.status, paidNow.amount_paid]));
check("the customer is told", (await mail(EMAIL, `Payment received for ${manualNo}`))?.text.includes("₱25 received. ₱15 left to pay."));
await go(mika, `/account/orders/${manualNo}`); check("the balance can be sent the same way", await shows(mika, "Pay the remaining balance", "#pay") && await shows(mika, "Send ₱15", "#pay")); await snap(mika, "proof-balance", true);
r = await receipt(mika, manualNo, { reference: "9021 884 312 456", amount: "balance" }); check("one transfer can't pay twice", r.status === 409 && r.body.error.includes("already used"), JSON.stringify(r));
await receipt(mika, manualNo, { reference: "5556667778889", amount: "balance" }); claim = (await paper()).at(-1); check("the balance is worked out by the server", claim.amount === 1500 && claim.kind === "balance");
check("a customer can't approve anything", (await mika.api("POST", `/api/webhooks/paymongo`, {})).status >= 400 && (await go(mika, `/admin/orders/${orderId}`), !mika.url().includes("/admin/")));
for (const wait of [0, 40, 90]) { const c = await newOrder(), [sent, called] = await Promise.all([receipt(mika, c.order_number, { reference: `77${run.replace(/\D/g, "")}${wait}0000` }), new Promise((d) => setTimeout(d, wait)).then(() => cancel(mika, c.order_number))]);
  const [{ n }] = await sql`select count(*)::int as n from payments where order_id = ${c.id} and status = 'pending'`, { status } = await orderNow(c); check(`a receipt and a cancel sent together: one of them wins (${wait} ms)`, (sent.status === 200) !== (called.status === 200) && n === (sent.status === 200 ? 1 : 0) && status === (called.status === 200 ? "cancelled" : "pending_payment"), JSON.stringify([sent, called, n, status])); }
{ const c = await newOrder(); await go(mika, `/account/orders/${c.order_number}`); await cancelButton(c.order_number).waitFor(); await snap(mika, "order-unpaid", true); await cancelButton(c.order_number).click(); await mika.click('[role=dialog] button:has-text("Yes, cancel order")'); check("it can be cancelled from the order's own page too", await shows(mika, "This order was cancelled") && (await orderNow(c)).status === "cancelled"); await newOrder(); }
await sql`update payments set status = 'failed', failure_reason = 'test' where id = ${claim.id}`;
await go(boss, "/admin/payments"); await boss.fill("#gcash-number", ""); await step("Save account details"); await boss.waitForSelector("text=Customers see these details"); await go(mika, `/account/orders/${manualNo}`);
check("without a number, PayMongo takes over again", await mika.isVisible('button:has-text("Pay with GCash")'));

/* ---------------------------------------------------------------- phones and weak devices */
for (const [name, w, h] of [["phone", 390, 844], ["small phone", 360, 640], ["tablet", 820, 1180]]) {
  const p = await person({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });
  for (const u of ["/", "/shop", "/product/clicker", "/customize/customized-name-clicker", "/cart", "/login", "/orders", "/how-it-works"]) {
    await go(p, u); await p.waitForTimeout(250);
    const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    check(`${name} ${u} has no sideways scroll`, over <= 0, `${over}px`);
    if (name === "phone") { await p.waitForTimeout(1300); await snap(p, `phone${u.replaceAll("/", "-")}`, u !== "/customize/customized-name-clicker"); }
  }
  await p.context().close();
}
{ const p = await person({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true }); await go(p, "/login"); await p.fill("#email", EMAIL); await p.fill("#password", PASS); await p.click('form button:has-text("Log in")'); await p.waitForURL("**/account");
  await sql`update payment_wallets set account_number = '09171234567' where method = 'gcash'`; await p.waitForTimeout(31000); // the shop's details are remembered for 30 seconds
  for (const u of ["/account", "/orders", "/account/payments", "/account/designs", "/account/profile", `/account/orders/${order.order_number}`, `/account/orders/${manualNo}`]) { await go(p, u); await p.waitForTimeout(250); const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); check(`small phone ${u.replace(/YT-.*/, "an order")} has no sideways scroll when logged in`, over <= 0, `${over}px`); }
  await snap(p, "phone-order-pay", true);
  await go(p, "/orders"); await p.locator('main button[aria-label^="Cancel order"]').first().click(); await p.waitForSelector("[role=dialog]"); await p.waitForTimeout(300); await snap(p, "phone-cancel");
  check("the cancel question fits a small phone", await p.evaluate(() => { const d = document.querySelector("[role=dialog]").getBoundingClientRect(); return d.left >= 0 && d.right <= innerWidth && d.top >= 0 && d.bottom <= innerHeight && [...document.querySelectorAll("[role=dialog] button")].every((b) => b.getBoundingClientRect().right <= d.right); }));
  await p.click('[role=dialog] button:has-text("Keep order")'); await p.waitForSelector("[role=dialog]", { state: "detached" }); await snap(p, "phone-orders-cancel"); await p.context().close();
  const b = await person({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, bypassCSP: true }); await go(b, "/login"); await b.fill("#email", BOSS); await b.fill("#password", PASS); await b.click('form button:has-text("Log in")'); await b.waitForURL("**/admin");
  for (const u of ["/admin", "/admin/payments", "/admin/products", "/admin/products/new", "/admin/orders", `/admin/orders/${orderId}`]) { await go(b, u); await b.waitForTimeout(250); const over = await b.evaluate(() => document.documentElement.scrollWidth - innerWidth); check(`phone ${u.replace(/[0-9a-f-]{36}/, "an order")} has no sideways scroll`, over <= 0, `${over}px`); }
  await b.context().close(); }
const weak = await person(); await weak.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/.test(t) ? null : g.call(this, t, ...a); }; });
await go(weak, "/customize/customized-name-keychain"); await weak.waitForSelector('section[aria-label="Preview"] svg[role=img]');
check("without WebGL the studio falls back to 2D", await weak.isVisible("text=3D isn't supported on this device"));
await weak.waitForFunction(() => document.querySelector("aside button.key")?.disabled === false); await weak.click('aside button:has-text("Add to cart")'); await weak.waitForSelector("[role=dialog] >> text=Checkout"); check("and ordering still works", true);

/* ---------------------------------------------------------------- speed: things that made the live site slow */
{ const p = await person(), early = []; p.on("request", (q) => { if (new URL(q.url()).searchParams.has("_rsc")) early.push(q.url()); });
  await go(p, "/"); await p.waitForTimeout(1500); await go(p, "/shop"); await p.waitForTimeout(1500);
  check("pages aren't requested before anyone presses their link", early.length === 0, early.slice(0, 3).join(" "));
  await p.addInitScript(() => { let n = 0; window.__draws = () => { const x = n; n = 0; return x; }; for (const f of ["drawArrays", "drawElements"]) { const o = WebGL2RenderingContext.prototype[f]; WebGL2RenderingContext.prototype[f] = function (...a) { n++; return o.apply(this, a); }; } });
  await go(p, "/customize/customized-name-keychain"); await p.waitForTimeout(5000); await p.evaluate(() => __draws());
  await p.evaluate(() => [...document.querySelectorAll('[role="radio"][aria-label][aria-checked="false"]')].at(-1).click()); await p.waitForTimeout(2000);
  const n = await p.evaluate(() => __draws()); // one frame is 13 draws and a slow machine may need a second (21); redrawing the lights took it to 71
  check("a color press doesn't redraw the lighting", n > 0 && n <= 35, `${n} draws`);
  await p.context().close(); }

const pool = await fetch("http://127.0.0.1:6544/").then((x) => x.json()).catch(() => null);
check("no database connection got stuck in the pooler", pool?.stuck === 0, JSON.stringify(pool));
check("no script errors in any page", errors.length === 0, [...new Set(errors)].slice(0, 6).join("\n     "));
await browser.close(); await sql.end();
console.log(`\n${passed} passed, ${failed.length} failed`);
if (failed.length) { console.log(failed.map((f) => ` - ${f}`).join("\n")); process.exit(1); }
