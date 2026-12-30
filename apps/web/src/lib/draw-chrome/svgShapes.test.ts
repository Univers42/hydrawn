import { describe, expect, it } from "vitest";
import { isSvg, lengths, pointsAt, svgText } from "./svgShapes.ts";

/**
 * The parts of reading an SVG that need no browser: what is one, its text, and the two
 * readings of a computed style. The reading itself is the browser's document and is held
 * in `e2e/svgPicture.spec.ts`.
 */

const url = (text: string) =>
  `data:image/svg+xml;base64,${Buffer.from(text, "utf8").toString("base64")}`;

describe("svgText", () => {
  it("is the document as it was written, accents and all", () => {
    expect(svgText(url("<svg>é — ✓</svg>"))).toBe("<svg>é — ✓</svg>");
  });

  it("is nothing for another picture, and for one that is cut short", () => {
    expect(isSvg("data:image/png;base64,AAAA")).toBe(false);
    expect(svgText("data:image/png;base64,AAAA")).toBeNull();
    expect(svgText("data:image/svg+xml;base64,*")).toBeNull();
  });
});

describe("lengths", () => {
  it("reads a computed list, and none for a word", () => {
    expect(lengths("4px, 2.5px")).toEqual([4, 2.5]);
    expect(lengths("0 0 320 200")).toEqual([0, 0, 320, 200]);
    expect(lengths("none")).toEqual([]);
    expect(lengths("")).toEqual([]);
  });
});

describe("pointsAt", () => {
  it("is what a paint or a clip points at, however the browser writes it", () => {
    expect(pointsAt('url("#sky")')).toBe("sky");
    expect(pointsAt("url(#sky) rgb(0, 0, 0)")).toBe("sky");
    expect(pointsAt('url("about:srcdoc#sky")')).toBe("sky");
    expect(pointsAt("rgb(0, 0, 0)")).toBeNull();
    expect(pointsAt("none")).toBeNull();
  });
});
