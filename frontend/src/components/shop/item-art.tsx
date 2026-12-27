import { thumbOf } from "@/lib/catalog/photos";
import { ImageOff } from "lucide-react";
import { DesignSvg } from "@/components/preview/design-svg";
import type { HexMap } from "@/components/preview/model";
import type { BuiltDesign } from "@/lib/geometry/types";

/** A piece in a list: drawn when the shape is ours, otherwise shown by its photo. */
export function ItemArt({ design, colors, showRing, photo, title }: { design: BuiltDesign | null; colors: HexMap; showRing?: boolean; photo?: string | null; title: string }) {
  if (design) return <DesignSvg design={design} colors={colors} showRing={showRing} title={title} className="size-full" />;
  // eslint-disable-next-line @next/next/no-img-element
  if (photo) return <img src={thumbOf(photo)} alt={title} loading="lazy" className="size-full min-h-0 object-contain" />;
  return <ImageOff className="size-6 text-faint" aria-label="No photo yet" />;
}
