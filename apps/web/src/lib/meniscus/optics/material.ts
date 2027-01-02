import type { Frame, Surface } from "../core/types.ts";

export type Ground = Frame["ground"];
export const clamp = (x: number) => Math.min(1, Math.max(0, x));

// Caveat: a shorter side from 32 to 200px spans the optical range. Clamp
// beyond panel size so a full-width sheet remains legible.
export function material(s: Surface, ctx: CanvasRenderingContext2D) {
  const depth = clamp((Math.min(s.width, s.height) - 32) / 168);
  const clear = s.variant === "clear";
  // Caveat: the lens ramp interpolates regular toward clear and thickens
  // the bezel by up to 35%; a tinted glass keeps some of its hue at 1.
  const lens = s.lens ?? 0;
  ctx.clearRect(0, 0, 1, 1);
  ctx.fillStyle = "#ffffff";
  if (s.tint) ctx.fillStyle = s.tint;
  ctx.fillRect(0, 0, 1, 1);
  // One pixel was read, so its four channels are there: red, green, blue, alpha.
  const rgba = ctx.getImageData(0, 0, 1, 1).data;
  const frost = s.frost ?? (clear ? 0.5 : 3.2) + (clear ? 2 : 7) * depth;
  const veil = s.density ?? (clear ? 0.075 : 0.23);
  return {
    depth,
    rgba,
    strength: s.presence,
    tint: ((veil * (1 - lens) + Math.min(veil, 0.075) * lens) * rgba[3]!) / 255,
    bezel: (6 + 13 * depth) * (1 + 0.35 * lens),
    scatter: frost * (1 - lens) + (0.5 + 2 * depth) * lens,
  };
}

export type Finish = ReturnType<typeof material>;

/*! MIT · Copyright (c) 2026 Kelvin Zhang · glisse 91ea5e9, internal/refraction.ts */
// Caveat: broaden the measured rim for a sub-resolution coverage sample.
function rim(nx: number, ny: number, distance: number) {
  const light = -(nx + ny) * Math.SQRT1_2;
  const glint = Math.max(light, 0) ** 3;
  const reflected = Math.max(-light, 0) ** 3;
  const peak = Math.exp(-(((distance - 0.65) / 0.95) ** 2));
  return peak * (0.55 + 0.3 * glint + 0.15 * reflected);
}

// Caveat: the line is a gaussian half a pixel inside the rim, a pixel wide.
// It is drawn for a light ground only: on a dark one the rim light is the edge.
function contour(distance: number) {
  return Math.exp(-(((distance - 0.6) / 0.9) ** 2));
}

export function paint(
  pixels: Uint8ClampedArray,
  i: number,
  m: Finish,
  ground: Ground,
  coverage: number,
  d: number,
  nx: number,
  ny: number,
  cell: number,
  light = false,
) {
  if (!coverage) {
    // Caveat: a gaussian contact shadow in CSS pixels, biased a fifth of a
    // sigma below the rim. Clamping the falloff at zero would plateau into
    // a detached band under the silhouette once the map is upscaled.
    const sigma = (2.2 + 2.8 * m.depth) / cell;
    const falloff = (d - ny * sigma * 0.22) / sigma;
    pixels[i + 3] = 255 * m.strength * (0.16 + 0.12 * m.depth) * Math.exp((-falloff * falloff) / 2);
    return;
  }
  if (ground !== "glass") {
    const border = ground === "solid" && d >= -2;
    const value = border ? 14 : ground === "solid" ? 255 : 236;
    pixels[i] = pixels[i + 1] = pixels[i + 2] = value;
    pixels[i + 3] = 255 * coverage;
    return;
  }
  const spec = d > -4 ? rim(nx, ny, -d) : 0;
  const shine = m.strength * spec;
  // The lower right of the rim is in the glass's own shade: on a light ground
  // that shade is what says where the glass ends.
  const shade =
    light && d > -4
      ? m.strength * contour(-d) * (0.1 + 0.16 * Math.max(0, (nx + ny) * Math.SQRT1_2))
      : 0;
  const base = m.tint * (1 - shine);
  const alpha = shine + base + shade * (1 - shine);
  const dark = shade * (1 - shine);
  // The three colours of a finish's four channels.
  for (let c = 0; c < 3; c++) {
    pixels[i + c] = (m.rgba[c]! * base + 255 * shine + 18 * dark) / (alpha || 1);
  }
  pixels[i + 3] = 255 * coverage * Math.min(1, alpha);
}
