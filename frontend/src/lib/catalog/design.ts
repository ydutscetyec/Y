import { DesignError, fontOptions, PARTS, tryBuild, type BuiltDesign, type DesignConfig } from "@/lib/geometry";
export { lineKey } from "./line-key";
import type { AccessoryOption, Choice, ColorOption, FilamentColor, FontOption, Preset, Product, TextOption, Variant } from "./types";

export const textOption = (p: Product) => p.options.find((o): o is TextOption => o.kind === "text");
export const fontOption = (p: Product) => p.options.find((o): o is FontOption => o.kind === "font");
/** "Lobster", for a design with letters in it. A blank key and a shop-made plate have none. */
export const fontLabel = (d: Pick<DesignConfig, "generator" | "text" | "font">) => (d.generator !== "preset" && d.text.trim() ? fontOptions.find((f) => f.key === d.font)?.label : undefined);
export const colorOptions = (p: Product) => p.options.filter((o): o is ColorOption => o.kind === "color");
/** The keychain ring. */
export const accessoryOption = (p: Product) => p.options.find((o): o is AccessoryOption => o.kind === "accessory" && o.key === "accessory");
/** The only ring we have a model of. The others are shown by their photo. */
export const DRAWN_RING = "split-ring";
/** Whether to draw the ring. A cart or saved design may still name one the shop stopped offering. */
export const showsRing = (p: Product | undefined, d: Pick<DesignConfig, "accessory">) => d.accessory === DRAWN_RING && !!p && !!accessoryOption(p)?.config.choices.some((c) => c.key === DRAWN_RING);
/** A list as customers see it: one entry for each kind, with its colors inside. */
export function groupChoices(list: Choice[]) {
  const groups: { name: string; list: Choice[] }[] = [];
  for (const c of list) {
    const same = c.group && groups.find((g) => g.list[0].group === c.group);
    if (same) same.list.push(c);
    else groups.push({ name: c.group || c.label, list: [c] });
  }
  return groups;
}
/** "Swivel clip, Red" is just "Red" once the kind has been named. */
export const shortLabel = (c: Choice) => (c.group && c.label.startsWith(`${c.group}, `) ? c.label.slice(c.group.length + 2) : c.label);
/** The shop's own pick-one lists. */
export const choiceOptions = (p: Product) => p.options.filter((o): o is AccessoryOption => o.kind === "accessory" && o.key !== "accessory");
/** Colors a part can be printed in, in palette order. */
export const colorsFor = (o: ColorOption, colors: FilamentColor[]) => (o.config.choices?.length ? colors.filter((c) => o.config.choices!.includes(c.slug)) : colors);
/** What a product calls its versions: only the generated keychain really has sizes. */
export const variantLabel = (p: Pick<Product, "generator">) => (p.generator === "name-keychain" ? "Size" : "Version");
export const variantOf = (p: Product, key?: string | null): Variant | undefined => p.variants.find((v) => v.key === key) ?? p.variants.find((v) => !v.unavailable) ?? p.variants[0];
/** The least a piece can cost, for "From ₱40". */
export const startingPrice = (p: Pick<Product, "basePrice" | "variants">) => {
  const deltas = p.variants.filter((v) => !v.unavailable).map((v) => v.priceDelta);
  return Math.max(0, p.basePrice + (deltas.length ? Math.min(...deltas) : 0));
};
export const isCustomizable = (p: Pick<Product, "options">) => p.options.length > 0;

/** The product's starting design, optionally with one of its presets applied. */
export function defaultDesign(p: Product, preset?: Preset): DesignConfig {
  const colors: DesignConfig["colors"] = {};
  for (const o of colorOptions(p)) colors[o.key] = preset?.colors[o.key] ?? o.config.default;
  const lists = choiceOptions(p), ring = accessoryOption(p)?.config;
  return {
    ...(lists.length ? { choices: Object.fromEntries(lists.map((o) => [o.key, o.config.default])) } : {}),
    generator: p.generator,
    text: preset ? preset.text : (textOption(p)?.config.default ?? ""),
    font: fontOption(p)?.config.default ?? "fredoka-one",
    colors,
    accessory: ring ? (ring.choices.find((c) => c.key === preset?.accessory)?.key ?? ring.default) : "none",
  };
}

/** Rows to show in the studio: a legend color means nothing on a blank key, nor a heart color without a heart. */
export const visibleColorOptions = (p: Product, d: Pick<DesignConfig, "text" | "choices">) =>
  colorOptions(p).filter((o) => (!o.config.needsText || d.text.trim() !== "") && !(p.generator === "roll-on-holder" && o.key === "heart" && d.choices?.top === "side"));

export interface DesignIssue { field: "text" | "font" | "color" | "accessory" | "choice" | "variant" | "product"; message: string }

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
  for (const o of visibleColorOptions(product, { text, choices: input.choices })) {
    const slug = input.colors[o.key];
    const color = colors.find((c) => c.slug === slug);
    if (!color) issues.push({ field: "color", message: `Choose a color for the ${o.label.toLowerCase()}.` });
    else if (!color.isAvailable) issues.push({ field: "color", message: `${color.name} is out of stock. Pick another color for the ${o.label.toLowerCase()}.` });
    else if (o.config.choices?.length && !o.config.choices.includes(color.slug)) issues.push({ field: "color", message: `The ${o.label.toLowerCase()} doesn't come in ${color.name}. Pick another color.` });
    if (slug) clean[o.key] = slug;
  }

  const a = accessoryOption(product);
  const choice = a?.config.choices.find((c) => c.key === input.accessory);
  if (a && (!choice || choice.unavailable)) issues.push({ field: "accessory", message: `Choose an available ${a.label.toLowerCase()}.` });
  const choices: Record<string, string> = {};
  for (const o of choiceOptions(product)) {
    const picked = o.config.choices.find((c) => c.key === input.choices?.[o.key]);
    if (!picked) issues.push({ field: "choice", message: `Choose a ${o.label.toLowerCase()}.` });
    else if (picked.unavailable) issues.push({ field: "choice", message: `${picked.label} is out of stock. Pick another ${o.label.toLowerCase()}.` });
    if (picked) choices[o.key] = picked.key;
  }
  const version = product.variants.find((v) => v.key === variantKey);
  if (variantKey && !version) issues.push({ field: "variant", message: `Choose an available ${variantLabel(product).toLowerCase()}.` });
  else if (version?.unavailable) issues.push({ field: "variant", message: `${version.name} is out of stock. Pick another ${variantLabel(product).toLowerCase()}.` });
  if (!product.isAvailable) issues.push({ field: "product", message: `${product.name} isn't available right now.` });

  const design: DesignConfig = { generator: product.generator, text: text.trim().replace(/\s+/g, " "), font, colors: clean, accessory: choice?.key ?? "none", ...(Object.keys(choices).length ? { choices } : {}) };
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
  const [front, back] = p.generator === "name-keychain" ? [d.colors.letters, d.colors.plate] : p.generator === "roll-on-holder" ? [d.colors.letters, d.colors.body] : [d.colors.legend, d.colors.button];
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
