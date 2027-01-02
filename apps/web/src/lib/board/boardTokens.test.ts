import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * The host theme contract (`docs/reference/theme.md`): every token a host may restyle reads
 * its `--hydrawn-<name>` property first, in the light block and in the dark one, and keeps
 * the app's own value when the host set nothing.
 * Caveat: this reads the stylesheet's text. It holds the declarations, not what a browser
 * computes from them; `packages/board/e2e/mount.spec.ts` holds that.
 */
const css = readFileSync(new URL("./board.css", import.meta.url), "utf8");

const HOSTED = [
  "ink",
  "muted",
  "line",
  "accent",
  "accent-subtle",
  "surface",
  "canvas",
  "fg-strong",
  "bg",
  "bg-hover",
  "danger",
] as const;

/** The declarations of the rule whose selector list is exactly `selectors`. */
function blockOf(selectors: string): string {
  const start = css.indexOf(`${selectors} {`);
  if (start === -1) throw new Error(`no rule for ${selectors}`);
  return css.slice(start, css.indexOf("}", start));
}

const declared = (block: string, name: string): string | undefined =>
  new RegExp(`^\\s*--${name}:\\s*([^;]+);`, "m").exec(block)?.[1];

describe("the board's tokens", () => {
  const light = blockOf(":root,\n.hydrawn-board");
  const dark = blockOf(":root.dark,\n.hydrawn-board.dark");

  it.each(HOSTED)("--%s reads the host's property first, in both themes", (name) => {
    for (const block of [light, dark]) {
      expect(declared(block, name)).toMatch(new RegExp(`^var\\(--hydrawn-${name}, .+\\)$`));
    }
  });

  it("keeps the app's own colours when the host set nothing", () => {
    expect(declared(light, "surface")).toBe("var(--hydrawn-surface, #ffffff)");
    expect(declared(dark, "surface")).toBe("var(--hydrawn-surface, #151917)");
    expect(declared(light, "ink")).toBe("var(--hydrawn-ink, #1e1e1e)");
    expect(declared(dark, "ink")).toBe("var(--hydrawn-ink, #e8eaed)");
  });

  it("takes the host's radius and typeface the same way", () => {
    expect(declared(light, "radius")).toBe("var(--hydrawn-radius, 10px)");
    expect(light).toMatch(/font-family: var\(\s*--hydrawn-font,\s*"Inter",/);
  });

  // The bars are capsules and the sheets have corners of their own, none of them `--radius`:
  // a host that asked for square corners would have had them on a dialog and on nothing else.
  it.each([
    ["r-sm", 8],
    ["r-md", 12],
    ["r-lg", 18],
    ["r-xl", 24],
    ["r-full", 999],
  ] as const)("--%s is rounded no more than the host's radius", (name, ours) => {
    expect(declared(light, name)).toBe(`min(${ours}px, var(--hydrawn-radius, ${ours}px))`);
  });

  it("names no host property the contract does not list", () => {
    const named = [...css.matchAll(/--hydrawn-([a-z-]+)/g)].map((match) => match[1]);
    expect([...new Set(named)].sort()).toEqual([...HOSTED, "font", "radius"].sort());
  });
});
