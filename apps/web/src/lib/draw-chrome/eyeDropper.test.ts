import { describe, expect, it } from "vitest";
import { EYE_DROP_WORDS_EN, EYE_DROP_WORDS_FR } from "./colors.ts";
import {
  eyeDropKey,
  eyeDropPatch,
  eyeDropTarget,
  swatchPlace,
  type EyeDropKey,
} from "./eyeDropper.ts";

const key = (partial: Partial<EyeDropKey> & Pick<EyeDropKey, "key">): EyeDropKey => ({
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...partial,
});

describe("eyeDropKey", () => {
  it("is Shift+S for the line, I and Shift+G for the fill", () => {
    expect(eyeDropKey(key({ key: "S", shiftKey: true }))).toBe("stroke");
    expect(eyeDropKey(key({ key: "i" }))).toBe("background");
    expect(eyeDropKey(key({ key: "G", shiftKey: true }))).toBe("background");
    // Caps lock: the same keys.
    expect(eyeDropKey(key({ key: "I" }))).toBe("background");
    expect(eyeDropKey(key({ key: "s", shiftKey: true }))).toBe("stroke");
  });

  it("leaves S, G, Shift+I and every chord with Ctrl, Cmd or Alt alone", () => {
    expect(eyeDropKey(key({ key: "s" }))).toBeNull();
    expect(eyeDropKey(key({ key: "g" }))).toBeNull();
    expect(eyeDropKey(key({ key: "I", shiftKey: true }))).toBeNull();
    for (const held of ["ctrlKey", "metaKey", "altKey"] as const) {
      expect(eyeDropKey(key({ key: "i", [held]: true })), held).toBeNull();
      expect(eyeDropKey(key({ key: "G", shiftKey: true, [held]: true })), held).toBeNull();
    }
  });
});

describe("what the colour becomes", () => {
  it("is the one asked for, and with Alt the other", () => {
    expect(eyeDropTarget("stroke", false)).toBe("stroke");
    expect(eyeDropTarget("stroke", true)).toBe("background");
    expect(eyeDropTarget("background", true)).toBe("stroke");
    expect(eyeDropPatch("stroke", "#c2410c")).toEqual({ strokeColor: "#c2410c" });
    expect(eyeDropPatch("background", "#c2410c")).toEqual({ backgroundColor: "#c2410c" });
  });

  it("is said in both languages, and never with one word for the two", () => {
    for (const words of [EYE_DROP_WORDS_EN, EYE_DROP_WORDS_FR]) {
      expect(words.target.stroke).not.toBe(words.target.background);
    }
    // As the rows of the panel are named, and Alt's other one by its name.
    expect(EYE_DROP_WORDS_EN.target).toEqual({ stroke: "Stroke", background: "Background" });
    expect(EYE_DROP_WORDS_EN.hint.mouse.stroke).toContain("Alt: the background");
    expect(EYE_DROP_WORDS_EN.hint.mouse.background).toContain("Alt: the stroke");
    expect(EYE_DROP_WORDS_FR.hint.mouse.stroke).toContain("Alt : le fond");
    expect(EYE_DROP_WORDS_FR.hint.mouse.background).toContain("Alt : le trait");
    expect(EYE_DROP_WORDS_FR.target).toEqual({ stroke: "Trait", background: "Fond" });
  });
});

describe("where the swatch rides", () => {
  const swatch = { width: 90, height: 42 };
  const board = { width: 390, height: 700 };
  const holds = (at: { left: number; top: number }): void => {
    expect(at.left).toBeGreaterThanOrEqual(0);
    expect(at.top).toBeGreaterThanOrEqual(0);
    expect(at.left + swatch.width).toBeLessThanOrEqual(board.width);
    expect(at.top + swatch.height).toBeLessThanOrEqual(board.height);
  };

  it("is beside a mouse, and never under it", () => {
    for (const x of [0, 5, 200, 385, 390]) {
      for (const y of [0, 5, 300, 695, 700]) {
        const place = swatchPlace({ x, y }, false, swatch, board);
        holds(place);
        const under =
          x >= place.left &&
          x <= place.left + swatch.width &&
          y >= place.top &&
          y <= place.top + swatch.height;
        expect(under, `${x}, ${y}`).toBe(false);
      }
    }
  });

  it("is above a finger, and beside it when there is no room above", () => {
    const above = swatchPlace({ x: 200, y: 300 }, true, swatch, board);
    expect(above.top + swatch.height).toBeLessThan(300 - 40);
    expect(above.left + swatch.width / 2).toBe(200);
    for (const x of [0, 200, 390]) {
      for (const y of [0, 20, 60, 300, 700]) holds(swatchPlace({ x, y }, true, swatch, board));
    }
    const high = swatchPlace({ x: 100, y: 20 }, true, swatch, board);
    expect(high.left).toBeGreaterThan(100 + 40);
  });
});
