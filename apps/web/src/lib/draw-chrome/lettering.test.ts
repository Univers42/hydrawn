import { describe, expect, it } from "vitest";
import {
  SPACING_RANGE,
  WEIGHT_RANGE,
  WIDTH_RANGE,
  hundredths,
  readAngle,
  shareSays,
  steppedAngle,
  weightSays,
} from "./lettering.ts";
import { readWithin } from "./numberField.ts";
import { DRAW_WORDS_EN, DRAW_WORDS_FR } from "./drawWords.ts";
import { FONT_WORDS_EN, FONT_WORDS_FR } from "./fontWords.ts";
import { drawElementSchema } from "@drawnosaurus/contract";

describe("what a value is called", () => {
  it("names the four weights that have a name, and numbers the rest", () => {
    expect([300, 400, 600, 700, 900].map((weight) => weightSays(weight, FONT_WORDS_EN))).toEqual([
      "Light",
      "Normal",
      "600",
      "Bold",
      "Extra bold",
    ]);
    expect(weightSays(700, FONT_WORDS_FR)).toBe("Gras");
    expect(weightSays(null, FONT_WORDS_EN)).toBe("mixed");
  });

  it("says a share in hundredths, as each language writes them", () => {
    expect(hundredths(0.07)).toBe(7);
    expect(hundredths(0.045)).toBe(4.5);
    expect(shareSays(0.9, FONT_WORDS_EN)).toBe("90%");
    expect(shareSays(0.045, FONT_WORDS_FR)).toBe("4,5 %");
    expect(DRAW_WORDS_EN.angle.degrees(12.5)).toBe("12.5°");
    expect(DRAW_WORDS_FR.angle.degrees(12.5)).toBe("12,5°");
  });
});

describe("what is typed", () => {
  it("is held to what the board stores", () => {
    expect(readWithin("7.5", SPACING_RANGE)).toBe(7.5);
    expect(readWithin("400", SPACING_RANGE)).toBe(100);
    expect(readWithin("10", WIDTH_RANGE)).toBe(40);
    expect(readWithin("", WIDTH_RANGE)).toBeNull();
    expect(readAngle("-12.5")).toBe(-12.5);
    expect(readAngle("  ")).toBeNull();
  });

  // The ends of the fields are the contract's: a field that went further would be typed
  // into and answered with another number.
  it("goes exactly as far as the contract", () => {
    const text = (fields: object) =>
      drawElementSchema.partial().safeParse({ type: "text", ...fields }).success;
    for (const [key, range, by] of [
      ["fontWeight", WEIGHT_RANGE, 1],
      ["letterSpacing", SPACING_RANGE, 100],
      ["squeeze", WIDTH_RANGE, 100],
    ] as const) {
      expect(text({ [key]: range.min / by }), `${key} from`).toBe(true);
      expect(text({ [key]: range.max / by }), `${key} to`).toBe(true);
      expect(text({ [key]: (range.min - range.step) / by }), `${key} under`).toBe(false);
      expect(text({ [key]: (range.max + range.step) / by }), `${key} over`).toBe(false);
    }
  });
});

describe("the angle with Shift held", () => {
  it("lands on the next fifteen either way", () => {
    expect(steppedAngle(0, true)).toBe(15);
    expect(steppedAngle(12, true)).toBe(15);
    expect(steppedAngle(12, false)).toBe(0);
    expect(Object.is(steppedAngle(12, false), -0)).toBe(false);
    expect(steppedAngle(15, false)).toBe(0);
    expect(steppedAngle(-12, false)).toBe(-15);
  });
});
