/** All lengths are millimetres, Y up, plate or body resting on z = 0. */
export type Pt = [number, number];
export type Ring = Pt[];
export interface Poly {
  outer: Ring;
  holes: Ring[];
}

/** `preset` is a bought-in design: fixed shape, printed from the designer's own plate, never generated. */
export type GeneratorKey = "name-keychain" | "clicker" | "name-clicker" | "roll-on-holder" | "preset";

/** Color roles a customer can set. */
export type Role = "plate" | "letters" | "body" | "button" | "legend" | "cap" | "heart";
/** Bought-in hardware: shown in the preview, never colored or printed. */
export type HardwareRole = "switch" | "ring";

/**
 * The one object both previews, the cart, the order and the STL generator read.
 * Color values are filament slugs; the hex comes from the color table.
 */
export interface DesignConfig {
  generator: GeneratorKey;
  text: string;
  font: string;
  /** by part. The generated shapes use the roles above; a photo product names its own parts. */
  colors: Partial<Record<Role, string>> & Record<string, string | undefined>;
  accessory: string;
  /** answers to the shop's own pick-one lists: option key to choice key */
  choices?: Record<string, string>;
}

export type Solid =
  | {
      kind: "extrude"; role: Role | HardwareRole; polys: Poly[]; z0: number; z1: number; key?: number;
      /** which rims get the soft edge a real print has; stacked slabs only soften their free side */
      soft?: "top" | "bottom" | "both";
    }
  | { kind: "loft"; role: Role | HardwareRole; width: number; topWidth: number; radius: number; at: Pt; z0: number; z1: number; key?: number }
  /** An imported part placed as it is: the shop's own CAD, never re-modelled here. */
  | { kind: "part"; role: Role | HardwareRole; part: PartName; at: [number, number, number]; key?: number };

export type PartName = "ring_tab" | "keycap_round" | `holder_${"body" | "cap"}_${"heart" | "side"}` | "holder_heart_front" | "holder_heart_back";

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
    public code: "empty_text" | "unsupported_character" | "too_long" | "plate_split" | "tab_detached" | "not_generated",
    message: string,
  ) {
    super(message);
    this.name = "DesignError";
  }
}
