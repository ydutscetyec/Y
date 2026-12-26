import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/admin/action-form";
import { Panel, Table } from "@/components/admin/ui";
import { Field, Input, Select } from "@/components/ui/form";
import { Badge, PageHead } from "@/components/ui/misc";
import { peso } from "@/lib/money";
import { createProduct } from "@/lib/server/admin-actions";
import { requireAdminPage } from "@/lib/server/auth";
import { sql } from "@/lib/server/db";

export const metadata: Metadata = { title: "Products" };
const TONE = { active: "ok", draft: "neutral", archived: "bad" } as const;
export default async function Page() {
  await requireAdminPage();
  const [rows, categories] = await Promise.all([
    sql()`select p.*, c.name as category, m.print_verified from products p join product_categories c on c.id = p.category_id left join product_models m on m.product_id = p.id order by p.status, p.sort_order, p.name`,
    sql()`select id, name from product_categories order by sort_order`,
  ]);
  return (
    <>
      <PageHead title="Products" />
      <Table head={["Product", "Category", "Status", "Price", "3D model"]}>
        {rows.map((p) => (
          <tr key={p.id} className="hover:bg-soft/60">
            <td><Link href={`/admin/products/${p.id}`} className="font-semibold text-blue hover:underline">{p.name}</Link><p className="text-xs text-muted">/product/{p.slug}</p></td><td>{p.category}</td>
            <td className="space-x-1.5"><Badge tone={TONE[p.status as keyof typeof TONE]}>{p.status[0].toUpperCase() + p.status.slice(1)}</Badge>{!p.is_available && <Badge tone="warn">Paused</Badge>}</td>
            <td className="tabular"><span className="font-semibold">{peso(p.base_price)}</span>{!p.price_confirmed && <Badge tone="warn" className="ml-2">Not confirmed</Badge>}</td>
            <td>{p.print_verified ? <Badge tone="ok">Print checked</Badge> : <Badge tone="warn">Not print-tested</Badge>}</td>
          </tr>
        ))}
      </Table>
      <Panel title="Add a product" note="Each product is built on one of the three models the generator can make." className="mt-6 max-w-3xl">
        <ActionForm action={createProduct} submit="Create draft" className="grid gap-4 sm:grid-cols-2">
          <Field id="name" label="Name"><Input id="name" name="name" required maxLength={120} /></Field>
          <Field id="price" label="Base price (₱)"><Input id="price" name="price" inputMode="decimal" required /></Field>
          <Field id="generator" label="Model"><Select id="generator" name="generator"><option value="name-keychain">Name keychain</option><option value="clicker">Single clicker</option><option value="name-clicker">Name clicker</option><option value="preset">Bought-in design</option></Select></Field>
          <Field id="category" label="Category"><Select id="category" name="category">{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
        </ActionForm>
      </Panel>
    </>
  );
}
