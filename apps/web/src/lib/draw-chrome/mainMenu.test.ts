import { describe, expect, it } from "vitest";
import {
  MENU_SHORTCUTS,
  MENU_WORDS_EN,
  MENU_WORDS_FR,
  OPEN_FILE_TYPES,
  chordCaps,
  menuShortcuts,
} from "./mainMenu.ts";
import { shortcutLabel, zOrderShortcut } from "./shortcuts.ts";

/**
 * The main menu's keyboard shortcuts.
 *
 * Oracle: `DropdownMenuItemContent.tsx@1118751f:28-29` — "the shortcut renders only when
 * the form factor is not `phone`". A phone has no keyboard, so a chord on a phone's
 * screen is noise where the row's name should be.
 */
describe("menuShortcuts", () => {
  it("shows none of them on a phone", () => {
    expect(menuShortcuts("phone")).toEqual({});
  });

  it("shows all of them on a tablet and on a desktop", () => {
    expect(menuShortcuts("tablet", false)).toEqual(MENU_SHORTCUTS);
    expect(menuShortcuts("desktop", false)).toEqual(MENU_SHORTCUTS);
  });

  it("writes them as a Mac does, on a Mac", () => {
    // The toolbar and the shortcuts dialog print ⌘ there; the menu printed Ctrl beside them.
    expect(menuShortcuts("desktop", true)).toEqual({
      open: "⌘O",
      save: "⌘S",
      export: "⌘⇧E",
      present: "⌘⌥P",
      help: "?",
      find: "⌘/",
      snap: "⌥S",
    });
    expect(menuShortcuts("phone", true)).toEqual({});
  });

  it("names the chords the menu's rows carry", () => {
    expect(MENU_SHORTCUTS.open).toBe("Ctrl+O");
    expect(MENU_SHORTCUTS.save).toBe("Ctrl+S");
    expect(MENU_SHORTCUTS.export).toBe("Ctrl+Shift+E");
    expect(MENU_SHORTCUTS.present).toBe("Ctrl+Alt+P");
    expect(MENU_SHORTCUTS.help).toBe("?");
    expect(MENU_SHORTCUTS.find).toBe("Ctrl+/");
    expect(MENU_SHORTCUTS.snap).toBe("Alt+S");
  });
});

describe("OPEN_FILE_TYPES", () => {
  it("offers the files the engine can open, and not one it cannot", () => {
    // The engine reads its own format and nothing else (`export/json.rs` ›
    // `elements_from_json`). `.excalidraw` was offered and opened as nothing.
    expect(OPEN_FILE_TYPES.split(",")).toEqual([".osidraw", ".json"]);
  });
});

/**
 * A chord drawn key by key, each on a cap. The caps are cut out of the line a menu already
 * printed, so that what is read off them is that line still: `e2e/keysMenus.spec.ts` and
 * `e2e/console.spec.ts` read "Ctrl+Shift+]" off a row and press it.
 */
describe("chordCaps", () => {
  it("gives each key its own cap, with a + between two off a Mac", () => {
    expect(chordCaps("Ctrl+Shift+E")).toEqual([{ keys: ["Ctrl", "Shift", "E"], plus: true }]);
    expect(chordCaps("Alt+S")).toEqual([{ keys: ["Alt", "S"], plus: true }]);
  });

  it("gives each glyph of a Mac's chord its own cap, and no + between them", () => {
    expect(chordCaps("⌘⇧E")).toEqual([{ keys: ["⌘", "⇧", "E"], plus: false }]);
    expect(chordCaps("⌘⌥]")).toEqual([{ keys: ["⌘", "⌥", "]"], plus: false }]);
    expect(chordCaps("⇧1")).toEqual([{ keys: ["⇧", "1"], plus: false }]);
  });

  it("leaves a key that stands alone whole", () => {
    expect(chordCaps("?")).toEqual([{ keys: ["?"], plus: false }]);
    expect(chordCaps("⌫")).toEqual([{ keys: ["⌫"], plus: false }]);
    expect(chordCaps("Delete")).toEqual([{ keys: ["Delete"], plus: false }]);
  });

  it("keeps a + that is the key", () => {
    expect(chordCaps("Ctrl++")).toEqual([{ keys: ["Ctrl", "+"], plus: true }]);
    expect(chordCaps("⌘+")).toEqual([{ keys: ["⌘", "+"], plus: false }]);
    expect(chordCaps("+")).toEqual([{ keys: ["+"], plus: false }]);
  });

  it("keeps a key whose name is two words on one cap", () => {
    expect(chordCaps("Alt+Page Down")).toEqual([{ keys: ["Alt", "Page Down"], plus: true }]);
    expect(chordCaps("⌥Page Down")).toEqual([{ keys: ["⌥", "Page Down"], plus: false }]);
  });

  it("parts two ways to press the same thing", () => {
    expect(chordCaps("Delete or Backspace", "or")).toEqual([
      { keys: ["Delete"], plus: false },
      { keys: ["Backspace"], plus: false },
    ]);
    expect(chordCaps("Suppr ou Retour", "ou")).toHaveLength(2);
  });

  it("reads back as the line it was cut out of, for every chord the two menus print", () => {
    const printed = [
      "CtrlOrCmd+D",
      "CtrlOrCmd+C",
      "CtrlOrCmd+V",
      "CtrlOrCmd+A",
      "CtrlOrCmd+G",
      "CtrlOrCmd+Shift+G",
      "CtrlOrCmd+Shift+L",
      "CtrlOrCmd+Alt+C",
      "CtrlOrCmd+Alt+V",
      "Alt+Shift+C",
      "Alt+R",
      "Shift+H",
      "Shift+V",
      "Shift+1",
    ];
    const lines: string[] = ["⌫"];
    for (const mac of [false, true]) {
      lines.push(...printed.map((chord) => shortcutLabel(chord, mac)));
      lines.push(...Object.values(menuShortcuts("desktop", mac)));
      for (const mode of ["front", "forward", "backward", "back"] as const) {
        lines.push(zOrderShortcut(mode, mac));
      }
    }
    for (const line of lines) {
      const back = chordCaps(line, "or")
        .map((chord) => chord.keys.join(chord.plus ? "+" : ""))
        .join(" or ");
      expect(back, line).toBe(line);
      for (const chord of chordCaps(line, "or")) {
        expect(
          chord.keys.every((key) => key.length > 0),
          line,
        ).toBe(true);
      }
    }
  });
});

/**
 * The names of the menu's groups: what is written over each, and said of it to a screen
 * reader. A row of the menu is never called what a group is — a test that asks for the
 * row "Present" by its text would find two.
 */
describe("MENU_WORDS", () => {
  const ROWS = ["My drawings", "Open", "Present", "Theme", "Canvas background", "Grid size"];

  it.each([
    ["English", MENU_WORDS_EN],
    ["French", MENU_WORDS_FR],
  ])("names every group in %s, each its own name and no row's", (_, words) => {
    const names = Object.values(words.groups);
    expect(names).toHaveLength(5);
    expect(new Set(names).size).toBe(5);
    for (const name of names) {
      expect(name.trim()).toBe(name);
      expect(name.length).toBeGreaterThan(0);
      expect(ROWS).not.toContain(name);
    }
  });

  it("says them in French where French has another word", () => {
    expect(MENU_WORDS_FR.groups.file).not.toBe(MENU_WORDS_EN.groups.file);
    expect(MENU_WORDS_FR.groups.help).not.toBe(MENU_WORDS_EN.groups.help);
  });
});
