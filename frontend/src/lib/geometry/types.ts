/** All lengths are millimetres, Y up, plate or body resting on z = 0. */
export type Pt = [number, number];
export type Ring = Pt[];
export interface Poly {
  outer: Ring;
  holes: Ring[];
}

export type GeneratorKey = "name-keychain" | "clicker" | "name-clicker";

/** Colour roles a customer can set. */
export type Role = "plate" | "letters" | "body" | "button" | "legend";
/** Bought-in hardware: shown in the preview, never coloured or printed. */
export type HardwareRole = "switch" | "ring";

/**
 * The one object both previews, the cart, the order and the STL generator read.
 * Colour values are filament slugs; the hex comes from the colour table.
 */
export interface DesignConfig {
  generator: GeneratorKey;
  text: string;
  font: string;
  colors: Partial<Record<Role, string>>;
  accessory: string;
}

export type Solid =
  | { kind: "extrude"; role: Role | HardwareRole; polys: Poly[]; z0: number; z1: number; key?: number }
  | { kind: "loft"; role: Role | HardwareRole; width: number; topWidth: number; radius: number; at: Pt; z0: number; z1: number; key?: number };

/** Painter's-order layer for the 2D view. `lift` is its thickness, for the drawn edge. */
export interface FlatLayer {
  role: Role | HardwareRole;
  d: string;
  lift: number;
  tone?: "face" | "recess" | "skirt";
}

export interface RingMount {
  hole: Pt;
  z: number;
  /** direction the split ring hangs away from the part */
  dir: Pt;
  rim: number;
}

export interface BuiltDesign {
  generator: GeneratorKey;
  text: string;
  /** overall printed size: length, height, thickness */
  size: [number, number, number];
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  solids: Solid[];
  flat: FlatLayer[];
  ring: RingMount;
  travel: number;
}

export class DesignError extends Error {
  constructor(
    public code: "empty_text" | "unsupported_character" | "too_long" | "plate_split" | "tab_detached",
    message: string,
  ) {
    super(message);
    this.name = "DesignError";
  }
}
