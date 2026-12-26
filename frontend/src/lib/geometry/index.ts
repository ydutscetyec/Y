import { buildClicker, buildNameClicker } from "./clicker";
import { buildKeychain } from "./keychain";
import { DesignError, type BuiltDesign, type DesignConfig, type GeneratorKey, type Role } from "./types";

export * from "./types";
export { fontOptions } from "./font";
export { P as params } from "./font";
export { maxLength } from "./keychain";

/** The colourable parts each product really has, in the order the studio lists them. */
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
};

type BuildInput = Pick<DesignConfig, "generator" | "text" | "font"> & { scale?: number };
const cache = new Map<string, BuiltDesign>();

/** Shape only: colours are applied by the renderers, so recolouring never rebuilds. */
export function buildDesign({ generator, text, font, scale }: BuildInput): BuiltDesign {
  const id = `${generator}|${font}|${scale ?? ""}|${text}`;
  const hit = cache.get(id);
  if (hit) return hit;
  const built =
    generator === "name-keychain" ? buildKeychain(text, font, scale)
    : generator === "clicker" ? buildClicker(text, font)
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
