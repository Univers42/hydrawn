import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rect, resolve, type Box } from "../core/shapes.ts";
import type { Frame, Surface } from "../core/types.ts";
import { FakeElement, FakePen, installDom } from "../testing/fakeDom.ts";
import { raster } from "./raster.ts";

/**
 * This copy's own: two grids. What is painted once (the mask, the overlay) is sampled as
 * finely as the screen shows it, up to twice a CSS pixel; the bend map, which the
 * compositor takes in again on every frame the backdrop changes, has a small grid of its
 * own and is carried past the rim so that stretching it over the field never fades it there.
 */

/** The samples each grid may spend, as `raster.ts` has them. */
const FINE = 140000;
const COARSE = 12000;

beforeEach(() => {
  installDom();
});
afterEach(() => vi.unstubAllGlobals());

const pen = () => new FakePen(new FakeElement("canvas")) as unknown as CanvasRenderingContext2D;

/** A box with one glass in it, 22px in from every side as a field's extent is. */
function scene(width: number, height: number, more: Partial<Frame> = {}) {
  const box: Box = { x: 0, y: 0, width, height };
  const inner = { x: 22, y: 22, width: width - 44, height: height - 44 };
  const surface: Surface = { id: "bar", presence: 1, ...resolve(inner, rect(8)) };
  const frame: Frame = {
    time: 0,
    moving: false,
    spacing: 12,
    ground: "glass",
    surfaces: [surface],
    ...more,
  };
  return { box, frame };
}

/** A bar and the reach of its shadow: 250 by 90 CSS pixels. */
const BAR = [250, 90] as const;

function drawn(size: readonly [number, number], ratio: number | undefined, more?: Partial<Frame>) {
  vi.stubGlobal("devicePixelRatio", ratio);
  const { box, frame } = scene(...size, more);
  const { mask, overlay, map } = raster(frame, box, true, pen());
  if (!map) throw new Error("a live pass on glass has a bend map");
  return { box, mask, overlay, map };
}

const size = (image: { width: number; height: number }) => [image.width, image.height];

describe("the grid the mask and the overlay are painted on", () => {
  it.each<[string, number | undefined, number[]]>([
    ["one sample a pixel on a screen of one", 1, [250, 90]],
    ["two a pixel on a screen of two", 2, [500, 180]],
    ["two a pixel, and no more, on a screen of three", 3, [500, 180]],
    ["one a pixel where the page is zoomed out under one", 0.5, [250, 90]],
    ["one a pixel where no ratio is known", undefined, [250, 90]],
  ])("is %s", (_what, ratio, expected) => {
    const { mask, overlay } = drawn(BAR, ratio);
    expect(size(overlay)).toEqual(expected);
    expect(size(mask)).toEqual(expected);
  });

  it("is coarser than the screen for a surface too large for its budget", () => {
    const { overlay } = drawn([2000, 1200], 2);
    expect(overlay.width).toBeLessThan(2000);
    expect((overlay.width - 1) * (overlay.height - 1)).toBeLessThanOrEqual(FINE);
    // The budget is what was spent: the grid is not a small one for no reason.
    expect(overlay.width * overlay.height).toBeGreaterThan(FINE * 0.95);
  });
});

describe("the grid the bend map is on", () => {
  it("is far smaller than the overlay's for a bar on a screen of two", () => {
    const { overlay, map } = drawn(BAR, 2);
    expect(size(overlay)).toEqual([500, 180]);
    expect(size(map)).toEqual([183, 66]);
    expect(map.width * map.height * 4).toBeLessThan(overlay.width * overlay.height);
  });

  // `Math.ceil` rounds each side up, so a map is within a row and a column of the budget,
  // not under it to the sample: the bar's 183 by 66 is 78 samples over 12000.
  it.each<[number, number]>([
    [60, 60],
    [250, 90],
    [444, 92],
    [1000, 600],
    [2400, 1400],
  ])(
    "is within a row and a column of its budget, and never finer than a pixel, on %i by %i",
    (width, height) => {
      for (const ratio of [1, 2, 3]) {
        const { map } = drawn([width, height], ratio);
        expect((map.width - 1) * (map.height - 1), `at ${ratio}`).toBeLessThanOrEqual(COARSE);
        expect(map.width, `at ${ratio}`).toBeLessThanOrEqual(width);
        expect(map.height, `at ${ratio}`).toBeLessThanOrEqual(height);
      }
    },
  );

  it("is one sample a pixel for a button, whatever the screen's ratio", () => {
    for (const ratio of [1, 2, 3]) {
      expect(size(drawn([60, 60], ratio).map), `at ${ratio}`).toEqual([60, 60]);
    }
  });
});

describe("the bend at the rim", () => {
  /**
   * One row of the map through the straight part of the bar's left edge, which is at
   * x = 22: each cell's pull to the right (red), and how far outside the glass its centre is.
   */
  function leftEdge() {
    const { box, map } = drawn(BAR, 2);
    const cell = box.width / map.width;
    const row = Math.floor(map.height / 2);
    const cells = [];
    for (let x = 0; (x + 0.5) * cell < box.width / 2; x++) {
      const at = (row * map.width + x) * 4;
      const [red = 0, green = 0, blue = 0, alpha = 0] = map.data.subarray(at, at + 4);
      cells.push({ outside: 22 - (x + 0.5) * cell, red, green, blue, alpha });
    }
    return { cell, cells };
  }

  it("is at full strength one cell outside it, not grey", () => {
    const { cell, cells } = leftEdge();
    const beside = cells.filter(({ outside }) => outside > 0 && outside <= cell);
    expect(beside).toHaveLength(1);
    // Grey is 128, which moves nothing. The rim of a bar pulls some 47 levels inwards.
    expect(beside[0]?.red).toBeGreaterThan(128 + 40);
    expect(beside[0]?.green).toBe(128);
    expect(beside[0]?.red).toBe(Math.max(...cells.map(({ red }) => red)));
  });

  it("weakens inwards from there, and is grey again past a cell and a half outside", () => {
    const { cell, cells } = leftEdge();
    const far = cells.filter(({ outside }) => outside >= 1.5 * cell);
    expect(far.length).toBeGreaterThan(0);
    for (const each of far) {
      expect(each).toMatchObject({ red: 128, green: 128, blue: 128, alpha: 255 });
    }
    const within = cells.filter(({ outside }) => outside < 0).map(({ red }) => red);
    expect(within.length).toBeGreaterThan(3);
    expect(within).toEqual([...within].sort((a, b) => b - a));
    expect(within.at(-1)).toBe(128);
  });
});

describe("a field that is not bent", () => {
  it("has no map: a backend that does not bend, or a ground that is not glass", () => {
    const { box, frame } = scene(...BAR);
    expect(raster(frame, box, true, pen()).map).toBeDefined();
    expect(raster(frame, box, false, pen()).map).toBeUndefined();
    for (const ground of ["frost", "solid"] as const) {
      expect(raster({ ...frame, ground }, box, true, pen()).map, ground).toBeUndefined();
    }
  });
});

describe("the tone a frame lies on", () => {
  /** How many pixels of `a` are darker than `b`'s, and how many lighter, by their red. */
  function against(a: ImageData, b: ImageData) {
    let darker = 0;
    let lighter = 0;
    for (let i = 0; i < a.data.length; i += 4) {
      const one = a.data[i] ?? 0;
      const other = b.data[i] ?? 0;
      if (one < other) darker += 1;
      if (one > other) lighter += 1;
    }
    return { darker, lighter };
  }

  it("draws the rim darker on a light ground, and nowhere lighter", () => {
    const dark = drawn(BAR, 1, { tone: "dark" }).overlay;
    const light = drawn(BAR, 1, { tone: "light" }).overlay;
    const { darker, lighter } = against(light, dark);
    expect(darker).toBeGreaterThan(100);
    expect(lighter).toBe(0);
  });

  it("is dark when it is not said", () => {
    const dark = drawn(BAR, 1, { tone: "dark" }).overlay;
    const unsaid = drawn(BAR, 1).overlay;
    expect(unsaid.data.every((value, i) => value === dark.data[i])).toBe(true);
  });
});
