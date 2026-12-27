import { Link } from "@/components/ui/link";
import { Badge } from "@/components/ui/misc";
import { buttonStyles } from "@/components/ui/button";
import { isCustomizable, startingPrice } from "@/lib/catalog/design";
import type { FilamentColor, Product } from "@/lib/catalog/types";
import { cn } from "@/lib/cn";
import { peso } from "@/lib/money";
import { ProductImage } from "./product-image";

export function ProductCard({ product: p, colors, sizes = "(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw", heading = "h3", priority }: { product: Product; colors: FilamentColor[]; sizes?: string; heading?: "h2" | "h3"; priority?: boolean }) {
  const H = heading, custom = isCustomizable(p) || p.variants.length > 1;
  return (
    <article className="group relative flex flex-col">
      <div className="relative">
        <ProductImage product={p} colors={colors} sizes={sizes} priority={priority} zoom className="aspect-[7/6] rounded-lg" />
        {(custom || !p.isAvailable) && <Badge className="absolute left-3 top-3 bg-white text-navy">{p.isAvailable ? "Customizable" : "Unavailable"}</Badge>}
      </div>
      <div className="flex flex-1 flex-col pt-5">
        <H className="text-h3">
          <Link href={`/product/${p.slug}`} className="after:absolute after:inset-0 after:content-['']">{p.name}</Link>
        </H>
        <p className="mt-1.5 text-muted">{p.shortDescription}</p>
        <div className="mt-auto flex items-center justify-between gap-3 pt-5">
          <p>{custom && <span className="text-sm text-muted">From </span>}<span className="tabular font-display text-lg font-bold text-navy">{peso(startingPrice(p))}</span></p>
          {p.isAvailable && (
            <Link href={`/customize/${p.slug}`} aria-label={`${custom ? "Customize" : "Order"} ${p.name}`} className={cn(buttonStyles({ variant: "outline", size: "sm" }), "relative z-10 group-hover:border-blue group-hover:bg-blue group-hover:text-white group-hover:[--key-edge:#081b49]")}>{custom ? "Customize" : "Order"}</Link>
          )}
        </div>
      </div>
    </article>
  );
}
