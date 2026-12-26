import type { Metadata } from "next";
import { ActionForm } from "@/components/admin/action-form";
import { ColorField } from "@/components/admin/color-field";
import { Panel } from "@/components/admin/ui";
import { Check, Field, Input } from "@/components/ui/form";
import { PageHead } from "@/components/ui/misc";
import { saveColor } from "@/lib/server/admin-actions";
import { requireAdminPage } from "@/lib/server/auth";
import { sql } from "@/lib/server/db";

export const metadata: Metadata = { title: "Colors" };
export default async function Page() {
  await requireAdminPage();
  const rows = await sql()`select * from filament_colors order by sort_order, name`;
  return (
    <>
      <PageHead title="Colors">Turn a color off when the spool runs out. Hold a printed sample next to the screen to calibrate its value. Past orders keep the color they were placed with.</PageHead>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map((c) => (
          <li key={c.id} className="rounded-md border border-line bg-white p-4">
            <ActionForm action={saveColor} submit="Save" variant="outline" size="sm" className="grid gap-3.5">
              <input type="hidden" name="id" value={c.id} />
              <Field id={`n-${c.id}`} label="Name"><Input id={`n-${c.id}`} name="name" className="h-10 text-sm" defaultValue={c.name} required maxLength={40} /></Field>
              <ColorField id={`h-${c.id}`} initial={c.hex} />
              <div className="flex flex-wrap gap-x-5 gap-y-2"><Check name="available" label="In stock" defaultChecked={c.is_available} /><Check name="calibrated" label="Matched to filament" defaultChecked={c.is_calibrated} /></div>
            </ActionForm>
          </li>
        ))}
      </ul>
      <Panel title="Add a color" className="mt-6 max-w-md"><ActionForm action={saveColor} submit="Add color" size="sm" reset className="grid gap-4"><Field id="new-name" label="Name"><Input id="new-name" name="name" required maxLength={40} /></Field><ColorField id="new-hex" initial="#1489B8" /></ActionForm></Panel>
    </>
  );
}
