import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ELEMENT_PALETTE } from "../draw-chrome/colors.ts";
import { contrast, over, parseColor, readableOn, type Rgba } from "./contrast.ts";

/**
 * Whether what is written on the board's chrome can be read: every pair of tokens that is
 * a text and what it stands on reaches 4.5 to 1, in both themes (WCAG 2.2, 1.4.3).
 * Caveat: this reads the stylesheet and not a page. What a component makes of the tokens
 * is `e2e/contrast.spec.ts`'s, on the surfaces it opens and no others.
 */
const css = readFileSync(new URL("./board.css", import.meta.url), "utf8");

function tokensOf(selectors: string): (name: string) => Rgba {
  const start = css.indexOf(`${selectors} {`);
  const block = css.slice(start, css.indexOf("\n}", start));
  const read = (name: string): Rgba => {
    const said = new RegExp(`^\\s*--${name}:\\s*([^;]+);`, "m").exec(block)?.[1];
    if (said === undefined) throw new Error(`no --${name} in ${selectors}`);
    const own = /^var\(--hydrawn-[a-z-]+, (.+)\)$/.exec(said)?.[1] ?? said;
    const named = /^var\(--([a-z-]+)\)$/.exec(own)?.[1];
    return named ? read(named) : parseColor(own);
  };
  return read;
}

const THEMES = {
  light: tokensOf(":root,\n.hydrawn-board"),
  dark: tokensOf(":root.dark,\n.hydrawn-board.dark"),
} as const;

const WHITE = parseColor("#ffffff");

describe.each(Object.entries(THEMES))("in the %s theme", (_, token) => {
  const surface = token("surface");
  const on = (name: string): Rgba => over(token(name), surface);

  it("white is read on a filled button", () => {
    expect(contrast(WHITE, token("fill"))).toBeGreaterThanOrEqual(4.5);
  });

  it("the choice in force is read on its own tint, and on the panel", () => {
    expect(contrast(token("accent-text"), on("accent-subtle"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token("accent-text"), surface)).toBeGreaterThanOrEqual(4.5);
  });

  it("the small grey words are read on every ground they stand on", () => {
    for (const ground of ["surface", "bg", "bg-hover", "canvas"]) {
      expect(contrast(token("muted"), on(ground)), ground).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("the ring of the focus is seen on every ground, and is not the colour of a choice", () => {
    for (const ground of ["surface", "bg", "canvas", "accent-subtle"]) {
      expect(contrast(token("focus"), on(ground)), ground).toBeGreaterThanOrEqual(3);
    }
    expect(token("focus")).not.toEqual(token("accent"));
  });

  it("what went wrong, what is live and what is on its way are read", () => {
    for (const name of ["danger", "good", "warn"]) {
      expect(contrast(token(name), surface), name).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(WHITE, token("danger-fill"))).toBeGreaterThanOrEqual(4.5);
  });
});

/**
 * Each component's own rules, by the same two promises: one ring, and no accent too light to
 * be read as a word or to carry white. Caveat: a rule at a time, by its text — a colour that
 * is inherited, or put together from two rules, is not seen here.
 */
describe("every component's own styles", () => {
  const source = new URL("../../", import.meta.url);
  const rules = readdirSync(source, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.(svelte|css)$/.test(file))
    .flatMap((file) => {
      const text = readFileSync(new URL(file, source), "utf8");
      const style = file.endsWith(".css")
        ? text
        : (/<style[^>]*>([\s\S]*)<\/style>/.exec(text)?.[1] ?? "");
      const bare = style.replace(/\/\*[\s\S]*?\*\//g, "");
      return [...bare.matchAll(/([^{};]+)\{([^{}]*)\}/g)].map(([, on, body]) => ({
        at: `${file} › ${on!.trim().replace(/\s+/g, " ")}`,
        body: body!,
      }));
    });
  const which = (bad: RegExp, only = /(?:)/): string[] =>
    rules.filter(({ at, body }) => only.test(at) && bad.test(body)).map(({ at }) => at);

  it("reads them", () => {
    expect(rules.length).toBeGreaterThan(500);
  });

  it("the ring of the focus is never the accent of a choice", () => {
    expect(which(/outline(-color)?:[^;]*var\(--accent/, /:focus/)).toEqual([]);
  });

  it("a word is never in the accent that is too light to read", () => {
    expect(which(/(^|[\s;])color:\s*var\(--accent[,)]/)).toEqual([]);
  });

  it("white is never on that accent", () => {
    const white = /(^|[\s;])color:\s*(#fff(fff)?|white)\b/;
    const accent = /background(-color)?:\s*var\(--accent[,)]/;
    const both = rules.filter(({ body }) => white.test(body) && accent.test(body));
    expect(both.map(({ at }) => at)).toEqual([]);
  });
});

describe("contrast", () => {
  it("is what the standard says it is", () => {
    expect(contrast(parseColor("#000000"), WHITE)).toBeCloseTo(21, 5);
    expect(contrast(WHITE, WHITE)).toBe(1);
    expect(contrast(parseColor("#777777"), WHITE)).toBeCloseTo(4.48, 2);
  });

  it("finds the ink that is read on any swatch of the palette", () => {
    for (const color of ELEMENT_PALETTE.flatMap(([, entry]) => entry)) {
      if (color === "transparent") continue;
      const ink = parseColor(readableOn(color));
      expect(contrast(ink, parseColor(color)), color).toBeGreaterThanOrEqual(4.5);
    }
    expect(readableOn("transparent")).toBe("#000000");
  });
});
