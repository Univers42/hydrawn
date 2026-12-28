import { describe, expect, it } from "vitest";
import {
  COLLAPSED_KEY,
  keepCollapsed,
  nextTab,
  panelPlan,
  readCollapsed,
  toggleSection,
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

describe("panelPlan", () => {
  it("is not drawn on a desktop with nothing selected and the board tab closed", () => {
    expect(panelPlan({ selectionVisible: false, boardOpen: false, formFactor: "desktop" })).toEqual(
      { visible: false, tab: "selection", tabs: [] },
    );
  });

  it("offers the board tab beside the selection's on a desktop", () => {
    expect(panelPlan({ selectionVisible: true, boardOpen: false, formFactor: "desktop" })).toEqual({
      visible: true,
      tab: "selection",
      tabs: ["selection", "board"],
    });
  });

  it("stays on the board tab while a selection exists, until the tab is changed", () => {
    expect(panelPlan({ selectionVisible: true, boardOpen: true, formFactor: "desktop" })).toEqual({
      visible: true,
      tab: "board",
      tabs: ["selection", "board"],
    });
  });

  it("is the board tab alone when it was opened over an empty selection", () => {
    expect(panelPlan({ selectionVisible: false, boardOpen: true, formFactor: "desktop" })).toEqual({
      visible: true,
      tab: "board",
      tabs: ["board"],
    });
  });

  it("is only ever the board tab on a tablet and a phone, which style elsewhere", () => {
    for (const formFactor of ["tablet", "phone"] as const) {
      expect(panelPlan({ selectionVisible: true, boardOpen: false, formFactor })).toEqual({
        visible: false,
        tab: "selection",
        tabs: [],
      });
      expect(panelPlan({ selectionVisible: true, boardOpen: true, formFactor })).toEqual({
        visible: true,
        tab: "board",
        tabs: ["board"],
      });
    }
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
    const storage = memoryStorage({ [COLLAPSED_KEY]: '["arrange","nonsense",3]' });
    expect(readCollapsed(storage)).toEqual(["arrange"]);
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
