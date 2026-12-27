import type { Metadata } from "next";
import { Link } from "@/components/ui/link";
import { OptionEditor } from "@/components/admin/editors";
import { Panel } from "@/components/admin/ui";
import { PageHead } from "@/components/ui/misc";
import { fontOptions } from "@/lib/geometry";
import { requireAdminPage } from "@/lib/server/auth";
import { sql } from "@/lib/server/db";
import { ready } from "@/lib/server/env";

export const metadata: Metadata = { title: "Customization options" };
export default async function Page() {
  await requireAdminPage();
  const [products, options, colors] = await Promise.all([
    sql()`select id, name, status from products where status <> 'archived' order by sort_order, name`,
    sql()`select id, product_id, key, kind, label, config, is_active from customization_options order by sort_order`,
    sql()`select slug, name, hex from filament_colors order by sort_order`,
  ]);
  return (
    <>
      <PageHead title="Customization Options">A quick way to change prices and stock. To add or remove an option, open the product.</PageHead>
      <div className="grid items-start gap-5 xl:grid-cols-2">
        {products.map((p) => (
          <Panel key={p.id} title={p.name} action={<Link href={`/admin/products/${p.id}`} className="text-sm font-semibold text-blue hover:underline">Edit product</Link>}>
            <div className="-my-5 divide-y divide-line">{options.filter((o) => o.product_id === p.id).map((o) => <OptionEditor key={o.id} option={o as never} colors={colors as never} fonts={fontOptions} canUpload={ready.storage} />)}</div>
          </Panel>
        ))}
      </div>
    </>
  );
}
