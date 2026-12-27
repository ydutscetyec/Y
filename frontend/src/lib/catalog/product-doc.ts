import type { GeneratorKey } from "@/lib/geometry/types";
import type { Option } from "./types";

/** A product while an administrator is editing it: one object, saved in one go. */
export type OptionDraft = Option & { active: boolean };
export interface VariantDraft { key: string; name: string; priceDelta: number; scale: number | null; inStock: boolean }
export interface ProductDraft {
  id: string | null; generator: GeneratorKey; name: string; slug: string; category: string; newCategory: string; price: number;
  short: string; description: string; status: "draft" | "active" | "archived"; available: boolean; days: [number, number]; maxQuantity: number; position: number | null;
  images: { url: string; alt: string; variant?: string }[];
  variants: VariantDraft[];
  options: OptionDraft[];
}
export interface ProductDoc extends Omit<ProductDraft, "options"> {
  /** `fixed` parts belong to the 3D model and can't be removed */
  options: (OptionDraft & { fixed?: boolean })[];
  priceConfirmed: boolean;
  /** the render that ships with a few products, used until a photo is added */
  builtInPhoto: string | null;
}
