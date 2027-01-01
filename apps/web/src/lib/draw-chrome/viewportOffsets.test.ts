import { describe, expect, it } from "vitest";
import {
  coveredBy,
  measureViewportOffsets,
  sheetDock,
  viewportOffsets,
} from "./viewportOffsets.ts";

// A 1000×600 canvas placed 50px down the page, under a header.
const canvas = { top: 50, right: 1000, bottom: 650, left: 0, width: 1000, height: 600 };

function box(left: number, top: number, width: number, height: number) {
  return { top, right: left + width, bottom: top + height, left, width };
}

describe("viewportOffsets", () => {
  it("is nothing without any surface over the canvas", () => {
    expect(viewportOffsets(canvas, [])).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
  });

  it("takes a top surface's bottom edge, measured from the canvas's own top", () => {
    const toolbar = { dock: "top", rect: box(300, 62, 400, 48) };
    expect(viewportOffsets(canvas, [toolbar]).top).toBe(62 + 48 - 50);
  });

  it("takes a bottom surface's height up from the canvas's bottom", () => {
    const bar = { dock: "bottom", rect: box(0, 600, 1000, 50) };
    expect(viewportOffsets(canvas, [bar]).bottom).toBe(50);
  });

  it("puts a side surface on whichever side its centre is nearer", () => {
    const leftPanel = { dock: "side", rect: box(12, 120, 220, 300) };
    const rightPanel = { dock: "side", rect: box(760, 120, 228, 300) };
    expect(viewportOffsets(canvas, [leftPanel, rightPanel])).toEqual({
      top: 0,
      right: 1000 - 760,
      bottom: 0,
      left: 12 + 220,
    });
  });

  it("keeps the furthest reach per side and ignores surfaces that do not opt in", () => {
    const surfaces = [
      { dock: "top", rect: box(0, 50, 100, 20) },
      { dock: "top", rect: box(400, 50, 100, 70) },
      { dock: undefined, rect: box(0, 50, 1000, 600) },
    ];
    expect(viewportOffsets(canvas, surfaces)).toEqual({ top: 70, right: 0, bottom: 0, left: 0 });
  });

  it("never goes negative for a surface that is not laid out", () => {
    const hidden = { dock: "side", rect: box(0, 0, 0, 0) };
    expect(viewportOffsets(canvas, [hidden])).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
  });
});

describe("measureViewportOffsets", () => {
  it("reads every `[data-viewport-ui]` surface under the root", () => {
    const node = (dock: string, rect: ReturnType<typeof box>) => ({
      dataset: { viewportUi: dock },
      getBoundingClientRect: () => rect,
    });
    const root = {
      querySelectorAll: (selector: string) => {
        expect(selector).toBe("[data-viewport-ui]");
        return [
          node("top", box(300, 62, 400, 48)),
          node("side", box(12, 120, 220, 300)),
          node("corner", box(12, 600, 280, 40)),
        ];
      },
    } as unknown as ParentNode;
    const host = { getBoundingClientRect: () => canvas } as unknown as Element;
    const oracles = { top: 60, right: 0, bottom: 0, left: 232 };
    expect(measureViewportOffsets(root, host)).toEqual(oracles);
    // The bar in a corner, for who asks: what stands over it is all in sight.
    expect(measureViewportOffsets(root, host, true)).toEqual({ ...oracles, bottom: 50 });
  });
});

describe("coveredBy", () => {
  it("is where one box lies over another, in the lower one's own pixels", () => {
    const at = (rect: ReturnType<typeof box>) =>
      ({ getBoundingClientRect: () => rect }) as unknown as Element;
    expect(coveredBy(at(box(10, 400, 380, 200)), at(canvas))).toEqual({
      left: 10,
      top: 350,
      right: 390,
      bottom: 550,
    });
  });
});

describe("sheetDock", () => {
  it("leaves the room over the sheet on a phone held upright", () => {
    expect(sheetDock(390, 844)).toBe("bottom");
  });

  it("leaves the room beside it on a phone on its side", () => {
    expect(sheetDock(844, 390)).toBe("side");
    const phone = { top: 0, right: 844, bottom: 390, left: 0, width: 844, height: 390 };
    const sheet = { dock: sheetDock(844, 390), rect: box(262, 62, 320, 213) };
    expect(viewportOffsets(phone, [sheet])).toEqual({ top: 0, right: 582, bottom: 0, left: 0 });
  });
});
