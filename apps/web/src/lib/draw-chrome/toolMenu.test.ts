import { describe, expect, it } from "vitest";
import {
  OPENS_ON_FIRST_PRESS,
  afterButton,
  keepsMenu,
  keysAfter,
  menuKey,
  type MenuFacts,
  type MenuKey,
} from "./toolMenu.ts";

/** Three kinds in rows (0 to 2) and four sizes in a line (3 to 6); the second and M in force. */
const facts = (over: Partial<MenuFacts> = {}): MenuFacts => ({
  place: "menu",
  rows: ["Whole things", "Part of a line", "What sticks out"],
  line: ["S", "M", "L", "XL"],
  at: 1,
  rowOn: 1,
  lineOn: 4,
  ...over,
});
const press = (key: string, over: Partial<MenuKey> = {}): MenuKey => ({
  key,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  repeat: false,
  ...over,
});
const from = (at: number, key: string) => menuKey(press(key), facts({ at }));

describe("what the button does", () => {
  it("opens on the press that takes the tool, as the owner asked", () => {
    expect(OPENS_ON_FIRST_PRESS).toBe(true);
    expect(afterButton(null, "press", false)).toBe("pointer");
  });

  it("opens on the second press only, were the choice the other one", () => {
    expect(afterButton(null, "press", false, false)).toBeNull();
    expect(afterButton(null, "press", true, false)).toBe("pointer");
  });

  it("shuts on a press with the menu up, and opens on the next", () => {
    expect(afterButton("pointer", "press", true)).toBeNull();
    expect(afterButton(null, "press", true)).toBe("pointer");
  });

  it("opens by key on Enter and on the down arrow", () => {
    expect(afterButton(null, "enter", false)).toBe("keys");
    expect(afterButton(null, "down", false, false)).toBe("keys");
    expect(afterButton("pointer", "down", true), "↓ steps into an open one").toBe("keys");
  });

  it("opens on a hold, and a hold never shuts", () => {
    expect(afterButton(null, "hold", false, false)).toBe("pointer");
    expect(afterButton("keys", "hold", true)).toBe("keys");
  });
});

describe("a key inside the menu", () => {
  it("↓ goes down the kinds, then to the size in force, then round to the first kind", () => {
    expect(from(0, "ArrowDown")).toEqual({ do: "focus", item: 1 });
    expect(from(2, "ArrowDown")).toEqual({ do: "focus", item: 4 });
    expect(from(6, "ArrowDown")).toEqual({ do: "focus", item: 0 });
  });

  it("↑ is the same road back", () => {
    expect(from(1, "ArrowUp")).toEqual({ do: "focus", item: 0 });
    expect(from(0, "ArrowUp")).toEqual({ do: "focus", item: 4 });
    expect(from(5, "ArrowUp")).toEqual({ do: "focus", item: 2 });
  });

  it("← → go along the sizes, stop at the ends, and do nothing on a kind", () => {
    expect(from(3, "ArrowRight")).toEqual({ do: "focus", item: 4 });
    expect(from(6, "ArrowRight")).toEqual({ do: "focus", item: 6 });
    expect(from(3, "ArrowLeft")).toEqual({ do: "focus", item: 3 });
    expect(from(1, "ArrowLeft")).toEqual({ do: "focus", item: 1 });
  });

  it("goes to the first size when the size in force is none of them", () => {
    expect(menuKey(press("ArrowDown"), facts({ at: 2, lineOn: -1 }))).toEqual({
      do: "focus",
      item: 3,
    });
  });

  it("Home and End are the first kind and the last size", () => {
    expect(from(5, "Home")).toEqual({ do: "focus", item: 0 });
    expect(from(0, "End")).toEqual({ do: "focus", item: 6 });
  });

  it("a letter goes to the next item that begins with it, and round", () => {
    expect(from(1, "w")).toEqual({ do: "focus", item: 2 });
    expect(from(2, "W")).toEqual({ do: "focus", item: 0 });
    expect(from(0, "x")).toEqual({ do: "focus", item: 6 });
    expect(from(0, "z"), "and is never a tool's key in here").toEqual({ do: "nothing" });
  });

  it("Enter chooses and shuts, Space chooses and stays", () => {
    expect(from(2, "Enter")).toEqual({ do: "choose", item: 2, shut: true });
    expect(from(5, "Enter")).toEqual({ do: "choose", item: 5, shut: true });
    expect(from(5, " ")).toEqual({ do: "choose", item: 5, shut: false });
  });

  it("the Enter that opened it, held down, chooses nothing", () => {
    expect(menuKey(press("Enter", { repeat: true }), facts())).toEqual({ do: "nothing" });
  });

  it("goes round the kinds alone in a menu with no sizes", () => {
    const kinds = { line: [], lineOn: -1 };
    expect(menuKey(press("ArrowDown"), facts({ ...kinds, at: 2 }))).toEqual({
      do: "focus",
      item: 0,
    });
    expect(menuKey(press("ArrowUp"), facts({ ...kinds, at: 0 }))).toEqual({ do: "focus", item: 2 });
  });
});

describe("a key while the menu is up and the focus is elsewhere", () => {
  const board = (key: string, over: Partial<MenuKey> = {}) =>
    menuKey(press(key, over), facts({ place: "board", at: -1 }));

  it("Escape and Tab shut it, wherever the focus is", () => {
    expect(board("Escape")).toEqual({ do: "shut" });
    expect(board("Tab")).toEqual({ do: "shut" });
    expect(from(1, "Escape")).toEqual({ do: "shut" });
    expect(from(1, "Tab")).toEqual({ do: "shut" });
    expect(menuKey(press("Escape"), facts({ place: "field", at: -1 }))).toEqual({ do: "shut" });
  });

  it("an arrow steps in, on the kind in force", () => {
    expect(board("ArrowDown")).toEqual({ do: "focus", item: 1 });
    expect(board("ArrowUp")).toEqual({ do: "focus", item: 1 });
  });

  it("a tool's letter, Delete, a chord: work on the board, so the menu shuts and the key goes on", () => {
    expect(board("p")).toEqual({ do: "pass" });
    expect(board("Delete")).toEqual({ do: "pass" });
    expect(board("z", { ctrlKey: true })).toEqual({ do: "pass" });
    expect(menuKey(press("/", { ctrlKey: true }), facts())).toEqual({ do: "pass" });
  });

  it("a modifier alone says nothing", () => {
    for (const key of ["Shift", "Control", "Alt", "Meta"]) expect(board(key), key).toBeNull();
  });

  it("leaves a field its typing and another overlay all its keys", () => {
    expect(menuKey(press("ArrowDown"), facts({ place: "field", at: -1 }))).toBeNull();
    expect(menuKey(press("a"), facts({ place: "field", at: -1 }))).toBeNull();
    expect(menuKey(press("Escape"), facts({ place: "overlay", at: -1 }))).toBeNull();
  });

  it("leaves Enter and Space on the button to the button", () => {
    expect(menuKey(press("Enter"), facts({ place: "button", at: -1 }))).toBeNull();
    expect(menuKey(press(" "), facts({ place: "button", at: -1 }))).toBeNull();
    expect(menuKey(press("ArrowDown"), facts({ place: "button", at: -1 }))).toEqual({
      do: "focus",
      item: 1,
    });
  });

  it("keeps the menu up for Shift with the tool's own letter, and for nothing else", () => {
    expect(keepsMenu({ key: "E", shiftKey: true }, "e")).toBe(true);
    expect(keepsMenu({ key: "e", shiftKey: false }, "e")).toBe(false);
    expect(keepsMenu({ key: "R", shiftKey: true }, "e")).toBe(false);
  });
});

describe("where the keys go as it shuts", () => {
  it("to the board after a choice, and to the button when a key opened it and nothing was chosen", () => {
    expect(keysAfter("keys", true)).toBe("board");
    expect(keysAfter("pointer", true)).toBe("board");
    expect(keysAfter("keys", false)).toBe("button");
    expect(keysAfter("pointer", false)).toBe("board");
  });
});
