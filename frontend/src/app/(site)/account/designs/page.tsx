import type { Metadata } from "next";
import { Link } from "@/components/ui/link";
import { DeleteDesign } from "@/components/account/delete-design";
import { ItemArt } from "@/components/shop/item-art";
import { Button } from "@/components/ui/button";
import { Empty, PageHead } from "@/components/ui/misc";
import { showsRing, variantOf } from "@/lib/catalog/design";
import { photoFor } from "@/lib/catalog/photos";
import { hexMap } from "@/lib/color";
import { tryBuild } from "@/lib/geometry";
import type { DesignConfig } from "@/lib/geometry/types";
import { formatDate } from "@/lib/money";
import { requireUserPage } from "@/lib/server/auth";
import { getCatalog } from "@/lib/server/catalog";
import { asCustomer } from "@/lib/server/db";

export const metadata: Metadata = { title: "Saved designs", robots: { index: false } };
export default async function Page() {
  const user = await requireUserPage("/account/designs");
  const [{ products, colors }, rows] = await Promise.all([getCatalog(), asCustomer(user.id, (tx) => tx`select id, product_id, name, variant_key, config, created_at from saved_designs where user_id = ${user.id} order by created_at desc`)]);
  return (
    <>
      <PageHead title="Saved Designs">Open one to keep editing or add it to your cart.</PageHead>
      {rows.length ? (
        <ul className="grid gap-x-6 gap-y-9 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((r) => {
            const p = products.find((x) => x.id === r.product_id), c = r.config as DesignConfig;
            const { design } = tryBuild({ ...c, scale: p && variantOf(p, r.variant_key)?.scale });
            return (
              <li key={r.id}>
                <div className="grid h-40 place-items-center rounded-lg bg-soft p-4"><ItemArt design={design} colors={hexMap(c.colors, colors)} showRing={showsRing(p, c)} photo={p && photoFor(p, r.variant_key)?.url} title={r.name} /></div>
                <h2 className="mt-3 truncate text-base">{r.name}</h2>
                <p className="text-sm text-muted">{p?.name ?? "No longer sold"}, {formatDate(r.created_at)}</p>
                <div className="mt-3 flex gap-2">{p && <Button asChild size="sm" variant="outline"><Link href={`/customize/${p.slug}?saved=${r.id}`}>Open</Link></Button>}<DeleteDesign id={r.id} name={r.name} /></div>
              </li>
            );
          })}
        </ul>
      ) : <Empty title="No saved designs" action={<Button asChild><Link href="/customize">Open the studio</Link></Button>}>Press Save in the studio to keep a design here without ordering it.</Empty>}
    </>
  );
}
