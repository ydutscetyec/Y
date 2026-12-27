import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { StudioLoader } from "@/components/studio/studio";
import { Empty } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import type { DesignConfig } from "@/lib/geometry/types";
import { getUser } from "@/lib/server/auth";
import { getCatalog } from "@/lib/server/catalog";
import { asCustomer } from "@/lib/server/db";
import { Link } from "@/components/ui/link";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
const find = async (slug: string) => (await getCatalog()).products.find((p) => p.slug === slug);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await find((await params).slug);
  return p ? { title: `Design your ${p.name}`, description: p.shortDescription, alternates: { canonical: `/customize/${p.slug}` } } : {};
}

export default async function Page({ params, searchParams }: Props) {
  const product = await find((await params).slug);
  if (!product) notFound();
  const { item, saved } = await searchParams;
  let start: { design: DesignConfig; variantKey: string | null } | null = null;
  if (typeof saved === "string" && z.uuid().safeParse(saved).success) {
    const user = await getUser();
    // row level security: someone else's design id simply finds nothing
    const [row] = user ? await asCustomer(user.id, (tx) => tx`select config, variant_key from saved_designs where id = ${saved}`) : [];
    if (row) start = { design: row.config as DesignConfig, variantKey: row.variant_key };
  }
  if (!product.isAvailable)
    return <div className="wrap py-20"><Empty title={`${product.name} isn't available right now`} action={<Button asChild><Link href="/shop">See other products</Link></Button>}>We&apos;ve paused orders for this one. Everything else is still open for customizing.</Empty></div>;
  return <StudioLoader product={product} editKey={typeof item === "string" ? item : null} saved={start} />;
}
