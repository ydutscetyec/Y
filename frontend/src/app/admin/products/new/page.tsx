import type { Metadata } from "next";
import { Link } from "@/components/ui/link";
import { ProductForm } from "@/components/admin/product-form";
import { PageHead } from "@/components/ui/misc";
import { fontOptions } from "@/lib/geometry";
import { requireAdminPage } from "@/lib/server/auth";
import { ready } from "@/lib/server/env";
import { blankProducts, formLists } from "@/lib/server/products";

export const metadata: Metadata = { title: "Add a product" };
export default async function Page() {
  await requireAdminPage();
  const lists = await formLists();
  const blanks = await blankProducts(lists.categories[0]?.id ?? "", lists.rings);
  return (
    <>
      <Link href="/admin/products" className="text-sm font-medium text-muted hover:text-navy hover:underline">All products</Link>
      <PageHead title="Add a product" />
      <ProductForm initial={blanks.preset} blanks={blanks} {...lists} fonts={fontOptions} canUpload={ready.storage} />
    </>
  );
}
