import { ImageOff, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Table } from "@/components/admin/ui";
import { Button } from "@/components/ui/button";
import { Badge, PageHead } from "@/components/ui/misc";
import { photosOf } from "@/lib/catalog/photos";
import { peso } from "@/lib/money";
import { requireAdminPage } from "@/lib/server/auth";
import { sql } from "@/lib/server/db";

export const metadata: Metadata = { title: "Products" };
const Thumb = ({ url }: { url?: string }) => (
  <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-md bg-soft">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {url ? <img src={url} alt="" loading="lazy" className="size-full object-cover" /> : <ImageOff className="size-4 text-faint" aria-hidden />}
  </span>
);
const TONE = { active: "ok", draft: "neutral", archived: "bad" } as const;
export default async function Page() {
  await requireAdminPage();
  const rows = await sql()`select p.*, c.name as category, m.print_verified, (select count(*)::int from product_variants v where v.product_id = p.id) as versions
    from products p join product_categories c on c.id = p.category_id left join product_models m on m.product_id = p.id order by array_position(array['active','draft','archived']::text[], p.status::text), p.sort_order, p.name`;
  return (
    <>
      <PageHead title="Products" action={<Button asChild><Link href="/admin/products/new"><Plus className="size-4.5" aria-hidden />Add product</Link></Button>} />
      <Table head={["Product", "Category", "Status", "Price", "Print"]}>
        {rows.map((p) => (
          <tr key={p.id} className="hover:bg-soft/60">
            <td><div className="flex items-center gap-3"><Thumb url={photosOf(p as never)[0]?.url} /><div><Link href={`/admin/products/${p.id}`} className="font-semibold text-blue hover:underline">{p.name}</Link><p className="text-xs text-muted">{p.versions > 1 ? `${p.versions} versions` : `/product/${p.slug}`}</p></div></div></td><td>{p.category}</td>
            <td className="space-x-1.5"><Badge tone={TONE[p.status as keyof typeof TONE]}>{{ active: "In the shop", draft: "Draft", archived: "Archived" }[p.status as string]}</Badge>{!p.is_available && <Badge tone="warn">Paused</Badge>}</td>
            <td className="tabular"><span className="font-semibold">{peso(p.base_price)}</span>{!p.price_confirmed && <Badge tone="warn" className="ml-2">Not confirmed</Badge>}</td>
            <td>{p.print_verified ? <Badge tone="ok">Print checked</Badge> : <Badge tone="warn">Not print-tested</Badge>}</td>
          </tr>
        ))}
      </Table>
    </>
  );
}
