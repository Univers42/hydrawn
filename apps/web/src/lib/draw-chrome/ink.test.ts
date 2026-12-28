import { describe, expect, it } from "vitest";
import { DARK_THEME, LIGHT_THEME } from "@osionos/draw-engine/types";
import { KEPT_INK_LIMIT, LEGACY_DARK_INKS, withOneInk } from "./ink.ts";
import { DARK_FILL_SWATCHES, DARK_STROKE_SWATCHES } from "./inspector.ts";
import { chromeForMode, DEFAULT_INK } from "./theme.ts";

describe("one ink for both themes", () => {
  it("leaves the light theme as it is, with the light sheet's ink", () => {
    const chrome = withOneInk(chromeForMode("light", null), "light", ["#e7e9ea"]);
    expect(chrome.theme).toEqual(LIGHT_THEME);
    expect(chrome.ink).toBe("#1e1e1e");
  });

  it("asks the engine to filter under the dark theme, and still stores the light sheet's ink", () => {
    const plain = chromeForMode("dark", null);
    expect(plain.ink).toBe(DEFAULT_INK.dark);
    expect(plain.theme.darkInk).toBeUndefined();

    const chrome = withOneInk(plain, "dark");
    expect(chrome.ink).toBe("#1e1e1e");
    expect(chrome.theme).toEqual({ ...DARK_THEME, darkInk: true, darkInkKeep: LEGACY_DARK_INKS });
  });

  it("keeps what the dark theme used to offer, and no transparent", () => {
    expect(LEGACY_DARK_INKS).toContain("#f8f9fa");
    for (const color of [...DARK_STROKE_SWATCHES, ...DARK_FILL_SWATCHES]) {
      if (color === "transparent") continue;
      expect(LEGACY_DARK_INKS).toContain(color);
    }
    expect(LEGACY_DARK_INKS).not.toContain("transparent");
    expect(new Set(LEGACY_DARK_INKS).size).toBe(LEGACY_DARK_INKS.length);
  });

  it("adds the host's kept colours once, up to what the engine reads", () => {
    const chrome = withOneInk(chromeForMode("dark", null), "dark", ["#e7e9ea", "#f8f9fa"]);
    expect(chrome.theme.darkInkKeep).toEqual([...LEGACY_DARK_INKS, "#e7e9ea"]);

    const many = Array.from({ length: 200 }, (_, n) => `#${n.toString(16).padStart(6, "0")}`);
    const capped = withOneInk(chromeForMode("dark", null), "dark", many).theme.darkInkKeep;
    expect(capped).toHaveLength(KEPT_INK_LIMIT);
    expect(capped?.slice(0, LEGACY_DARK_INKS.length)).toEqual(LEGACY_DARK_INKS);
  });

  it("counts a colour once whatever its case, as the engine matches it", () => {
    // `render/ink.rs` compares with `eq_ignore_ascii_case`: "#F8F9FA" is a legacy ink
    // already, and a second spelling of a host colour is the same colour.
    const chrome = withOneInk(chromeForMode("dark", null), "dark", [
      "#F8F9FA",
      "#E7E9EA",
      "#e7e9ea",
    ]);
    expect(chrome.theme.darkInkKeep).toEqual([...LEGACY_DARK_INKS, "#E7E9EA"]);
  });
});
