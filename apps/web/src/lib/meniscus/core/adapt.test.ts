import { afterEach, describe, expect, it, vi } from "vitest";
import { FakeElement, real } from "../testing/fakeDom.ts";
import { setTone } from "./adapt.ts";
import type { Frame } from "./types.ts";

/**
 * Not upstream's, which has none for this module: the port reads the three channels of the
 * colour under a control one by one where upstream mapped over them, and this holds the
 * ink it picks to what it was.
 */

afterEach(() => vi.unstubAllGlobals());

interface Under {
  backgroundColor: string;
  backgroundImage?: string;
  /** Part of the glass itself, or of another glass: looked past. */
  glass?: "own" | "other";
}

const control = { x: 0, y: 0, width: 300, height: 50, radius: 25, curve: 0 };
const panel = { ...control, height: 300 };

/** The ink a host is told to use over a stack of elements, topmost first. */
function tone(stack: Under[], ground: Frame["ground"] = "glass", box = control, hint?: number) {
  const host = new FakeElement();
  const styles = new Map<unknown, Under>();
  const elements = stack.map((under) => {
    const element = Object.assign(new FakeElement(), {
      closest: () => (under.glass === "other" ? {} : null),
    });
    if (under.glass === "own") host.append(element);
    styles.set(element, under);
    return element;
  });
  vi.stubGlobal("document", { elementsFromPoint: () => elements });
  vi.stubGlobal("getComputedStyle", (element: unknown) => ({
    backgroundImage: "none",
    ...styles.get(element),
  }));
  host.dataset.meniscusTone = "stale";
  setTone(real(host), box, ground, hint);
  return host.dataset.meniscusTone;
}

const over = (backgroundColor: string) => tone([{ backgroundColor }]);

describe("the ink over a control's glass", () => {
  it("is dark over a light page and light over a dark one", () => {
    expect(over("rgb(246, 248, 247)")).toBe("dark");
    expect(over("rgb(38, 44, 41)")).toBe("light");
  });

  it("crosses over at a luminance of 0.18, between two greys a level apart", () => {
    expect(over("rgb(117, 117, 117)")).toBe("light");
    expect(over("rgb(118, 118, 118)")).toBe("dark");
  });

  it("weighs green most and blue least", () => {
    expect(over("rgb(0, 160, 0)")).toBe("dark");
    expect(over("rgb(255, 0, 0)")).toBe("dark");
    expect(over("rgb(200, 0, 0)")).toBe("light");
    expect(over("rgb(0, 0, 255)")).toBe("light");
  });

  it("is read from the page, past the glass itself and past other glass", () => {
    const page = { backgroundColor: "rgb(38, 44, 41)" };
    expect(tone([{ backgroundColor: "rgb(255, 255, 255)", glass: "own" }, page])).toBe("light");
    expect(tone([{ backgroundColor: "rgb(255, 255, 255)", glass: "other" }, page])).toBe("light");
    // And past what has no colour of its own to what does.
    expect(tone([{ backgroundColor: "rgba(0, 0, 0, 0)" }, page])).toBe("light");
  });

  it("is the host's own word for the luminance when it gives one", () => {
    expect(tone([{ backgroundColor: "rgb(38, 44, 41)" }], "glass", control, 0.5)).toBe("dark");
    expect(tone([{ backgroundColor: "rgb(246, 248, 247)" }], "glass", control, 0.1)).toBe("light");
  });

  it("is left to the stylesheet over an image, over nothing readable, and on a panel", () => {
    const image = { backgroundColor: "rgb(38, 44, 41)", backgroundImage: "url(x.png)" };
    expect(tone([image])).toBeUndefined();
    expect(tone([image, { backgroundColor: "rgb(246, 248, 247)" }])).toBeUndefined();
    expect(over("rgba(0, 0, 0, 0)")).toBeUndefined();
    expect(tone([{ backgroundColor: "rgb(38, 44, 41)" }], "glass", panel)).toBeUndefined();
    expect(tone([{ backgroundColor: "rgb(38, 44, 41)" }], "glass", panel, 0.5)).toBeUndefined();
  });

  it("is dark on a ground that is not glass, whatever is under it", () => {
    for (const ground of ["frost", "solid"] as const) {
      expect(tone([{ backgroundColor: "rgb(38, 44, 41)" }], ground), ground).toBe("dark");
      expect(tone([{ backgroundColor: "rgb(38, 44, 41)" }], ground, panel), ground).toBe("dark");
    }
  });
});
