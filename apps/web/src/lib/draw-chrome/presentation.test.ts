import { describe, expect, it } from "vitest";
import {
  PRESENT_MARGIN,
  slideMargin,
  presentingNotice,
  moveStop,
  filmStep,
  presentKey,
  presentKeyAction,
  slideCounterText,
  slideNotes,
  slidesFromScene,
  slidesOfFilm,
  stepSlideIndex,
  type SlideElement,
} from "./presentation.ts";

const frame = (id: string, x: number, y: number, w: number, h: number): SlideElement => ({
  id,
  type: "frame",
  isDeleted: false,
  x,
  y,
  width: w,
  height: h,
});

const rect = (id: string, x: number, y: number, w: number, h: number): SlideElement => ({
  id,
  type: "rectangle",
  isDeleted: false,
  x,
  y,
  width: w,
  height: h,
});

describe("slidesFromScene", () => {
  it("is the board's frames, bottom to top, each one slide", () => {
    const elements = [frame("f1", 0, 0, 100, 100), frame("f2", 200, 0, 100, 100)];
    expect(slidesFromScene(elements)).toEqual([
      { frameId: "f1", name: "Frame", bounds: { minX: 0, minY: 0, maxX: 100, maxY: 100 } },
      { frameId: "f2", name: "Frame", bounds: { minX: 200, minY: 0, maxX: 300, maxY: 100 } },
    ]);
  });

  it("skips a deleted frame", () => {
    const deleted = { ...frame("gone", 0, 0, 10, 10), isDeleted: true };
    const elements = [deleted, frame("f1", 0, 0, 100, 100)];
    expect(slidesFromScene(elements)).toEqual([
      { frameId: "f1", name: "Frame", bounds: { minX: 0, minY: 0, maxX: 100, maxY: 100 } },
    ]);
  });

  it("with no frames, the whole board is one slide fit to its content", () => {
    const elements = [rect("a", 10, 10, 50, 50), rect("b", 100, 100, 20, 20)];
    expect(slidesFromScene(elements)).toEqual([
      { frameId: null, name: "Board", bounds: { minX: 10, minY: 10, maxX: 120, maxY: 120 } },
    ]);
  });

  it("an empty board is one slide with nothing to fit", () => {
    expect(slidesFromScene([])).toEqual([{ frameId: null, name: "Board", bounds: null }]);
  });

  it("follows the path: placed frames by their step, then the rest as they were made", () => {
    const elements = [
      frame("a", 0, 0, 10, 10),
      { ...frame("b", 0, 0, 10, 10), pathStep: 1 },
      frame("c", 0, 0, 10, 10),
      { ...frame("d", 0, 0, 10, 10), pathStep: 0 },
    ];
    expect(slidesFromScene(elements).map((slide) => slide.frameId)).toEqual(["d", "b", "a", "c"]);
  });

  it("names a slide by its frame, as the engine paints it", () => {
    const named = [
      { ...frame("a", 0, 0, 10, 10), name: "  Intro " },
      { ...frame("b", 0, 0, 10, 10), name: "  " },
    ];
    expect(slidesFromScene(named).map((slide) => slide.name)).toEqual(["Intro", "Frame"]);
  });
});

describe("slideNotes", () => {
  it("is what each slide's scene says, in the order the slides are shown", () => {
    const elements = [
      { ...frame("a", 0, 0, 10, 10), pathStep: 1, scene: { note: "Second." } },
      { ...frame("b", 20, 0, 10, 10), pathStep: 0, scene: { note: "First." } },
      { ...frame("c", 40, 0, 10, 10), scene: {} },
      frame("d", 60, 0, 10, 10),
    ];
    expect(slideNotes(elements, slidesFromScene(elements))).toEqual(["First.", "Second.", "", ""]);
  });

  it("is nothing for a board with no frames, whatever is on it", () => {
    const elements = [rect("a", 0, 0, 10, 10)];
    expect(slideNotes(elements, slidesFromScene(elements))).toEqual([""]);
  });
});

describe("moveStop", () => {
  it("moves one stop, the rest keeping their order", () => {
    expect(moveStop(["a", "b", "c", "d"], 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(moveStop(["a", "b", "c", "d"], 3, 1)).toEqual(["a", "d", "b", "c"]);
  });

  it("clamps past either end and ignores a stop that is not there", () => {
    expect(moveStop(["a", "b", "c"], 1, -5)).toEqual(["b", "a", "c"]);
    expect(moveStop(["a", "b", "c"], 1, 99)).toEqual(["a", "c", "b"]);
    expect(moveStop(["a", "b"], 7, 0)).toEqual(["a", "b"]);
  });
});

describe("stepSlideIndex", () => {
  it("next stops at the last slide", () => {
    expect(stepSlideIndex("next", 1, 3)).toBe(2);
    expect(stepSlideIndex("next", 2, 3)).toBe(2);
  });

  it("prev stops at the first slide", () => {
    expect(stepSlideIndex("prev", 1, 3)).toBe(0);
    expect(stepSlideIndex("prev", 0, 3)).toBe(0);
  });

  it("home and end jump to the ends", () => {
    expect(stepSlideIndex("home", 2, 5)).toBe(0);
    expect(stepSlideIndex("end", 0, 5)).toBe(4);
  });

  it("a single slide never moves", () => {
    expect(stepSlideIndex("next", 0, 1)).toBe(0);
    expect(stepSlideIndex("prev", 0, 1)).toBe(0);
  });
});

describe("filmStep, the arrows while a film is on", () => {
  it("goes to the scene before and the one after", () => {
    expect(filmStep("next", 0, 3)).toBe(1);
    expect(filmStep("prev", 2, 3)).toBe(1);
    expect(filmStep("home", 2, 3)).toBe(0);
    expect(filmStep("end", 0, 3)).toBe(2);
  });

  it("has nothing after the last, and starts the first again before the first", () => {
    expect(filmStep("next", 2, 3), "the last goes on to its end").toBeNull();
    expect(filmStep("prev", 0, 3)).toBe(0);
    expect(filmStep("next", 0, 0)).toBeNull();
  });
});

describe("presentKeyAction", () => {
  it("advances on the next keys", () => {
    for (const key of ["ArrowRight", "ArrowDown", " ", "PageDown", "Enter"]) {
      expect(presentKeyAction(key), key).toBe("next");
    }
  });

  it("pauses on Space while a film is on, and goes on by the other keys as it does by hand", () => {
    for (const film of ["playing", "paused", "ended"] as const) {
      expect(presentKeyAction(" ", film), film).toBe("pause");
      expect(presentKeyAction("ArrowRight", film), film).toBe("next");
      expect(presentKeyAction("Enter", film), film).toBe("next");
      expect(presentKeyAction("ArrowLeft", film), film).toBe("prev");
      expect(presentKeyAction("b", film), film).toBe("black");
    }
    expect(presentKeyAction(" ", "idle"), "by hand, Space is Next").toBe("next");
  });

  it("goes back on the previous keys", () => {
    for (const key of ["ArrowLeft", "ArrowUp", "PageUp", "Backspace"]) {
      expect(presentKeyAction(key), key).toBe("prev");
    }
  });

  it("Home and End jump, Escape exits", () => {
    expect(presentKeyAction("Home")).toBe("home");
    expect(presentKeyAction("End")).toBe("end");
    expect(presentKeyAction("Escape")).toBe("exit");
  });

  it("a key that means nothing here is null", () => {
    expect(presentKeyAction("a")).toBeNull();
    expect(presentKeyAction("Tab")).toBeNull();
  });

  it("blanks the screen as PowerPoint and a clicker do: B or . black, W or , white", () => {
    for (const key of ["b", "B", "."]) expect(presentKeyAction(key), key).toBe("black");
    for (const key of ["w", "W", ","]) expect(presentKeyAction(key), key).toBe("white");
  });
});

/** A key as the browser says it: by what it types, and where it is. */
const key = (types: string, code = "", more: { shiftKey?: boolean; altKey?: boolean } = {}) => ({
  key: types,
  code,
  shiftKey: false,
  altKey: false,
  ...more,
});

describe("presentKey", () => {
  it("goes to a typed slide number on Enter, 1-based as typed", () => {
    let state = presentKey(key("1"), "");
    expect(state).toEqual({ action: null, typed: "1" });
    state = presentKey(key("2"), state.typed);
    expect(presentKey(key("Enter"), state.typed)).toEqual({ action: { goto: 11 }, typed: "" });
  });

  it("knows a film is on, and still goes to a slide by its number", () => {
    expect(presentKey(key(" "), "", "playing")).toEqual({ action: "pause", typed: "" });
    expect(presentKey(key("Enter"), "2", "playing")).toEqual({ action: { goto: 1 }, typed: "" });
  });

  it("is Next on Enter with nothing typed, and forgets digits at any other key", () => {
    expect(presentKey(key("Enter"), "")).toEqual({ action: "next", typed: "" });
    expect(presentKey(key("ArrowRight"), "4")).toEqual({ action: "next", typed: "" });
  });

  it("reads a number by its place on a French keyboard, with Shift and without", () => {
    expect(presentKey(key('"', "Digit3"), "")).toEqual({ action: null, typed: "3" });
    expect(presentKey(key("3", "Digit3", { shiftKey: true }), "1")).toEqual({
      action: null,
      typed: "13",
    });
    expect(presentKey(key("à", "Digit0"), "1")).toEqual({ action: null, typed: "10" });
    // A key of its own there stays what it is.
    expect(presentKey(key(".", "Period"), "")).toEqual({ action: "black", typed: "" });
  });
});

describe("slideCounterText", () => {
  it("is 1-based, 'index / count'", () => {
    expect(slideCounterText(2, 7)).toBe("3 / 7");
    expect(slideCounterText(0, 1)).toBe("1 / 1");
  });
});

describe("presentingNotice", () => {
  it("names who is presenting", () => {
    expect(presentingNotice("Ana")).toBe("Ana is presenting — Follow");
  });

  it("falls back for a peer with no name", () => {
    expect(presentingNotice(undefined)).toBe("Someone is presenting — Follow");
  });
});

describe("PRESENT_MARGIN", () => {
  it("is a small, positive margin", () => {
    expect(PRESENT_MARGIN).toBeGreaterThan(0);
    expect(PRESENT_MARGIN).toBeLessThan(96);
  });

  it("is not added to a scene in the show, only round a drawing that has none", () => {
    expect(slideMargin({ frameId: "F1", name: "One", bounds: null })).toBe(0);
    expect(slideMargin({ frameId: null, name: "Board", bounds: null })).toBe(PRESENT_MARGIN);
  });
});

it("keeps the plain board slide and scopes named frames in path order", () => {
  expect(slidesOfFilm([], null)).toEqual(slidesFromScene([]));
  const a = frame("a", 0, 0, 10, 10);
  expect(slidesOfFilm([a], null)).toEqual(slidesFromScene([a]));
  const elements = [
    { ...a, film: "Deck", pathStep: 2 },
    { ...a, id: "other" },
    { ...a, id: "first", film: "Deck", pathStep: 1 },
  ];
  expect(slidesOfFilm(elements, "Deck").map((s) => s.frameId)).toEqual(["first", "a"]);
  expect(slidesOfFilm(elements, "Gone")).toEqual([]);
});
