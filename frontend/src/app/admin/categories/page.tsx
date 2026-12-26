import type { Metadata } from "next";
import { ActionForm } from "@/components/admin/action-form";
import { Panel } from "@/components/admin/ui";
import { Check, Field, Input } from "@/components/ui/form";
import { PageHead } from "@/components/ui/misc";
import { deleteCategory, saveCategory } from "@/lib/server/admin-actions";
import { requireAdminPage } from "@/lib/server/auth";
import { sql } from "@/lib/server/db";

export const metadata: Metadata = { title: "Categories" };
export default async function Page() {
  await requireAdminPage();
  const rows = await sql()`select c.*, (select count(*)::int from products p where p.category_id = c.id) as products from product_categories c order by sort_order, name`;
  const fields = (c?: (typeof rows)[number]) => { const k = c?.id ?? "new"; return (
    <>
      {c && <input type="hidden" name="id" value={c.id} />}
      <Field id={`name-${k}`} label="Name"><Input id={`name-${k}`} name="name" defaultValue={c?.name} required maxLength={80} /></Field>
      <Field id={`order-${k}`} label="Position"><Input id={`order-${k}`} name="order" type="number" min={0} max={999} defaultValue={c?.sort_order ?? rows.length + 1} /></Field>
      <Field id={`d-${k}`} label="Description" className="sm:col-span-2"><Input id={`d-${k}`} name="description" defaultValue={c?.description} maxLength={300} /></Field>
      {c && <div className="sm:col-span-2"><Check name="active" label="Show in the shop" defaultChecked={c.is_active} /></div>}
    </>); };
  return (
    <>
      <PageHead title="Categories" />
      <div className="grid gap-5 xl:grid-cols-2">
        {rows.map((c) => (
          <Panel key={c.id} title={c.name} note={`${c.products} ${c.products === 1 ? "product" : "products"}`} action={c.products === 0 ? <ActionForm action={deleteCategory} submit="Delete" variant="quiet" size="sm" confirm={`Delete ${c.name}?`}><input type="hidden" name="id" value={c.id} /></ActionForm> : undefined}>
            <ActionForm action={saveCategory} submit="Save category" variant="outline" size="sm" className="grid gap-4 sm:grid-cols-[1fr_7rem]">{fields(c)}</ActionForm>
          </Panel>
        ))}
        <Panel title="Add a category"><ActionForm action={saveCategory} submit="Add category" size="sm" reset className="grid gap-4 sm:grid-cols-[1fr_7rem]">{fields()}</ActionForm></Panel>
      </div>
    </>
  );
}
