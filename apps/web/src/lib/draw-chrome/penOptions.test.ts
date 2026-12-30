import { describe, expect, it } from "vitest";
import { EMPTY_SELECTION_STYLE } from "@osionos/draw-engine/types";
import type { StylePatch } from "@osionos/draw-engine/types";
import { DRAW_WORDS_EN, DRAW_WORDS_FR } from "./drawWords.ts";
import { getShapeActions } from "./shapeActions.ts";
import {
  bootPen,
  persistPenPrefs,
  pressureOptions,
  readPenPrefs,
  readWidth,
  sizeSays,
  smoothingSays,
  widthShown,
} from "./penOptions.ts";

describe("the Width row", () => {
  it("reads what is typed, a comma as good as a point, to the tenth and in range", () => {
    expect(readWidth("2.4")).toBe(2.4);
    expect(readWidth("2,4")).toBe(2.4);
    expect(readWidth(" 3 ")).toBe(3);
    expect(readWidth("2.449")).toBe(2.4);
    expect(readWidth("0.1")).toBe(0.5);
    expect(readWidth("500")).toBe(100);
    for (const nothing of ["", "  ", "wide", "2.4.1"]) expect(readWidth(nothing)).toBeNull();
  });

  it("always says what the number counts, in both languages, on one line of the panel", () => {
    expect(sizeSays(2.4, "video", DRAW_WORDS_EN)).toBe("2.4 px in the video");
    expect(sizeSays(2, "screen", DRAW_WORDS_EN)).toBe("2 px on screen");
    expect(sizeSays(2, "board", DRAW_WORDS_EN)).toBe("2 on the board");
    expect(sizeSays(2.4, "video", DRAW_WORDS_FR)).toBe("2,4 px dans la vidéo");
    expect(sizeSays(2, "screen", DRAW_WORDS_FR)).toBe("2 px à l'écran");
    expect(sizeSays(2, "board", DRAW_WORDS_FR)).toBe("2 sur le tableau");
    // One width that counts different things says the number alone; several widths, nothing.
    expect(sizeSays(2, null, DRAW_WORDS_EN)).toBe("2");
    expect(sizeSays(null, "video", DRAW_WORDS_EN)).toBe("mixed");
    expect(widthShown(null)).toBe("");
    expect(widthShown(2.4, DRAW_WORDS_FR)).toBe("2,4");
    // At 12.5 in either language the title is what fits the row: a second line moved every
    // row under it as she went from the board into a scene.
    for (const words of [DRAW_WORDS_EN, DRAW_WORDS_FR]) {
      for (const label of [words.width.label, words.fontSize.label]) {
        const title = `${label} — ${sizeSays(12.5, "video", words)}`;
        expect(title.length, title).toBeLessThanOrEqual(33);
      }
    }
  });
});

describe("Pressure and Smoothing", () => {
  it("names the two lines, and says them again for a hand that holds a mouse", () => {
    expect(pressureOptions(DRAW_WORDS_EN)).toEqual([
      { label: "Constant", value: "constant", title: "Even line" },
      { label: "Variable", value: "variable", title: "Line that thins" },
    ]);
    expect(pressureOptions(DRAW_WORDS_FR).map((option) => option.label)).toEqual([
      "Constante",
      "Variable",
    ]);
    expect(smoothingSays(0.2, DRAW_WORDS_EN)).toBe("20%");
    expect(smoothingSays(0.55, DRAW_WORDS_FR)).toBe("55 %");
  });

  it("is offered for a freehand line and nothing else", () => {
    const facts = (kinds: ("freedraw" | "rectangle")[]) => ({
      ...EMPTY_SELECTION_STYLE,
      count: kinds.length,
      kinds,
    });
    const rows = (
      tool: "freedraw" | "rectangle" | "select",
      kinds: ("freedraw" | "rectangle")[],
    ) => {
      const { pressure, smoothing } = getShapeActions(tool, facts(kinds), "transparent");
      return { pressure, smoothing };
    };
    expect(rows("freedraw", [])).toEqual({ pressure: true, smoothing: true });
    expect(rows("rectangle", [])).toEqual({ pressure: false, smoothing: false });
    // A stroke already drawn can be made even, but is stored smoothed.
    expect(rows("select", ["freedraw"])).toEqual({ pressure: true, smoothing: false });
    expect(rows("select", ["rectangle"])).toEqual({ pressure: false, smoothing: false });
  });
});

describe("what the browser keeps", () => {
  const store = (value: string | null) => ({ getItem: () => value });
  const nothing = { pressure: null, smoothing: null };

  it("reads each choice on its own, and nothing it cannot use", () => {
    expect(readPenPrefs(store('{"pressure":"variable","smoothing":0.3}'))).toEqual({
      pressure: "variable",
      smoothing: 0.3,
    });
    expect(readPenPrefs(store('{"pressure":"wavy","smoothing":0}'))).toEqual({
      pressure: null,
      smoothing: 0,
    });
    for (const bad of [null, "", "{", "3", "null", '{"smoothing":"much"}']) {
      expect(readPenPrefs(store(bad)), String(bad)).toEqual(nothing);
    }
    expect(readPenPrefs(undefined)).toEqual(nothing);
    const refused = {
      getItem: () => {
        throw new Error("private window");
      },
      setItem: () => {
        throw new Error("private window");
      },
    };
    expect(readPenPrefs(refused)).toEqual(nothing);
    expect(() => persistPenPrefs(refused, nothing)).not.toThrow();
  });

  it("comes back as it was kept", () => {
    let kept = "";
    persistPenPrefs(
      { setItem: (_, value) => (kept = value) },
      { pressure: "constant", smoothing: 0.1 },
    );
    expect(readPenPrefs(store(kept))).toEqual({ pressure: "constant", smoothing: 0.1 });
  });

  it("tells a fresh engine only what was chosen", () => {
    const told: unknown[] = [];
    const engine = {
      setNextStyle: (patch: StylePatch) => void told.push(patch),
      setPenSmoothing: (smoothing: number) => (told.push(smoothing), smoothing),
    };
    // The engine that is told nothing is the one that may still turn the row for a pen.
    bootPen(engine, nothing);
    expect(told).toEqual([]);
    bootPen(engine, { pressure: "constant", smoothing: 0 });
    expect(told).toEqual([{ variability: "constant" }, 0]);
  });
});
