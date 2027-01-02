import { field } from "../core/field.ts";
import type { Box } from "../core/shapes.ts";
import type { Frame } from "../core/types.ts";
import { bend } from "./live/bezel.ts";
import { clamp, material, paint, type Finish } from "./material.ts";

// Caveat: two grids, each a budget of evaluations that rounding up to whole
// rows and columns can exceed by one of each. What is painted once (the mask,
// the light, the shadow) is sampled as finely as the screen shows it: a bar
// spends that budget on the screen's own pixels, a large surface is sampled
// more coarsely than it is shown, at the cost of a softer edge.
const FINE = 140000;
// Caveat: the bend map is not painted once. The compositor takes it in again
// on every frame the backdrop changes, at a cost that follows its size, so it
// is kept this small and stretched over the field. A bend is smooth across a
// bezel; what a coarse map loses is the last texel at the rim, and the map is
// carried past the rim (`reach`) so that stretching never fades it there.
const COARSE = 12000;

function grid(box: Box, finest: number, budget: number) {
  const scale = Math.min(finest, Math.sqrt(budget / (box.width * box.height)));
  const w = Math.ceil(box.width * scale),
    h = Math.ceil(box.height * scale);
  return { w, h, dx: box.width / w, dy: box.height / h, stride: w + 2 };
}

// Caveat: one cell of halo for centered differences avoids four extra
// distance queries per pixel (liquid-glass-js group-map technique).
// The halo is also why the loops below read `sdf` and `owner` without a
// check: a cell of the grid and its four neighbours are all in the arrays,
// and what owns a cell is one of the frame's surfaces, each of which has a
// finish.
function sample(frame: Frame, box: Box, { w, h, dx, dy, stride }: ReturnType<typeof grid>) {
  const evaluate = field(frame.surfaces, frame.spacing);
  const sample = { nearest: 0, distance: 0 };
  const sdf = new Float32Array(stride * (h + 2));
  const owner = new Uint32Array(sdf.length);
  for (let y = -1; y <= h; y++) {
    for (let x = -1; x <= w; x++) {
      const index = (y + 1) * stride + x + 1;
      sdf[index] = evaluate(box.x + (x + 0.5) * dx, box.y + (y + 0.5) * dy, sample);
      owner[index] = sample.nearest;
    }
  }
  return { w, h, dx, dy, stride, sdf, owner };
}

// How far each point under the glass is moved, as the two channels an SVG
// displacement reads: grey is nowhere, and the rim pulls toward the middle.
function displacement(frame: Frame, box: Box, finishes: Finish[]) {
  const { w, h, dx, dy, stride, sdf, owner } = sample(frame, box, grid(box, 1, COARSE));
  const peak = Math.max(...finishes.map((m) => m.strength));
  const map = new ImageData(w, h);
  new Uint32Array(map.data.buffer).fill(0xff808080);
  const reach = 1.5 * Math.max(dx, dy);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const j = (y + 1) * stride + x + 1,
        i = (y * w + x) * 4;
      const d = sdf[j]!,
        m = finishes[owner[j]!]!;
      if (d >= reach || -d >= m.bezel) continue;
      const gx = (sdf[j + 1]! - sdf[j - 1]!) / dx;
      const gy = (sdf[j + stride]! - sdf[j - stride]!) / dy;
      const length = Math.sqrt(gx * gx + gy * gy) || 1;
      const amount = peak ? m.strength / peak : 1;
      const shift = 127.5 * bend(Math.max(0, -d) / m.bezel) * (m.bezel / 19) * amount;
      map.data[i] = 127.5 - (gx / length) * shift;
      map.data[i + 1] = 127.5 - (gy / length) * shift;
    }
  }
  return map;
}

export function raster(frame: Frame, box: Box, live: boolean, ctx: CanvasRenderingContext2D) {
  const finest = Math.min(2, Math.max(1, globalThis.devicePixelRatio || 1));
  const { w, h, dx, dy, stride, sdf, owner } = sample(frame, box, grid(box, finest, FINE));
  const finishes = frame.surfaces.map((shape) => material(shape, ctx));
  const scatter = Math.max(...finishes.map((m) => m.scatter));
  const mask = new ImageData(w, h),
    overlay = new ImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const j = (y + 1) * stride + x + 1,
        i = (y * w + x) * 4;
      const d = sdf[j]!,
        m = finishes[owner[j]!]!;
      const coverage = clamp(0.5 - d / dx);
      mask.data[i + 3] = 255 * coverage;
      const gx = (sdf[j + 1]! - sdf[j - 1]!) / dx;
      const gy = (sdf[j + stride]! - sdf[j - stride]!) / dy;
      const length = Math.sqrt(gx * gx + gy * gy) || 1;
      paint(
        overlay.data,
        i,
        m,
        frame.ground,
        coverage,
        d,
        gx / length,
        gy / length,
        // The distance is in CSS pixels already, so a shadow is as wide on every screen.
        1,
        frame.tone === "light",
      );
    }
  }
  const map = live && frame.ground === "glass" ? displacement(frame, box, finishes) : undefined;
  return { mask, overlay, map, scatter };
}

// OffscreenCanvas has no synchronous PNG API. Transfer ownership before
// encoding so an old asynchronous blob cannot replace a settled frame.
export function encode(image: ImageData) {
  const { width, height } = image;
  const output = document.createElement("canvas");
  output.width = width;
  output.height = height;
  const receiver = typeof OffscreenCanvas !== "undefined" && output.getContext("bitmaprenderer");
  if (receiver) {
    const offscreen = new OffscreenCanvas(width, height);
    pen(offscreen.getContext("2d")).putImageData(image, 0, 0);
    receiver.transferFromImageBitmap(offscreen.transferToImageBitmap());
  } else {
    pen(output.getContext("2d")).putImageData(image, 0, 0);
  }
  return output.toDataURL();
}

// A canvas that has given no other context gives a 2D one. Where it gives none
// there is nothing to draw an image with, and that is said, not passed over.
function pen<Context>(context: Context | null): Context {
  if (!context) throw new TypeError("meniscus: a canvas gave no 2D context");
  return context;
}
