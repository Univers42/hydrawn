/**
 * The chrome's own chords on three keyboards, from the engine's table
 * (`engine/src/host/layouts.fixture.ts`): what a person presses there and what answers, and
 * what is printed for the one chord whose key is not the same everywhere.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  LAYOUTS,
  pressAt,
  pressFor,
  type LayoutName,
} from "@osionos/draw-engine/host/layouts.fixture";
import { chordsHere, printedChord, readLayout } from "./layoutKeys.ts";
import { keyForRemote } from "./presentRun.ts";
import { appShortcut, styleShortcut } from "./shortcuts.ts";
import { shortcutCaps, shortcutFor } from "./shortcutRegistry.ts";
import { editorKey } from "./textEditor.ts";

const NAMES = Object.keys(LAYOUTS) as LayoutName[];
const bare = (name: LayoutName) =>
  new Map(Object.entries(LAYOUTS[name]).map(([code, [typed]]) => [code, typed]));

describe("the chrome's chords on three keyboards", () => {
  it.each(NAMES)("%s: zen mode is on the key that types Z, and still on its old place", (name) => {
    expect(appShortcut(pressFor(name, "z", { altKey: true }), false)).toBe("zen");
    expect(appShortcut(pressAt(name, "KeyZ", { altKey: true }), false)).toBe("zen");
  });

  it.each(NAMES)("%s: Alt and each of the film's keys and the timeline's is one thing", (name) => {
    const alt = (code: string, shiftKey = false) =>
      appShortcut(pressAt(name, code, { altKey: true, shiftKey }), false);
    expect(alt("KeyB")).toBe("band");
    expect(alt("KeyB", true), "with Shift it is nobody's").toBeNull();
    expect([alt("KeyC"), alt("KeyC", true)]).toEqual(["chat", "copyAsPng"]);
    expect([alt("KeyP"), alt("KeyP", true)]).toEqual(["playScene", "playVideo"]);
    expect(appShortcut(pressFor(name, "b", { altKey: true }), false)).toBe("band");
  });

  it.each(NAMES)("%s: the number a phone shows is typed with the row above the letters", (name) => {
    const typed = Array.from({ length: 10 }, (_, digit) => pressAt(name, `Digit${digit}`, {}));
    expect(typed.map(keyForRemote)).toEqual(["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"]);
    // Its letters stay a clicker's and the show's.
    expect(keyForRemote(pressFor(name, "b", {}))).toBe("b");
  });

  it.each(NAMES)("%s: Ctrl and the slash it types opens Find a command", (name) => {
    expect(appShortcut(pressFor(name, "/", { ctrlKey: true }), false)).toBe("palette");
  });

  it.each(NAMES)("%s: Ctrl+0 in a text being typed, by its place", (name) => {
    const zero = { ...pressAt(name, "Digit0", { ctrlKey: true }), isComposing: false, keyCode: 48 };
    expect(editorKey(zero)).toBe("zoomReset");
  });

  it.each(NAMES)("%s: Ctrl+Shift+> and < stay what they type", (name) => {
    const text = { selected: 1, tool: "select", strokeRow: true, backgroundRow: true };
    const bigger = pressFor(name, ">", { ctrlKey: true, shiftKey: true });
    expect(styleShortcut(bigger, text)).toBe("fontSizeUp");
  });
});

describe("what is printed for Ctrl+/", () => {
  afterEach(() => readLayout(undefined));

  it("is Ctrl+/ where the keyboard has the key, and where the browser says nothing", () => {
    expect(printedChord("CtrlOrCmd+/", bare("QWERTY"))).toBe("CtrlOrCmd+/");
    expect(printedChord("CtrlOrCmd+/", null)).toBe("CtrlOrCmd+/");
    expect(printedChord("CtrlOrCmd+/", new Map())).toBe("CtrlOrCmd+/");
  });

  it("is Ctrl+Shift+: on a French keyboard, which is what types it there", () => {
    for (const name of ["AZERTY", "French Mac"] as const) {
      expect(printedChord("CtrlOrCmd+/", bare(name))).toBe("CtrlOrCmd+Shift+:");
      const slash = pressFor(name, "/", { ctrlKey: true });
      expect([slash.shiftKey, LAYOUTS[name][slash.code]![0]]).toEqual([true, ":"]);
    }
  });

  it("gives way to Ctrl+Shift+P where nothing says which key has the slash", () => {
    const german = new Map([
      ["Digit7", "7"],
      ["Minus", "ß"],
      ["Slash", "-"],
    ]);
    expect(chordsHere(["CtrlOrCmd+/", "CtrlOrCmd+Shift+P"], german)).toEqual(["CtrlOrCmd+Shift+P"]);
    expect(chordsHere(["CtrlOrCmd+/"], german), "never nothing").toEqual(["CtrlOrCmd+/"]);
  });

  it("reaches the list of shortcuts, once the browser has answered", async () => {
    await readLayout({ getLayoutMap: () => Promise.resolve(bare("AZERTY")) });
    expect(shortcutFor("view.commandPalette", false)).toBe("Ctrl+Shift+: or Ctrl+Shift+P");
    expect(shortcutCaps("view.commandPalette", false)[0]).toEqual(["Ctrl", "Shift", ":"]);
    await readLayout({ getLayoutMap: () => Promise.reject(new Error("in a frame")) });
    expect(shortcutFor("view.commandPalette", false)).toBe("Ctrl+/ or Ctrl+Shift+P");
  });
});
