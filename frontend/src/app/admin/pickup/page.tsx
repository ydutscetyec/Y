import type { Metadata } from "next";
import { ActionForm } from "@/components/admin/action-form";
import { Panel } from "@/components/admin/ui";
import { Field, Input, Textarea } from "@/components/ui/form";
import { PageHead } from "@/components/ui/misc";
import { savePickup } from "@/lib/server/admin-actions";
import { requireAdminPage } from "@/lib/server/auth";
import { sql } from "@/lib/server/db";

export const metadata: Metadata = { title: "Pickup settings" };
export default async function Page() {
  await requireAdminPage();
  const [p] = await sql()`select * from pickup_settings`;
  return (
    <>
      <PageHead title="Pickup Settings">Shown at checkout, on every order, and in the footer.</PageHead>
      <Panel className="max-w-2xl">
        <ActionForm action={savePickup} submit="Save pickup details" className="grid gap-5">
          <Field id="name" label="Location name"><Input id="name" name="name" defaultValue={p.location_name} maxLength={120} /></Field>
          <Field id="address" label="Address or directions"><Textarea id="address" name="address" rows={2} defaultValue={p.address} maxLength={300} /></Field>
          <Field id="hours" label="Hours" hint="One per line, like “Mon to Fri: 3 PM to 5 PM”"><Textarea id="hours" name="hours" rows={3} defaultValue={(p.hours as { days: string; time: string }[]).map((h) => `${h.days}: ${h.time}`).join("\n")} /></Field>
          <Field id="instructions" label="Instructions"><Textarea id="instructions" name="instructions" rows={3} defaultValue={p.instructions} maxLength={500} /></Field>
        </ActionForm>
      </Panel>
    </>
  );
}
