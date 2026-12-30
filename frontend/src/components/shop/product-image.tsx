import Image, { type StaticImageData } from "next/image";
import { DesignSvg } from "@/components/preview/design-svg";
import { defaultDesign, showsRing } from "@/lib/catalog/design";
import { thumbOf } from "@/lib/catalog/photos";
import type { FilamentColor, Product } from "@/lib/catalog/types";
import { hexMap, lighten } from "@/lib/color";
import { cn } from "@/lib/cn";
import { tryBuild } from "@/lib/geometry";
import keychain from "../../../public/renders/card-customized-name-keychain.webp";
import clicker from "../../../public/renders/card-clicker.webp";
import nameClicker from "../../../public/renders/card-customized-name-clicker.webp";
import rollOn from "../../../public/renders/card-customized-roll-on-holder.webp";
import coffeeCups from "../../../public/renders/card-coffee-cups-clicker.webp";
import matchaWhisk from "../../../public/renders/card-matcha-whisk-clicker.webp";
import ghost from "../../../public/renders/card-ghost-clicker.webp";
import bee from "../../../public/renders/card-bee-clicker.webp";
import dumpling from "../../../public/renders/card-dumpling-clicker.webp";

/** Renders of the production geometry. An image uploaded in the admin dashboard takes their place. */
const RENDERS: Record<string, StaticImageData> = {
  "customized-name-keychain": keychain, clicker, "customized-name-clicker": nameClicker, "customized-roll-on-holder": rollOn,
  // Bought-in designs, rendered from the licensed plates in assets/clickers. The plates
  // stay out of git; these images are all the site ever shows of them.
  "coffee-cups-clicker": coffeeCups, "matcha-whisk-clicker": matchaWhisk,
  "ghost-clicker": ghost, "bee-clicker": bee, "dumpling-clicker": dumpling,
};
const PANELS: Record<Product["generator"], string> = { "name-keychain": lighten("#F8CB1C", 0.5), clicker: lighten("#8FCBEE", 0.42), "name-clicker": lighten("#F7C4D2", 0.18), "roll-on-holder": lighten("#9CB86B", 0.55), preset: lighten("#C8B6E2", 0.3) };

export function ProductImage({ product, colors, className, sizes, priority, zoom }: { product: Product; colors: FilamentColor[]; className?: string; sizes: string; priority?: boolean; zoom?: boolean }) {
  const motion = zoom && "transition-transform duration-300 ease-(--ease-key) group-hover:scale-[1.045]";
  const photo = product.images[0];
  if (photo)
    // eslint-disable-next-line @next/next/no-img-element
    return <div className={cn("overflow-hidden", className)}><img src={thumbOf(photo.url)} srcSet={thumbOf(photo.url) === photo.url ? undefined : `${thumbOf(photo.url)} 640w, ${photo.url} 1600w`} sizes={sizes} alt={photo.alt || product.name} className={cn("size-full object-cover", motion)} loading={priority ? "eager" : "lazy"} /></div>;
  const render = RENDERS[product.slug];
  const d = defaultDesign(product, product.presets[0]);
  // A preset has no geometry to draw, so it shows its uploaded photo or the bare panel.
  const built = render || product.generator === "preset" ? null : tryBuild(d).design;
  return (
    <div className={cn("grid place-items-center overflow-hidden", className)} style={{ background: PANELS[product.generator] }}>
      {render && <Image src={render} alt={`${product.name}, 3D render`} sizes={sizes} priority={priority} className={cn("max-h-[72%] w-[78%] object-contain", motion)} />}
      {built && <DesignSvg design={built} colors={hexMap(d.colors, colors)} showRing={showsRing(product, d)} title={product.name} className={cn("max-h-[80%] w-[80%]", motion)} />}
    </div>
  );
}
