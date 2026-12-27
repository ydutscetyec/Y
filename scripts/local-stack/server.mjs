#!/usr/bin/env node
/**
 * Stand-ins for Supabase Auth, Supabase Storage, Brevo and PayMongo, for tests and offline work.
 * NOT the real services and never for production: just the endpoints this app calls, with the
 * same request shapes, JWTs, private-bucket rules and webhook signatures.
 *
 *   DATABASE_URL=postgres://... node scripts/local-stack/server.mjs
 *   Mail outbox: http://localhost:54321/outbox
 */
import { createHash, createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(path.resolve(import.meta.dirname, "../../frontend/package.json"));
const postgres = require("postgres");
const sql = (postgres.default ?? postgres)(process.env.DATABASE_URL, { max: 3 });
const PORT = +(process.env.PORT ?? 54321), SITE = process.env.SITE_URL ?? "http://localhost:3000", SELF = `http://localhost:${PORT}`;
const JWT = "local-stack-jwt-secret", WHSEC = process.env.PAYMONGO_WEBHOOK_SECRET ?? "whsk_local", PM_KEY = process.env.PAYMONGO_SECRET_KEY ?? "sk_test_local";

const b64 = (v) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");
const jwt = (claims) => { const body = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ iss: "local", ...claims })}`; return `${body}.${createHmac("sha256", JWT).update(body).digest("base64url")}`; };
const readJwt = (t) => { const [h, p, s] = (t ?? "").split("."); if (!s || createHmac("sha256", JWT).update(`${h}.${p}`).digest("base64url") !== s) return null; const c = JSON.parse(Buffer.from(p, "base64url")); return c.exp && c.exp < Date.now() / 1000 ? null : c; };
export const ANON = jwt({ role: "anon" }), SERVICE = jwt({ role: "service_role" });
const hash = (pw, salt = randomBytes(8).toString("hex")) => `${salt}:${scryptSync(pw, salt, 32).toString("hex")}`;
const matches = (pw, stored) => { const [salt, h] = stored.split(":"); return timingSafeEqual(Buffer.from(h, "hex"), scryptSync(pw, salt, 32)); };

const refresh = new Map(), otps = new Map(), codes = new Map(), outbox = [], logouts = [], objects = new Map(), signed = new Map(), sessions = new Map();
const userOut = (u) => ({ id: u.id, aud: "authenticated", role: "authenticated", email: u.email, email_confirmed_at: u.email_confirmed_at, user_metadata: u.raw_user_meta_data ?? {}, app_metadata: { provider: "email" }, identities: [{ id: u.id, provider: "email" }], created_at: u.created_at });
const session = (u) => { const r = randomBytes(12).toString("hex"); refresh.set(r, u.id); const exp = Math.floor(Date.now() / 1000) + 3600; return { access_token: jwt({ sub: u.id, role: "authenticated", email: u.email, aud: "authenticated", exp }), token_type: "bearer", expires_in: 3600, expires_at: exp, refresh_token: r, user: userOut(u) }; };
const byId = async (id) => (await sql`select * from auth.users where id = ${id}`)[0];

function mail(to, type, user, challenge, redirect) {
  const token = randomBytes(16).toString("hex");
  otps.set(token, { id: user.id, type });
  const code = randomUUID();
  codes.set(code, { id: user.id, challenge });
  const back = new URL(redirect ?? SITE);
  const withCode = new URL(`${SELF}/auth/v1/verify`); withCode.search = new URLSearchParams({ code, redirect_to: back.href });
  const withHash = new URL(`${SITE}/auth/confirm`); withHash.search = new URLSearchParams({ token_hash: token, type, next: back.searchParams.get("next") ?? "/account" });
  outbox.push({ to, type, codeLink: withCode.href, hashLink: withHash.href });
}

async function auth(req, res, url, body) {
  const route = url.pathname.replace("/auth/v1", ""), j = body.length ? JSON.parse(body) : {};
  const fail = (status, code, msg) => res.json(status, { code: status, error_code: code, msg });
  const me = async () => { const c = readJwt(req.headers.authorization?.replace("Bearer ", "")); return c?.sub ? byId(c.sub) : null; };
  if (route === "/signup") {
    const [taken] = await sql`select id from auth.users where email = ${j.email.toLowerCase()}`;
    if (taken) return res.json(200, { id: randomUUID(), email: j.email, identities: [] });
    if (process.env.TEAM_MAIL_ONLY) return fail(400, "email_address_not_authorized", `Email address "${j.email}" cannot be used as it is not authorized`);
    const [u] = await sql`insert into auth.users (email, encrypted_password, raw_user_meta_data) values (${j.email.toLowerCase()}, ${hash(j.password)}, ${sql.json(j.data ?? {})}) returning *`;
    mail(u.email, "signup", u, j.code_challenge, url.searchParams.get("redirect_to"));
    return res.json(200, userOut(u));
  }
  if (route === "/token") {
    const type = url.searchParams.get("grant_type");
    if (type === "password") {
      const [u] = await sql`select * from auth.users where email = ${j.email.toLowerCase()}`;
      if (!u || !matches(j.password, u.encrypted_password)) return fail(400, "invalid_credentials", "Invalid login credentials");
      if (!u.email_confirmed_at) return fail(400, "email_not_confirmed", "Email not confirmed");
      return res.json(200, session(u));
    }
    if (type === "refresh_token") { const id = refresh.get(j.refresh_token); if (!id) return fail(400, "refresh_token_not_found", "Invalid Refresh Token"); return res.json(200, session(await byId(id))); }
    if (type === "pkce") {
      const c = codes.get(j.auth_code); codes.delete(j.auth_code);
      if (!c || (c.challenge && createHash("sha256").update(j.code_verifier ?? "").digest("base64url") !== c.challenge)) return fail(400, "bad_code_verifier", "code challenge does not match");
      const [u] = await sql`update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where id = ${c.id} returning *`;
      return res.json(200, session(u));
    }
  }
  if (route === "/verify" && req.method === "GET") { // the link in Supabase's own emails: confirms the address, then goes back with a code
    const back = new URL(url.searchParams.get("redirect_to")), c = codes.get(url.searchParams.get("code"));
    if (c) { await sql`update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where id = ${c.id}`; back.searchParams.set("code", url.searchParams.get("code")); } else back.searchParams.set("error_code", "otp_expired");
    res.writeHead(303, { Location: back.href }).end();
    return;
  }
  if (route === "/verify" && req.method === "POST") {
    const o = otps.get(j.token_hash); otps.delete(j.token_hash);
    if (!o || o.type !== j.type) return fail(403, "otp_expired", "Email link is invalid or has expired");
    const [u] = await sql`update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where id = ${o.id} returning *`;
    return res.json(200, session(u));
  }
  const admin = readJwt(req.headers.authorization?.replace("Bearer ", ""))?.role === "service_role";
  if (route === "/resend") { const [u] = await sql`select * from auth.users where email = ${j.email.toLowerCase()} and email_confirmed_at is null`; if (u) mail(u.email, "signup", u, j.code_challenge, url.searchParams.get("redirect_to")); return res.json(200, {}); }
  if (route === "/admin/generate_link") {
    if (!admin) return fail(403, "not_admin", "User not allowed");
    let [u] = await sql`select * from auth.users where email = ${j.email.toLowerCase()}`;
    if (j.type === "signup") {
      if (u?.email_confirmed_at) return fail(422, "email_exists", "A user with this email address has already been registered");
      // like the real one: an account that exists already keeps its password
      if (!u) [u] = await sql`insert into auth.users (email, encrypted_password, raw_user_meta_data) values (${j.email.toLowerCase()}, ${hash(j.password)}, ${sql.json(j.data ?? {})}) returning *`;
    } else if (!u) return fail(404, "user_not_found", "User with this email not found");
    const token = randomBytes(28).toString("hex");
    otps.set(token, { id: u.id, type: j.type });
    return res.json(200, { ...userOut(u), action_link: `${SELF}/auth/v1/verify`, email_otp: "123456", hashed_token: token, verification_type: j.type, redirect_to: SITE });
  }
  if (route.startsWith("/admin/users/") && req.method === "PUT") {
    if (!admin) return fail(403, "not_admin", "User not allowed");
    const [u] = await sql`update auth.users set encrypted_password = ${hash(j.password)}, raw_user_meta_data = ${sql.json(j.user_metadata ?? {})} where id = ${route.split("/")[3]} returning *`;
    return u ? res.json(200, userOut(u)) : fail(404, "user_not_found", "User not found");
  }
  if (route === "/recover") { const [u] = await sql`select * from auth.users where email = ${j.email.toLowerCase()}`; if (u) mail(u.email, "recovery", u, j.code_challenge, url.searchParams.get("redirect_to")); return res.json(200, {}); }
  if (route === "/user") {
    let u = await me();
    if (!u) return fail(403, "bad_jwt", "invalid JWT");
    if (req.method === "PUT" && j.password) [u] = await sql`update auth.users set encrypted_password = ${hash(j.password)} where id = ${u.id} returning *`;
    return res.json(200, userOut(u));
  }
  if (route === "/logout") { const u = await me(); logouts.push(url.searchParams.get("scope")); for (const [k, v] of refresh) if (v === u?.id) refresh.delete(k); res.writeHead(204).end(); return; }
  fail(404, "not_found", route);
}

function storage(req, res, url, body) {
  const p = decodeURIComponent(url.pathname.replace("/storage/v1", "")), isService = readJwt(req.headers.authorization?.replace("Bearer ", ""))?.role === "service_role";
  const send = (o) => { res.writeHead(200, { "Content-Type": o.type, "Access-Control-Allow-Origin": "*", ...(url.searchParams.has("download") ? { "Content-Disposition": `attachment; filename="${url.searchParams.get("download")}"` } : {}) }); res.end(o.body); };
  if (p.startsWith("/object/public/product-images/")) { const o = objects.get(p.replace("/object/public/", "")); return o ? send(o) : res.json(404, {}); }
  if (p.startsWith("/object/sign/") && req.method === "GET") { const s = signed.get(url.searchParams.get("token")); return s && s.key === p.replace("/object/sign/", "") && s.exp > Date.now() ? send(objects.get(s.key)) : res.json(400, { error: "InvalidJWT" }); }
  if (!isService) return res.json(403, { error: "Unauthorized", message: "new row violates row-level security policy" });
  if (p.startsWith("/object/sign/")) { const key = p.replace("/object/sign/", ""); if (!objects.has(key)) return res.json(404, { error: "not_found", message: "Object not found" }); const t = randomUUID(); signed.set(t, { key, exp: Date.now() + JSON.parse(body).expiresIn * 1000 }); return res.json(200, { signedURL: `/object/sign/${key}?token=${t}` }); }
  if (req.method === "GET") { const o = objects.get(p.replace(/^\/object\/(authenticated\/)?/, "")); return o ? send(o) : res.json(404, { error: "not_found", message: "Object not found" }); }
  if (req.method === "DELETE") { for (const k of JSON.parse(body).prefixes) objects.delete(`${p.replace("/object/", "")}/${k}`); return res.json(200, []); }
  if (req.method === "POST") { const key = p.replace("/object/", ""); objects.set(key, { body, type: req.headers["content-type"] }); return res.json(200, { Id: randomUUID(), Key: key }); }
  res.json(404, {});
}

export const signWebhook = (raw, secret = WHSEC, live = false) => { const t = Math.floor(Date.now() / 1000), s = createHmac("sha256", secret).update(`${t}.${raw}`).digest("hex"); return `t=${t},te=${live ? "" : s},li=${live ? s : ""}`; };
const csOut = (s) => ({ id: s.id, type: "checkout_session", attributes: { ...s.attributes, status: s.status, livemode: false, checkout_url: `${SELF}/pay/${s.id}`, payments: s.payments } });

async function paymongo(req, res, url, body) {
  if (req.headers.authorization !== `Basic ${Buffer.from(`${PM_KEY}:`).toString("base64")}`) return res.json(401, { errors: [{ detail: "Invalid API key" }] });
  const [, , , id, verb] = url.pathname.split("/");
  if (req.method === "POST" && !id) {
    const a = JSON.parse(body).data.attributes;
    if (!a.payment_method_types?.every((m) => ["gcash", "paymaya", "card", "qrph"].includes(m)) || a.line_items.some((l) => !Number.isInteger(l.amount) || l.amount < 100)) return res.json(400, { errors: [{ detail: "Invalid attributes" }] });
    const s = { id: `cs_${randomBytes(10).toString("hex")}`, status: "active", attributes: a, payments: [] };
    sessions.set(s.id, s);
    return res.json(200, { data: csOut(s) });
  }
  const s = sessions.get(id);
  if (!s) return res.json(404, { errors: [{ detail: "No such checkout session" }] });
  if (verb === "expire") { if (s.status === "expired" || s.payments.some((p) => ["paid", "pending"].includes(p.attributes.status))) return res.json(400, { errors: [{ detail: "Session cannot be expired" }] }); s.status = "expired"; }
  res.json(200, { data: csOut(s) });
}

async function hosted(req, res, url) {
  const [, , id, act] = url.pathname.split("/"), s = sessions.get(id);
  if (!s) return res.json(404, {});
  const a = s.attributes, amount = a.line_items.reduce((n, l) => n + l.amount * l.quantity, 0);
  if (!act) { res.writeHead(200, { "Content-Type": "text/html" }); return res.end(`<meta name=viewport content="width=device-width"><body style="font:16px system-ui;padding:3rem"><h1>PayMongo stand-in</h1><p>${a.description}: ₱${(amount / 100).toFixed(2)} by ${a.payment_method_types}</p>${s.status === "expired" ? "<p>This link has expired</p>" : `<p><a id=pay href="/pay/${id}/ok">Authorize</a> <a id=fail href="/pay/${id}/fail">Fail</a> <a id=cancel href="${a.cancel_url}">Cancel</a></p>`}`); }
  if (s.status === "expired") return res.json(410, {});
  const status = act === "fail" ? "failed" : "paid";
  s.payments.push({ id: `pay_${randomBytes(8).toString("hex")}`, type: "payment", attributes: { amount, currency: "PHP", status, source: { type: a.payment_method_types[0] } } });
  if (status === "paid" && act !== "silent") {
    const raw = JSON.stringify({ event_type: "send.webhook", data: { type: "checkout_session.payment.paid", resource: "checkout_session", livemode: false, created_at: new Date().toISOString(), data: csOut(s) } });
    s.webhook = raw;
    const r = await fetch(`${SITE}/api/webhooks/paymongo`, { method: "POST", headers: { "Content-Type": "application/json", "Paymongo-Signature": signWebhook(raw) }, body: raw }).catch((e) => ({ status: String(e) }));
    console.log("webhook", r.status);
  }
  res.writeHead(302, { Location: status === "paid" ? a.success_url : `/pay/${id}` }).end();
}

const BREVO_KEY = process.env.BREVO_API_KEY ?? "local-brevo-key";
let brevoDown = false;
function brevo(req, res, body) {
  if (brevoDown) return res.json(500, { code: "internal", message: "down for a test" });
  if (req.headers["api-key"] !== BREVO_KEY) return res.json(401, { code: "unauthorized", message: "Key not found" });
  const m = JSON.parse(body);
  if (!m.sender?.email || !m.to?.[0]?.email || !m.subject || !m.htmlContent) return res.json(400, { code: "missing_parameter", message: "sender, to, subject and htmlContent are required" });
  const link = /<a href="([^"]+)"/.exec(m.htmlContent)?.[1].replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n));
  outbox.push({ to: m.to[0].email, type: "brevo", from: m.sender.email, subject: m.subject, link, text: m.htmlContent.replace(/<[^>]+>/g, " ").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n)).replace(/\s+/g, " "), html: m.htmlContent });
  res.json(201, { messageId: `<${randomUUID()}@local>` });
}

createServer(async (req, res) => {
  const url = new URL(req.url, SELF), chunks = [];
  for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks);
  res.json = (status, v) => { res.writeHead(status, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }); res.end(JSON.stringify(v)); };
  try {
    if (url.pathname.startsWith("/auth/v1")) await auth(req, res, url, body);
    else if (url.pathname.startsWith("/storage/v1")) storage(req, res, url, body);
    else if (url.pathname.startsWith("/v2/checkout_sessions")) await paymongo(req, res, url, body);
    else if (url.pathname === "/brevo/smtp/email") brevo(req, res, body);
    else if (url.pathname === "/debug/brevo") { brevoDown = url.searchParams.get("down") === "1"; res.json(200, { brevoDown }); }
    else if (url.pathname === "/debug/logouts") res.json(200, logouts);
    else if (url.pathname.startsWith("/pay/")) await hosted(req, res, url);
    else if (url.pathname === "/outbox") res.json(200, outbox);
    else if (url.pathname === "/debug/session") res.json(200, sessions.get(url.searchParams.get("id")) ?? null);
    else res.json(404, {});
  } catch (e) { console.error(e); res.json(500, { msg: String(e) }); }
}).listen(PORT, () => {
  console.log(`local stack on ${SELF}\nSUPABASE_URL=${SELF}\nSUPABASE_ANON_KEY=${ANON}\nSUPABASE_SERVICE_ROLE_KEY=${SERVICE}\nPAYMONGO_API_BASE=${SELF}/v2`);
});
