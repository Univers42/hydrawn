import { DARK_FILL_SWATCHES, DARK_STROKE_SWATCHES } from "./inspector.ts";
import { DEFAULT_INK, type DrawChromeTheme, type ThemeMode } from "./theme.ts";

/**
 * One ink for both themes: a colour is stored for a light sheet and the canvas draws it
 * through the dark filter under the dark theme (the engine's `darkInk`, Excalidraw's own
 * model). For a host that shows one board under a light and a dark sheet. Without it a
 * stroke is stored in the ink of the theme it was drawn under, and one drawn on the light
 * sheet is not there on the dark one.
 */

/**
 * The context key of what the canvas draws a stored colour in: `(color) => color`, set by
 * the surface and read by a swatch. Absent, a swatch shows the stored colour.
 */
export const INK_SHOWN = Symbol("ink shown");

/** As many kept colours as the engine reads (`render/ink.rs`, `KEEP_LIMIT`). */
export const KEPT_INK_LIMIT = 64;

/**
 * What the dark theme offered before a board could ask for one ink: its default stroke and
 * its quick picks. A board drawn under the dark theme holds these, chosen for a dark sheet,
 * so they are drawn as stored.
 *
 * Caveat: whole strings only. A dark pick from the full shades grid or the hex field is not
 * here and is filtered, and one of these picked on purpose under the light theme is drawn
 * unfiltered on the dark one.
 */
export const LEGACY_DARK_INKS: readonly string[] = [
  DEFAULT_INK.dark,
  ...DARK_STROKE_SWATCHES,
  ...DARK_FILL_SWATCHES,
].filter((color, at, all) => color !== "transparent" && all.indexOf(color) === at);

/**
 * `chrome` for a board that keeps one ink: the next stroke is the light sheet's, and under
 * the dark theme the engine filters every stored colour but the legacy dark ones and the
 * host's own `kept`.
 */
export function withOneInk(
  chrome: DrawChromeTheme,
  mode: ThemeMode,
  kept: readonly string[] = [],
): DrawChromeTheme {
  if (mode === "light") return { theme: chrome.theme, ink: DEFAULT_INK.light };
  // Once each, whatever the case: the engine matches a kept colour without it
  // (`render/ink.rs`), so a second spelling would only use up one of the places.
  const seen = new Set<string>();
  const keep = [...LEGACY_DARK_INKS, ...kept]
    .filter((color) => {
      const key = color.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, KEPT_INK_LIMIT);
  return {
    theme: { ...chrome.theme, darkInk: true, darkInkKeep: keep },
    ink: DEFAULT_INK.light,
  };
}
