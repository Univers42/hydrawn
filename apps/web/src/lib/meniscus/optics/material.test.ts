import { describe, expect, it } from "vitest";
import type { Surface } from "../core/types.ts";
import { FakeElement, FakePen } from "../testing/fakeDom.ts";
import { material, paint, type Finish } from "./material.ts";

/**
 * This copy's own: a glass can say how densely it is tinted and how far it scatters what
 * is under it, and on a light ground its rim is drawn with a fine dark line as well as the
 * light. The contact shadow is `shadow.test.ts`'s.
 */

const pen = () => new FakePen(new FakeElement("canvas")) as unknown as CanvasRenderingContext2D;

/** A bar: 48px on its shorter side, which is what its depth is read from. */
const surface = (more: Partial<Surface> = {}): Surface => ({
  id: "bar",
  x: 0,
  y: 0,
  width: 400,
  height: 48,
  radius: 24,
  curve: 0,
  presence: 1,
  ...more,
});
const depth = (48 - 32) / 168;

describe("how much of its tint a glass is veiled with, and how far it scatters", () => {
  it("is the variant's and the size's when the glass says nothing", () => {
    const regular = material(surface(), pen());
    expect(regular.tint).toBeCloseTo(0.23, 12);
    expect(regular.scatter).toBeCloseTo(3.2 + 7 * depth, 12);
    const clear = material(surface({ variant: "clear" }), pen());
    expect(clear.tint).toBeCloseTo(0.075, 12);
    expect(clear.scatter).toBeCloseTo(0.5 + 2 * depth, 12);
  });

  it("is what the glass says, whatever its variant", () => {
    for (const variant of ["regular", "clear"] as const) {
      const said = material(surface({ variant, density: 0.5, frost: 9 }), pen());
      expect(said.tint, variant).toBeCloseTo(0.5, 12);
      expect(said.scatter, variant).toBe(9);
    }
  });

  it("is none at all for a glass that says zero", () => {
    const bare = material(surface({ density: 0, frost: 0 }), pen());
    expect(bare.tint).toBe(0);
    expect(bare.scatter).toBe(0);
  });

  it("is thinned by the tint's own transparency", () => {
    const half = material(surface({ tint: "#f6f8f780", density: 0.5 }), pen());
    expect([...half.rgba]).toEqual([0xf6, 0xf8, 0xf7, 0x80]);
    expect(half.tint).toBeCloseTo((0.5 * 0x80) / 255, 12);
  });

  it("thins to a clear glass's veil under a lens, and is never thickened by one", () => {
    const dense = material(surface({ density: 0.5, frost: 9, lens: 1 }), pen());
    expect(dense.tint).toBeCloseTo(0.075, 12);
    expect(dense.scatter).toBeCloseTo(0.5 + 2 * depth, 12);
    const thin = material(surface({ density: 0.02, lens: 1 }), pen());
    expect(thin.tint).toBeCloseTo(0.02, 12);
  });
});

const finish: Finish = {
  depth: 0.5,
  rgba: new Uint8ClampedArray([255, 255, 255, 255]),
  strength: 1,
  tint: 0.2,
  bezel: 12,
  scatter: 4,
};

/** One covered pixel of a white glass, `inside` pixels in from the lower right of its rim. */
function rim(inside: number, light?: boolean) {
  const pixels = new Uint8ClampedArray(4);
  const at = [pixels, 0, finish, "glass", 1, -inside, Math.SQRT1_2, Math.SQRT1_2, 1] as const;
  if (light === undefined) paint(...at);
  else paint(...at, light);
  const [red = 0, green = 0, blue = 0, alpha = 0] = pixels;
  return { red, green, blue, alpha };
}

describe("the edge of a glass", () => {
  it("is light alone on a dark ground, and when the ground is not said", () => {
    const dark = rim(0.6, false);
    expect(dark).toMatchObject({ red: 255, green: 255, blue: 255 });
    expect(rim(0.6)).toEqual(dark);
  });

  it("carries a dark line as well on a light ground", () => {
    const dark = rim(0.6, false);
    const light = rim(0.6, true);
    expect(light.red).toBeLessThan(245);
    expect(light).toMatchObject({ green: light.red, blue: light.red });
    expect(light.alpha).toBeGreaterThan(dark.alpha + 10);
  });

  it("is a fine line: three pixels in, a light ground paints what a dark one does", () => {
    expect(rim(3, true)).toEqual(rim(3, false));
  });
});
