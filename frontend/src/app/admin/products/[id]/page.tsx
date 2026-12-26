import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ActionForm } from "@/components/admin/action-form";
import { ImagesField, OptionEditor, VariantEditor } from "@/components/admin/editors";
import { Panel } from "@/components/admin/ui";
import { Check, Field, Input, Select, Textarea } from "@/components/ui/form";
import { Badge, Notice, PageHead } from "@/components/ui/misc";
import { fontOptions } from "@/lib/geometry";
import { saveModel, saveProduct } from "@/lib/server/admin-actions";
import { requireAdminPage } from "@/lib/server/auth";
import { sql } from "@/lib/server/db";
import { ready } from "@/lib/server/env";

export const metadata: Metadata = { title: "Edit product" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const db = sql();
  const [[p], categories, options, variants, [model], colors] = await Promise.all([
    db`select * from products where id = ${id}`, db`select id, name from product_categories order by sort_order`,
    db`select id, key, kind, label, config, is_active from customization_options where product_id = ${id} order by sort_order`,
    db`select key, name, price_delta as "priceDelta", scale::float from product_variants where product_id = ${id} order by sort_order`,
    db`select * from product_models where product_id = ${id}`, db`select slug, name from filament_colors order by sort_order`,
  ]);
  if (!p) notFound();
  return (
    <>
      <Link href="/admin/products" className="text-sm font-medium text-muted hover:text-navy hover:underline">All products</Link>
      <PageHead title={p.name} action={p.status === "active" ? <Link href={`/product/${p.slug}`} className="text-sm font-semibold text-blue hover:underline">View on website</Link> : undefined} />
      <div className="grid items-start gap-6 xl:grid-cols-[1fr_1fr]">
        <Panel title="Details">
          {!p.price_confirmed && <Notice tone="warn" className="mb-5">This price is a starting value. Saving this form confirms it.</Notice>}
          <ActionForm action={saveProduct} submit="Save product" className="grid gap-4 sm:grid-cols-2">
            <input type="hidden" name="id" value={p.id} />
            <Field id="name" label="Name" className="sm:col-span-2"><Input id="name" name="name" defaultValue={p.name} required maxLength={120} /></Field>
            <Field id="price" label="Base price (₱)"><Input id="price" name="price" inputMode="decimal" defaultValue={(p.base_price / 100).toFixed(2)} required /></Field>
            <Field id="status" label="Status"><Select id="status" name="status" defaultValue={p.status}><option value="draft">Draft (hidden)</option><option value="active">Active</option><option value="archived">Archived</option></Select></Field>
            <Field id="category" label="Category"><Select id="category" name="category" defaultValue={p.category_id}>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
            <Field id="slug" label="Web address" hint={`/product/${p.slug}`}><Input id="slug" name="slug" defaultValue={p.slug} required pattern="[a-z0-9\-]+" /></Field>
            <Field id="short" label="Short description" className="sm:col-span-2"><Input id="short" name="short" defaultValue={p.short_description} maxLength={200} /></Field>
            <Field id="description" label="Description" className="sm:col-span-2"><Textarea id="description" name="description" defaultValue={p.description} maxLength={3000} rows={5} /></Field>
            <div className="grid grid-cols-2 gap-3"><Field id="min" label="Days, from"><Input id="min" name="min" type="number" min={0} max={90} defaultValue={p.production_days_min} required /></Field><Field id="max" label="to"><Input id="max" name="max" type="number" min={0} max={90} defaultValue={p.production_days_max} required /></Field></div>
            <div className="grid grid-cols-2 gap-3"><Field id="quantity" label="Max per design"><Input id="quantity" name="quantity" type="number" min={1} max={500} defaultValue={p.max_quantity} required /></Field><Field id="order" label="Position"><Input id="order" name="order" type="number" min={0} max={999} defaultValue={p.sort_order} required /></Field></div>
            <div className="sm:col-span-2"><ImagesField initial={p.images} canUpload={ready.storage} /></div>
            <div className="sm:col-span-2"><Check name="available" label="Taking orders" hint="Turn off to pause this product without hiding it." defaultChecked={p.is_available} /></div>
          </ActionForm>
        </Panel>
        <div className="grid gap-6">
          <Panel title="Customization options" note="What customers can change, and what it costs.">
            <div className="-my-5 divide-y divide-line">{options.map((o) => <OptionEditor key={o.id} option={o as never} colors={colors as never} fonts={fontOptions} />)}</div>
          </Panel>
          <Panel title="Sizes" note="Customers see a size picker when there is more than one."><VariantEditor id={p.id} initial={variants as never} scalable={p.generator === "name-keychain"} /></Panel>
          <Panel title="3D model" action={model?.print_verified ? <Badge tone="ok">Print checked</Badge> : <Badge tone="warn">Not print-tested</Badge>}>
            <ActionForm action={saveModel} submit="Save model details" variant="outline" className="grid gap-4">
              <input type="hidden" name="id" value={p.id} />
              <p className="text-sm text-muted">Geometry: <b className="text-ink">{p.generator}</b>. Dimensions are set in backend/app/geometry/params.json so the preview and the STL always agree.</p>
              <Field id="note" label="Notes on this model"><Textarea id="note" name="note" rows={2} maxLength={500} defaultValue={model?.source_note} /></Field>
              <Check name="verified" label="I've printed this model and checked the fit" hint="Switch clips in, keycap seats and travels, letters sit in their pockets." defaultChecked={model?.print_verified} />
            </ActionForm>
          </Panel>
        </div>
      </div>
    </>
  );
}
