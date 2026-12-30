import { buildClicker, buildNameClicker } from "./clicker";
import { buildHolder } from "./holder";
import { buildKeychain } from "./keychain";
import { DesignError, type BuiltDesign, type DesignConfig, type GeneratorKey, type Role } from "./types";

export * from "./types";
export { fontOptions } from "./font";
export { P as params } from "./font";
export { maxLength } from "./keychain";

/** The colorable parts each product really has, in the order the studio lists them. */
export const PARTS: Record<GeneratorKey, { role: Role; label: string }[]> = {
  "name-keychain": [
    { role: "letters", label: "Letters" },
    { role: "plate", label: "Backplate" },
  ],
  clicker: [
    { role: "body", label: "Main body" },
    { role: "button", label: "Button" },
    { role: "legend", label: "Initial" },
  ],
  "name-clicker": [
    { role: "body", label: "Main body" },
    { role: "button", label: "Buttons" },
    { role: "legend", label: "Letters" },
  ],
  "roll-on-holder": [
    { role: "body", label: "Body" },
    { role: "cap", label: "Cap" },
    { role: "heart", label: "Heart" },
    { role: "letters", label: "Letters" },
  ],
  // A preset's colourable parts differ per design, so they come from the database
  // (customization_options) rather than from a shape this code knows how to build.
  preset: [],
};

type BuildInput = Pick<DesignConfig, "generator" | "text" | "font" | "choices"> & { scale?: number };
const cache = new Map<string, BuiltDesign>();

/** Shape only: colors are applied by the renderers, so recoloring never rebuilds. */
export function buildDesign({ generator, text, font, scale, choices }: BuildInput): BuiltDesign {
  // A preset product has no generated geometry. The ternary below ends in a name clicker,
  // so without this a preset would quietly render as one. It throws a DesignError rather
  // than a plain Error so tryBuild turns it into a null design, the same "nothing to
  // draw" every caller already handles, instead of taking the page down.
  if (generator === "preset")
    throw new DesignError("not_generated", "This design is printed from the designer's own plate, so there is no model to build.");
  // the holder is the only shape a pick-one list changes
  const shape = generator === "roll-on-holder" ? `${choices?.top}/${choices?.flower}` : "";
  const id = `${generator}|${font}|${scale ?? ""}|${shape}|${text}`;
  const hit = cache.get(id);
  if (hit) return hit;
  const built =
    generator === "name-keychain" ? buildKeychain(text, font, scale)
    : generator === "clicker" ? buildClicker(text, font)
    : generator === "roll-on-holder" ? buildHolder(text, font, choices)
    : buildNameClicker(text, font);
  if (cache.size > 80) cache.delete(cache.keys().next().value!);
  cache.set(id, built);
  return built;
}

export function tryBuild(input: BuildInput): { design: BuiltDesign; error: null } | { design: null; error: DesignError } {
  try {
    return { design: buildDesign(input), error: null };
  } catch (e) {
    if (e instanceof DesignError) return { design: null, error: e };
    throw e;
  }
}
