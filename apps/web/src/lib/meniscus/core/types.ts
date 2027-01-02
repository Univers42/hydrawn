import type { Geometry, Shape } from "./shapes.ts";

// `| undefined` is written out wherever a key is set with no value: a shape
// that says nothing of its tint is still read into a surface that has the key
// (`Morph.read`), and a frame always carries `tone` and `light` (`Registry`).
export interface Material {
  variant?: "regular" | "clear" | undefined;
  tint?: string | undefined;
  interactive?: boolean;
  // How much of the tint lies over what is seen through, 0..1. Unset, the
  // variant says: a regular glass is lightly veiled, a clear one hardly.
  density?: number | undefined;
  // How far what is seen through is scattered, in CSS pixels. Unset, the
  // size of the glass says.
  frost?: number | undefined;
}

export interface GlassOptions extends Material {
  id: string;
  shape?: Shape;
  union?: string;
  // A flowing shape keeps its identity across any distance (selection
  // lozenges, thumbs) and stretches along its travel velocity.
  flow?: boolean;
  // Focus alone lifts the glass slightly, for text-entry capsules.
  focusLift?: boolean;
}

export interface Preferences {
  reducedMotion?: boolean;
  reducedTransparency?: boolean;
  increasedContrast?: boolean;
}

export interface ContainerOptions extends Preferences {
  spacing?: number;
  backdropLuminance?: number;
  name?: string;
  // What the glass lies on: on a light ground its edge is drawn with a fine
  // dark line as well as the light, since light alone is lost on white.
  tone?: "light" | "dark";
}

export interface Surface extends Geometry, Material {
  id: string;
  presence: number;
  // 0..1 ramp toward a clear magnifying lens while held or dragged.
  lens?: number | undefined;
}

export interface Frame {
  time: number;
  moving: boolean;
  spacing: number;
  surfaces: Surface[];
  ground: "glass" | "frost" | "solid";
  tone?: "light" | "dark" | undefined;
  light?: { x: number; y: number; radius: number; strength: number } | undefined;
}
