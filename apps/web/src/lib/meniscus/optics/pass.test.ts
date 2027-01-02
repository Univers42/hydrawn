import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Frame, Surface } from "../core/types.ts";
import { FakeElement, FakeImageData, installDom, real } from "../testing/fakeDom.ts";
import { FieldPass } from "./pass.ts";
import { attach } from "./portal.ts";
import { raster } from "./raster.ts";

/**
 * This copy's own: a pass places its field from the corner of the layer it is in, and fits
 * again when the tone, a density or a frost changes. What a fit paints is `raster.test.ts`'s;
 * here a fit is only counted.
 */
vi.mock("./raster.ts", () => ({
  raster: vi.fn(() => {
    const image = new FakeImageData(1, 1);
    return { mask: image, overlay: image, map: undefined, scatter: 0 };
  }),
  encode: () => "data:,",
}));

beforeEach(() => {
  installDom();
  vi.mocked(raster).mockClear();
});
afterEach(() => vi.unstubAllGlobals());

const surface = (more: Partial<Surface> = {}): Surface => ({
  id: "bar",
  x: 130,
  y: 70,
  width: 44,
  height: 44,
  radius: 22,
  curve: 0,
  presence: 1,
  ...more,
});

const frame = (more: Partial<Frame> = {}): Frame => ({
  time: 0,
  moving: false,
  spacing: 12,
  ground: "glass",
  surfaces: [surface()],
  ...more,
});

/** A mounted pass, and the field it draws into. */
function mounted(root?: FakeElement) {
  const field = attach("bar", root && real(root)) as unknown as FakeElement;
  const pass = new FieldPass();
  pass.mount(real(field));
  return { pass, field };
}

describe("where a pass puts its field", () => {
  // A 44px shape at (130, 70), and the 22px the field reaches past it for its shadow.
  it("is the shape's own place on the viewport when its layer is the page's", () => {
    const { pass, field } = mounted();
    pass.render(frame());
    expect(field.style).toMatchObject({
      left: "108px",
      top: "48px",
      width: "88px",
      height: "88px",
    });
  });

  it("is counted from its layer's corner when the layer is a root's", () => {
    const root = new FakeElement();
    const { pass, field } = mounted(root);
    const layer = root.children[0];
    if (!layer) throw new Error("no layer");
    layer.rect = { x: 100, y: 50, width: 800, height: 600 };
    pass.render(frame());
    expect(field.style).toMatchObject({ left: "8px", top: "-2px", width: "88px", height: "88px" });
  });
});

describe("when a pass fits its field again", () => {
  it("is not for the same frame twice", () => {
    const { pass } = mounted();
    pass.render(frame());
    pass.render(frame({ time: 500 }));
    expect(raster).toHaveBeenCalledTimes(1);
  });

  it.each<[string, Partial<Frame>]>([
    ["the tone it lies on", { tone: "light" }],
    ["a shape's density", { surfaces: [surface({ density: 0.5 })] }],
    ["a shape's frost", { surfaces: [surface({ frost: 9 })] }],
  ])("is for a change of %s alone", (_what, changed) => {
    const { pass } = mounted();
    pass.render(frame());
    pass.render(frame({ time: 500, ...changed }));
    expect(raster).toHaveBeenCalledTimes(2);
  });
});

describe("a pass that is not mounted, or has no canvas to paint on", () => {
  it("says so when it is rendered, where a missing element would only be a crash", () => {
    expect(() => new FieldPass().render(frame())).toThrow(/before it is mounted/);
    expect(() => new FieldPass().dispose()).toThrow(/before it is mounted/);
  });

  it("mounts without a 2D context, and says so at the first fit", () => {
    const field = attach("bar") as unknown as FakeElement;
    vi.stubGlobal("document", {
      createElement: (tag: string) => {
        const element = new FakeElement(tag);
        element.pen = null;
        return element;
      },
    });
    const pass = new FieldPass();
    pass.mount(real(field));
    // With nothing to draw there is no fit, and so nothing to miss.
    expect(() => pass.render(frame({ surfaces: [] }))).not.toThrow();
    expect(() => pass.render(frame())).toThrow(/no 2D context/);
  });
});
