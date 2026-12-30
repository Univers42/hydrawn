import { describe, expect, it } from "vitest";
import { ELEMENT_PALETTE } from "./colors.ts";
import { COLOR_WORDS_EN, COLOR_WORDS_FR, colorSaid } from "./colorWords.ts";
import {
  CANVAS_BACKGROUNDS,
  STICKY_NOTE_BACKGROUND_PICKS,
  getFillSwatches,
  getStrokeSwatches,
} from "./inspector.ts";

describe("what a colour is called aloud", () => {
  it("is its name and its shade, in both languages", () => {
    expect(colorSaid("#e03131", COLOR_WORDS_EN)).toBe("Red, shade 5");
    expect(colorSaid("#e03131", COLOR_WORDS_FR)).toBe("Rouge, nuance 5");
    expect(colorSaid("#1e1e1e", COLOR_WORDS_FR)).toBe("Noir");
    expect(colorSaid("#1e1e1e00", COLOR_WORDS_EN)).toBe("Transparent");
  });

  it("is what is written, for a colour nobody named", () => {
    expect(colorSaid("#123456", COLOR_WORDS_EN)).toBe("#123456");
  });

  it.each([COLOR_WORDS_EN, COLOR_WORDS_FR])("names every swatch the chrome offers", (words) => {
    const palette = ELEMENT_PALETTE.flatMap(([, entry]) => entry);
    const rows = [
      palette,
      CANVAS_BACKGROUNDS,
      STICKY_NOTE_BACKGROUND_PICKS,
      ...(["light", "dark"] as const).flatMap((mode) => [
        getStrokeSwatches(mode),
        getFillSwatches(mode),
      ]),
    ];
    for (const row of rows) {
      const said = row.map((color) => colorSaid(color, words));
      expect(said.filter((name) => name.startsWith("#"))).toEqual([]);
      expect(new Set(said).size).toBe(row.length);
    }
  });
});
