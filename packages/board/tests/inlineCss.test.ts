import { describe, expect, it } from "vitest";
import { CSS_PLACEHOLDER, inlineCss, inlineCssInChunks } from "../src/inlineCss.ts";

describe("inlineCss", () => {
  it("puts the stylesheet where the placeholder string was, as a string literal", () => {
    const code = `const a=${JSON.stringify(CSS_PLACEHOLDER)};export{a as boardCss};`;
    const css = `.x{content:"a\\"b"}\n.y{}`;
    const out = inlineCss(code, css);
    expect(out).not.toContain(CSS_PLACEHOLDER);
    // Evaluated back, the literal is the stylesheet byte for byte.
    const literal = out.slice("const a=".length, out.indexOf(";export"));
    expect(JSON.parse(literal)).toBe(css);
  });

  it("fails the build when the placeholder is missing, rather than shipping no CSS", () => {
    expect(() => inlineCss("export const boardCss = '';", ".x{}")).toThrow(/placeholder/);
  });

  it("fails the build when the placeholder appears twice", () => {
    const literal = JSON.stringify(CSS_PLACEHOLDER);
    expect(() => inlineCss(`${literal};${literal}`, ".x{}")).toThrow(/placeholder/);
  });
});

/**
 * Where the placeholder ends up is the bundler's choice, not ours. `boardCss` is exported by
 * the entry, but the constant behind it is a module of its own, and as soon as the app has
 * a lazily loaded part that shares code with the entry, the bundler moves the shared
 * modules — this one among them — into a chunk the entry imports from. The build then
 * looked for the placeholder in the entry alone, found none, and failed.
 */
describe("inlineCssInChunks", () => {
  const literal = JSON.stringify(CSS_PLACEHOLDER);

  it("finds the placeholder in whichever chunk the bundler put it", () => {
    const chunks = [
      { fileName: "index.js", code: `export{b as boardCss}from"./index-abc.js";` },
      { fileName: "index-abc.js", code: `const b=${literal};export{b};` },
      { fileName: "aiHost-def.js", code: `import"./index-abc.js";` },
    ];
    inlineCssInChunks(chunks, ".x{}");
    expect(chunks[1]!.code).toBe(`const b=${JSON.stringify(".x{}")};export{b};`);
    // And nothing else is touched.
    expect(chunks[0]!.code).toBe(`export{b as boardCss}from"./index-abc.js";`);
    expect(chunks[2]!.code).toBe(`import"./index-abc.js";`);
  });

  it("still finds it in the entry, when that is where it is", () => {
    const chunks = [{ fileName: "index.js", code: `export const boardCss=${literal};` }];
    inlineCssInChunks(chunks, ".y{}");
    expect(chunks[0]!.code).toBe(`export const boardCss=${JSON.stringify(".y{}")};`);
  });

  it("fails the build when no chunk has it, rather than shipping no CSS", () => {
    const chunks = [{ fileName: "index.js", code: "export const boardCss='';" }];
    expect(() => inlineCssInChunks(chunks, ".x{}")).toThrow(/placeholder.*found 0/);
  });

  it("fails the build when it appears twice, in one chunk or across two", () => {
    expect(() =>
      inlineCssInChunks([{ fileName: "a.js", code: `${literal};${literal}` }], ".x{}"),
    ).toThrow(/placeholder.*found 2/);
    expect(() =>
      inlineCssInChunks(
        [
          { fileName: "a.js", code: literal },
          { fileName: "b.js", code: literal },
        ],
        ".x{}",
      ),
    ).toThrow(/placeholder.*found 2/);
  });
});
