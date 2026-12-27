import "server-only";
import { brand } from "@/lib/brand";
import { ORDER_STATUS, type OrderStatus } from "@/lib/status";
import { peso } from "@/lib/money";
import { getCatalog } from "./catalog";
import { env, ready } from "./env";

/*
 * Mail goes out through Brevo's web API. Render's free plan blocks the SMTP ports, and
 * Supabase's own mailer only delivers to the people on the Supabase project.
 */
const esc = (v: string) => v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

interface Mail { to: string; name?: string; subject: string; heading: string; lines: string[]; button?: { label: string; url: string }; facts?: [string, string][]; footer?: string }

function render(m: Mail): string {
  const p = (t: string) => `<p style="margin:0 0 14px;font-size:16px;line-height:1.55;color:#33415c">${esc(t).replace(/\n/g, "<br>")}</p>`;
  const facts = m.facts?.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 20px;border-top:1px solid #dfe5ef">${m.facts.map(([k, v]) =>
    `<tr><td style="padding:10px 12px 10px 0;border-bottom:1px solid #dfe5ef;font-size:14px;color:#5b6880;vertical-align:top;width:34%">${esc(k)}</td><td style="padding:10px 0;border-bottom:1px solid #dfe5ef;font-size:15px;color:#081b49;font-weight:600">${esc(v).replace(/\n/g, "<br>")}</td></tr>`).join("")}</table>` : "";
  const button = m.button ? `<p style="margin:22px 0 20px"><a href="${esc(m.button.url)}" style="display:inline-block;background:#193879;color:#ffffff;text-decoration:none;font-weight:700;font-size:16px;padding:13px 24px;border-radius:8px">${esc(m.button.label)}</a></p>
    <p style="margin:0 0 6px;font-size:13px;line-height:1.5;color:#5b6880">If the button doesn't work, open this address:<br><a href="${esc(m.button.url)}" style="color:#193879;word-break:break-all">${esc(m.button.url)}</a></p>` : "";
  return `<!doctype html><html lang="en"><body style="margin:0;background:#f3f6fb;padding:28px 12px;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px;background:#ffffff;border-radius:12px;overflow:hidden">
<tr><td style="background:#081b49;padding:18px 28px;color:#ffffff;font-size:17px;font-weight:700">${esc(brand.name)}</td></tr>
<tr><td style="padding:28px"><h1 style="margin:0 0 16px;font-size:23px;line-height:1.25;color:#081b49">${esc(m.heading)}</h1>${m.lines.map(p).join("")}${facts}${button}</td></tr>
<tr><td style="padding:16px 28px 22px;border-top:1px solid #dfe5ef;font-size:13px;line-height:1.5;color:#5b6880">${esc(m.footer ?? `You're getting this because you have an account or an order at ${brand.name}.`)}</td></tr>
</table></td></tr></table></body></html>`;
}

/** True once Brevo has accepted the message. Never throws: a mail problem must not undo an order. */
export async function send(m: Mail): Promise<boolean> {
  if (!ready.email) return false;
  try {
    const { site } = await getCatalog();
    const r = await fetch(`${env.brevoBase}/smtp/email`, {
      method: "POST",
      headers: { "api-key": env.brevoKey, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: env.emailFrom, to: [{ email: m.to, ...(m.name ? { name: m.name.slice(0, 70) } : {}) }], subject: m.subject, htmlContent: render(m),
        ...(site.supportEmail ? { replyTo: { email: site.supportEmail } } : {}),
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (r.ok) return true;
    // 401 here is usually Brevo refusing the server's address: Security > Authorized IPs
    console.error(`[email] Brevo refused "${m.subject}"`, r.status, (await r.text()).slice(0, 300));
  } catch (e) {
    console.error(`[email] couldn't send "${m.subject}"`, e);
  }
  return false;
}

/** For places that shouldn't make anyone wait for the mail server. */
export function sendLater(m: Promise<boolean>) {
  void m.catch((e) => console.error("[email]", e));
}

export interface OrderMail { email: string; name: string; number: string; status: OrderStatus; title: string; body: string; balance: number }
export async function sendOrderUpdate(o: OrderMail): Promise<boolean> {
  if (!ready.email) return false;
  const { pickup } = await getCatalog();
  const facts: [string, string][] = [["Order", o.number], ["Status", ORDER_STATUS[o.status].label]];
  if (o.balance > 0 && o.status !== "cancelled") facts.push(["Left to pay", peso(o.balance)]);
  if (o.status === "ready_for_pickup") {
    const where = [pickup.locationName, pickup.address].filter(Boolean).join("\n");
    if (where) facts.push(["Pick up at", where]);
    if (pickup.hours.length) facts.push(["Hours", pickup.hours.map((h) => `${h.days}: ${h.time}`).join("\n")]);
    if (pickup.instructions) facts.push(["Please note", pickup.instructions]);
  }
  return send({
    to: o.email, name: o.name, subject: o.title, heading: o.status === "ready_for_pickup" ? "Your order is ready for pickup" : o.title,
    lines: [`Hi ${o.name.split(" ")[0]},`, o.body], facts, button: { label: "See your order", url: `${env.siteUrl}/account/orders/${o.number}` },
  });
}

export const confirmMail = (to: string, name: string, url: string): Mail => ({
  to, name, subject: `Confirm your ${brand.name} account`, heading: "One tap and you're in",
  lines: [`Hi ${name.split(" ")[0]},`, "Confirm your email to finish creating your account. You'll be logged in right away."],
  button: { label: "Confirm my email", url }, footer: "If you didn't create this account, you can ignore this email. The link works once and stops working after a while.",
});
export const alreadyMail = (to: string): Mail => ({
  to, subject: `You already have a ${brand.name} account`, heading: "You already have an account",
  lines: ["Someone, probably you, just tried to create an account with this email address. It already has one, so nothing was changed.", "Log in with your password. If you've forgotten it, choose \"Forgot your password?\" on the login page."],
  button: { label: "Log in", url: `${env.siteUrl}/login` }, footer: "If this wasn't you, you can ignore this email.",
});
export const resetMail = (to: string, url: string): Mail => ({
  to, subject: `Reset your ${brand.name} password`, heading: "Choose a new password",
  lines: ["Use this link to choose a new password for your account."],
  button: { label: "Choose a new password", url }, footer: "If you didn't ask for this, ignore this email and your password stays the same. The link works once and stops working after a while.",
});
