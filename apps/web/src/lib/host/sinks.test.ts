import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { engineSrc, label, sourcesIn, webSrc } from "../../../test/sources.ts";

/**
 * No HTML sinks, in the front or the engine's host.
 *
 * osionos frames this app and hands it a token for the bridge (`host/token.ts`). Markup
 * someone drew or pasted that reaches one of these sinks runs as this origin, with that
 * token in reach. There are none today; this keeps the count at zero, so adding one is a
 * decision made in review, here, rather than a line nobody noticed.
 *
 * `srcdoc` is the one HTML-carrying attribute in use: an embed document the engine builds,
 * framed with a sandbox that never grants `allow-same-origin` to it (`embed.ts`,
 * `sandboxFor`), so it runs at an opaque origin, not this one. It may appear only there —
 * and, since 2026-12-30, in the frame an SVG's shapes are read in (`svgShapes.ts`), which is
 * the other way round: it is of this origin, or nothing of it could be read from here, and
 * **runs no script at all**. What makes that safe is held below and, in a browser, by
 * `e2e/svgPicture.spec.ts` › "reading an SVG runs nothing in it and loads nothing for it".
 */
const SINKS =
  /\{@html\b|\.innerHTML\b|\.outerHTML\b|insertAdjacentHTML|document\.write|\beval\(|new Function\(/;
const SVG_READER = "src/lib/draw-chrome/svgShapes.ts";
const SRCDOC_ALLOWED = [
  "src/lib/draw-chrome/embed.ts",
  "src/lib/draw-chrome/DrawSurface.svelte",
  SVG_READER,
];

const SOURCES = [...sourcesIn(webSrc("")), ...sourcesIn(engineSrc("src/"))];

describe("HTML sinks", () => {
  it("scans the whole front and the engine host", () => {
    expect(SOURCES.length).toBeGreaterThan(100);
    expect(SOURCES.some((path) => label(path).endsWith("routes/boards/[slug]/+page.svelte"))).toBe(
      true,
    );
    expect(SOURCES.some((path) => label(path).endsWith("engine/src/vectorize.ts"))).toBe(true);
  });

  it("has none", () => {
    for (const path of SOURCES) {
      expect(readFileSync(path, "utf8"), label(path)).not.toMatch(SINKS);
    }
  });

  it("uses srcdoc only for the sandboxed embed frame and the one an SVG is read in", () => {
    for (const path of SOURCES) {
      // What a test says of one is no use of one.
      if (path.pathname.endsWith(".test.ts")) continue;
      if (!/\bsrcdoc\b/.test(readFileSync(path, "utf8"))) continue;
      expect(
        SRCDOC_ALLOWED.some((allowed) => label(path).endsWith(allowed)),
        label(path),
      ).toBe(true);
    }
  });

  it("reads an SVG in a frame that runs nothing, loads nothing, and is written by nobody else", () => {
    const source = readFileSync(webSrc(SVG_READER.replace(/^src\//, "")), "utf8");
    // Of this origin, so never with scripts: the two together are no sandbox.
    expect(source.match(/"sandbox", "[^"]*"/g)).toEqual(['"sandbox", "allow-same-origin"']);
    expect(source).toContain("default-src 'none'");
    // The page itself is ours to the letter: the document read is parsed apart and put in
    // as nodes, never as markup.
    const page = source.match(/\.srcdoc = `([^`]*)`/g) ?? [];
    expect(page).toHaveLength(1);
    expect(page[0]!.match(/\$\{[^}]*\}/g)).toEqual(["${POLICY}"]);
  });
});
