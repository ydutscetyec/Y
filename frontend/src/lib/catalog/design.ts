import { DesignError, PARTS, tryBuild, type BuiltDesign, type DesignConfig } from "@/lib/geometry";
export { lineKey } from "./line-key";
import type { AccessoryOption, ColorOption, FilamentColor, FontOption, Preset, Product, TextOption, Variant } from "./types";

export const textOption = (p: Product) => p.options.find((o): o is TextOption => o.kind === "text");
export const fontOption = (p: Product) => p.options.find((o): o is FontOption => o.kind === "font");
export const colorOptions = (p: Product) => p.options.filter((o): o is ColorOption => o.kind === "color");
export const accessoryOption = (p: Product) => p.options.find((o): o is AccessoryOption => o.kind === "accessory");
/** What a product calls its versions: only the generated keychain really has sizes. */
export const variantLabel = (p: Pick<Product, "generator">) => (p.generator === "name-keychain" ? "Size" : "Version");
export const variantOf = (p: Product, key?: string | null): Variant | undefined => p.variants.find((v) => v.key === key) ?? p.variants[0];

/** The product's starting design, optionally with one of its presets applied. */
export function defaultDesign(p: Product, preset?: Preset): DesignConfig {
  const colors: DesignConfig["colors"] = {};
  for (const o of colorOptions(p)) colors[o.key] = preset?.colors[o.key] ?? o.config.default;
  return {
    generator: p.generator,
    text: preset ? preset.text : (textOption(p)?.config.default ?? ""),
    font: fontOption(p)?.config.default ?? "fredoka-one",
    colors,
    accessory: preset?.accessory ?? accessoryOption(p)?.config.default ?? "none",
  };
}

/** Rows to show in the studio: a legend color means nothing on a blank key. */
export const visibleColorOptions = (p: Product, d: Pick<DesignConfig, "text">) =>
  colorOptions(p).filter((o) => !o.config.needsText || d.text.trim() !== "");

export interface DesignIssue { field: "text" | "font" | "color" | "accessory" | "variant" | "product"; message: string }

/**
 * Checks a design against what the product really offers and what the printer can make.
 * Runs in the browser while typing and again on the server before an order is accepted.
 * Returns a normalised copy, so unknown keys never reach the database.
 */
export function checkDesign(
  product: Product,
  input: DesignConfig,
  colors: FilamentColor[],
  variantKey?: string | null,
): { design: DesignConfig; built: BuiltDesign | null; issues: DesignIssue[] } {
  const issues: DesignIssue[] = [];
  const t = textOption(product);
  const text = t ? (t.config.uppercase ? input.text.toUpperCase() : input.text) : "";
  if (t) {
    const n = [...text.trim()].length;
    if (n < t.config.min) issues.push({ field: "text", message: `Enter a ${t.label.toLowerCase()} to personalize.` });
    else if (n > t.config.max) issues.push({ field: "text", message: `Use ${t.config.max} characters or fewer.` });
  }

  const f = fontOption(product);
  const font = f ? input.font : "fredoka-one";
  if (f && !f.config.choices.includes(font)) issues.push({ field: "font", message: "Choose one of the available fonts." });

  const clean: DesignConfig["colors"] = {};
  for (const o of visibleColorOptions(product, { text })) {
    const slug = input.colors[o.key];
    const color = colors.find((c) => c.slug === slug);
    if (!color) issues.push({ field: "color", message: `Choose a color for the ${o.label.toLowerCase()}.` });
    else if (!color.isAvailable) issues.push({ field: "color", message: `${color.name} is out of stock. Pick another color for the ${o.label.toLowerCase()}.` });
    if (slug) clean[o.key] = slug;
  }

  const a = accessoryOption(product);
  const choice = a?.config.choices.find((c) => c.key === input.accessory);
  if (a && (!choice || choice.unavailable)) issues.push({ field: "accessory", message: `Choose an available ${a.label.toLowerCase()}.` });
  if (variantKey && !product.variants.some((v) => v.key === variantKey)) issues.push({ field: "variant", message: "Choose an available size." });
  if (!product.isAvailable) issues.push({ field: "product", message: `${product.name} isn't available right now.` });

  const design: DesignConfig = { generator: product.generator, text: text.trim().replace(/\s+/g, " "), font, colors: clean, accessory: choice?.key ?? "none" };
  let built: BuiltDesign | null = null;
  // A preset is a fixed design with no geometry of ours, so there is nothing to build
  // and nothing a build could invalidate. Its colours and variant are checked above.
  if (product.generator !== "preset" && !issues.some((i) => i.field === "text")) {
    const r = tryBuild({ ...design, scale: variantOf(product, variantKey)?.scale });
    if (r.error) issues.push({ field: "text", message: r.error instanceof DesignError ? r.error.message : "This name can't be printed." });
    else {
      built = r.design;
      design.text = built.text;
    }
  }
  return { design, built, issues };
}

/** Letters that vanish into the part behind them. A warning, never a blocker. */
export function contrastNote(p: Product, d: DesignConfig, colors: FilamentColor[]): string | null {
  if (!d.text.trim()) return null;
  const [front, back] = p.generator === "name-keychain" ? [d.colors.letters, d.colors.plate] : [d.colors.legend, d.colors.button];
  const a = colors.find((c) => c.slug === front), b = colors.find((c) => c.slug === back);
  if (!a || !b) return null;
  const lum = (hex: string) => {
    const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  };
  const [hi, lo] = [lum(a.hex), lum(b.hex)].sort((x, y) => y - x);
  if ((hi + 0.05) / (lo + 0.05) >= 1.6) return null;
  return a.slug === b.slug
    ? `The letters and the part behind them are both ${a.name}, so the name will be hard to read.`
    : `${a.name} on ${b.name} is hard to read. Try a lighter or darker letter color.`;
}

export const partLabel = (p: Product, role: string) =>
  colorOptions(p).find((o) => o.key === role)?.label ?? PARTS[p.generator].find((x) => x.role === role)?.label ?? role;
