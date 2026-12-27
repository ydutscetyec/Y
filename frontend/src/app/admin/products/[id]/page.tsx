import type { Metadata } from "next";
import { Link } from "@/components/ui/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ActionForm } from "@/components/admin/action-form";
import { ProductForm } from "@/components/admin/product-form";
import { Panel } from "@/components/admin/ui";
import { Check, Field, Textarea } from "@/components/ui/form";
import { Badge, PageHead } from "@/components/ui/misc";
import { fontOptions } from "@/lib/geometry";
import { saveModel } from "@/lib/server/admin-actions";
import { requireAdminPage } from "@/lib/server/auth";
import { sql } from "@/lib/server/db";
import { ready } from "@/lib/server/env";
import { formLists, readProduct } from "@/lib/server/products";

export const metadata: Metadata = { title: "Edit product" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [p, lists, [model]] = await Promise.all([readProduct(id), formLists(), sql()`select source_note, print_verified from product_models where product_id = ${id}`]);
  if (!p) notFound();
  const drawn = p.generator !== "preset";
  return (
    <>
      <Link href="/admin/products" className="text-sm font-medium text-muted hover:text-navy hover:underline">All products</Link>
      <PageHead title={p.name} />
      <ProductForm key={p.id} initial={p} {...lists} fonts={fontOptions} canUpload={ready.storage} />
      <Panel title={drawn ? "3D model" : "Your print file"} action={model?.print_verified ? <Badge tone="ok">Print checked</Badge> : <Badge tone="warn">Not print-tested</Badge>} className="mt-6 xl:mr-[22.5rem]">
        <ActionForm action={saveModel} submit={drawn ? "Save model details" : "Save notes"} variant="outline" className="grid gap-4">
          <input type="hidden" name="id" value={p.id!} />
          {drawn && <p className="text-sm text-muted">Geometry: <b className="text-ink">{p.generator}</b>. Dimensions are set in backend/app/geometry/params.json so the preview and the STL always agree.</p>}
          <Field id="note" label="Your notes" hint="Only administrators see this."><Textarea id="note" name="note" rows={2} maxLength={500} defaultValue={model?.source_note} /></Field>
          <Check name="verified" label="I've printed this and checked the fit" hint={drawn ? "Switch clips in, keycap seats and travels, letters sit in their pockets." : undefined} defaultChecked={model?.print_verified} />
        </ActionForm>
      </Panel>
    </>
  );
}
