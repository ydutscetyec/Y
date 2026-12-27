import type { Metadata } from "next";
import { ActionForm } from "@/components/admin/action-form";
import { Panel } from "@/components/admin/ui";
import { Check, Field, Input } from "@/components/ui/form";
import { Badge, PageHead } from "@/components/ui/misc";
import { saveSite } from "@/lib/server/admin-actions";
import { requireAdminPage } from "@/lib/server/auth";
import { sql } from "@/lib/server/db";
import { env, ready } from "@/lib/server/env";

export const metadata: Metadata = { title: "Website settings" };
export default async function Page() {
  await requireAdminPage();
  const [s] = await sql()`select * from site_settings`;
  const services = [["Database", ready.database], ["Accounts", ready.auth], ["File storage", ready.storage], ["Email (Brevo)", ready.email], ["PayMongo (optional)", ready.payments], ["Model generator", ready.generator]] as const;
  return (
    <>
      <PageHead title="Website Settings" />
      <div className="grid items-start gap-6 xl:grid-cols-[1fr_22rem]">
        <Panel title="Announcement and contact">
          <ActionForm action={saveSite} submit="Save website settings" className="grid gap-5 sm:grid-cols-2">
            <Field id="announcement" label="Announcement bar" className="sm:col-span-2"><Input id="announcement" name="announcement" defaultValue={s.announcement} maxLength={160} /></Field>
            <div className="sm:col-span-2"><Check name="enabled" label="Show the announcement bar" defaultChecked={s.announcement_enabled} /></div>
            <Field id="email" label="Support email"><Input id="email" name="email" type="email" defaultValue={s.support_email} /></Field><Field id="phone" label="Support phone"><Input id="phone" name="phone" type="tel" defaultValue={s.support_phone} maxLength={40} /></Field>
            <Field id="facebook" label="Facebook link"><Input id="facebook" name="facebook" type="url" defaultValue={s.facebook_url} placeholder="https://" /></Field><Field id="instagram" label="Instagram link"><Input id="instagram" name="instagram" type="url" defaultValue={s.instagram_url} placeholder="https://" /></Field><Field id="tiktok" label="TikTok link"><Input id="tiktok" name="tiktok" type="url" defaultValue={s.tiktok_url} placeholder="https://" /></Field>
          </ActionForm>
        </Panel>
        <Panel title="Connected services" note="Set through environment variables on Render">
          <ul className="grid gap-3 text-sm">{services.map(([k, ok]) => <li key={k} className="flex justify-between">{k}<Badge tone={ok ? "ok" : "warn"}>{ok ? "Connected" : "Not connected"}</Badge></li>)}</ul>
          <p className="mt-4 text-sm text-muted">{ready.email ? `Emails are sent from ${env.emailFrom.email}.` : "To send emails, set BREVO_API_KEY and EMAIL_FROM. The steps are in docs/DEPLOYMENT.md."}</p>
          <p className="mt-4 break-all border-t border-line pt-3 text-sm text-muted">Website address: {env.siteUrl}</p>
        </Panel>
      </div>
    </>
  );
}
