import { describe, expect, it } from "vitest";
import {
  COLLAPSED_KEY,
  LOOK_OF_TOOL,
  keepCollapsed,
  lookAfter,
  nextTab,
  panelPlan,
  readCollapsed,
  toggleSection,
  type Look,
} from "./panelTabs.ts";

function memoryStorage(seed: Record<string, string> = {}): Storage {
  const map = new Map(Object.entries(seed));
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key) => map.get(key) ?? null,
    key: (index) => [...map.keys()][index] ?? null,
    removeItem: (key) => void map.delete(key),
    setItem: (key, value) => void map.set(key, value),
  };
}

const RESTING = { lookFirst: false, formFactor: "desktop" } as const;

describe("panelPlan", () => {
  it("is not drawn on a desktop with nothing selected and the board tab closed", () => {
    expect(
      panelPlan({ ...RESTING, selectionVisible: false, boardOpen: false, formFactor: "desktop" }),
    ).toEqual({ visible: false, tab: "selection", tabs: [] });
  });

  it("offers the board tab beside the selection's on a desktop", () => {
    expect(
      panelPlan({ ...RESTING, selectionVisible: true, boardOpen: false, formFactor: "desktop" }),
    ).toEqual({
      visible: true,
      tab: "selection",
      tabs: ["selection", "board"],
    });
  });

  it("stays on the board tab while a selection exists, until the tab is changed", () => {
    expect(
      panelPlan({ ...RESTING, selectionVisible: true, boardOpen: true, formFactor: "desktop" }),
    ).toEqual({
      visible: true,
      tab: "board",
      tabs: ["selection", "board"],
    });
  });

  it("is the board tab alone when it was opened over an empty selection", () => {
    expect(
      panelPlan({ ...RESTING, selectionVisible: false, boardOpen: true, formFactor: "desktop" }),
    ).toEqual({
      visible: true,
      tab: "board",
      tabs: ["board"],
    });
  });

  it("is only ever the board tab on a tablet and a phone, which style elsewhere", () => {
    for (const formFactor of ["tablet", "phone"] as const) {
      expect(
        panelPlan({ ...RESTING, selectionVisible: true, boardOpen: false, formFactor }),
      ).toEqual({
        visible: false,
        tab: "selection",
        tabs: [],
      });
      expect(
        panelPlan({ ...RESTING, selectionVisible: true, boardOpen: true, formFactor }),
      ).toEqual({
        visible: true,
        tab: "board",
        tabs: ["board"],
      });
    }
  });
});

describe("taking a tool shows its look", () => {
  /** What the panel shows on a desktop with the board tab open, at the end of `steps`. */
  const shownAfter = (...steps: { draws: boolean; selected: string[]; taken?: true }[]) => {
    let look: Look = null;
    for (const step of steps) look = lookAfter(step.taken ? LOOK_OF_TOOL : look, step);
    const last = steps.at(-1)!;
    return panelPlan({
      selectionVisible: last.draws || last.selected.length > 0,
      boardOpen: true,
      lookFirst: look !== null,
      formFactor: "desktop",
    }).tab;
  };
  const RECTANGLE = { draws: true, selected: [], taken: true } as const;
  const taken = { ...RECTANGLE, selected: [] as string[] };
  const MADE = { draws: false, selected: ["box"] };
  const NOTHING = { draws: false, selected: [] };

  it("shows the style rows for a tool that draws, even with the board tab open", () => {
    expect(shownAfter(taken)).toBe("selection");
  });

  it("goes on showing them when the tool ends by itself, until what it made is let go", () => {
    expect(shownAfter(taken, MADE)).toBe("selection");
    expect(shownAfter(taken, MADE, MADE)).toBe("selection");
    expect(shownAfter(taken, MADE, NOTHING)).toBe("board");
    expect(shownAfter(taken, MADE, { draws: false, selected: ["other"] })).toBe("board");
  });

  it("shows the board tab again when Select is taken", () => {
    expect(shownAfter(taken, NOTHING)).toBe("board");
    expect(shownAfter(taken, NOTHING, MADE), "a click with Select").toBe("board");
  });

  it("changes nothing for the eraser, the hand, the lasso and the laser", () => {
    expect(shownAfter(NOTHING)).toBe("board");
    expect(shownAfter(MADE)).toBe("board");
  });

  it("never begins by itself", () => {
    expect(lookAfter(null, { draws: true, selected: [] })).toBeNull();
    expect(lookAfter(null, MADE)).toBeNull();
  });
});

describe("nextTab", () => {
  it("steps along the tabs with the arrow keys and stops at the ends", () => {
    const tabs = ["selection", "board"] as const;
    expect(nextTab(tabs, "selection", "ArrowRight")).toBe("board");
    expect(nextTab(tabs, "board", "ArrowRight")).toBe("board");
    expect(nextTab(tabs, "board", "ArrowLeft")).toBe("selection");
    expect(nextTab(tabs, "selection", "ArrowLeft")).toBe("selection");
    expect(nextTab(tabs, "board", "Home")).toBe("selection");
    expect(nextTab(tabs, "selection", "End")).toBe("board");
  });

  it("leaves every other key alone", () => {
    expect(nextTab(["selection", "board"], "selection", "a")).toBeNull();
  });
});

describe("collapsed sections", () => {
  it("reads nothing collapsed from an empty or broken store", () => {
    expect(readCollapsed(memoryStorage())).toEqual([]);
    expect(readCollapsed(memoryStorage({ [COLLAPSED_KEY]: "{not json" }))).toEqual([]);
    expect(readCollapsed(memoryStorage({ [COLLAPSED_KEY]: '{"a":1}' }))).toEqual([]);
    expect(readCollapsed(null)).toEqual([]);
  });

  it("keeps only the sections this panel has", () => {
    const storage = memoryStorage({
      [COLLAPSED_KEY]: '["arrange","nonsense",3,"eraser","library"]',
    });
    // "eraser" was a section until its options went to a menu on its button.
    expect(readCollapsed(storage)).toEqual(["arrange", "library"]);
  });

  it("toggles a section and keeps the answer", () => {
    const storage = memoryStorage();
    const once = toggleSection([], "scenes");
    expect(once).toEqual(["scenes"]);
    keepCollapsed(storage, once);
    expect(readCollapsed(storage)).toEqual(["scenes"]);
    expect(toggleSection(once, "scenes")).toEqual([]);
  });

  it("survives a store that refuses the write", () => {
    const storage = memoryStorage();
    storage.setItem = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
    expect(() => keepCollapsed(storage, ["style"])).not.toThrow();
  });
});
