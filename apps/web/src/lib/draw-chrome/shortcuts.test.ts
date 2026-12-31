import { describe, expect, it } from "vitest";
import {
  appShortcut,
  historyShortcut,
  insideDialog,
  insideOverlay,
  historyKey,
  insideOwnKeys,
  isTextField,
  isTyping,
  shortcutLabel,
  styleShortcut,
  zOrderShortcut,
  type StyleShortcutKey,
} from "./shortcuts.ts";

const key = (
  partial: Partial<StyleShortcutKey> & Pick<StyleShortcutKey, "key">,
): StyleShortcutKey => ({
  code: "",
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  ...partial,
});

const selection = { selected: 1, tool: "select", strokeRow: true, backgroundRow: true };

describe("shortcut labels", () => {
  it("writes a chord as each platform does", () => {
    expect(shortcutLabel("CtrlOrCmd+Alt+C", true)).toBe("⌘⌥C");
    expect(shortcutLabel("CtrlOrCmd+Alt+C", false)).toBe("Ctrl+Alt+C");
    expect(shortcutLabel("CtrlOrCmd+Shift+G", true)).toBe("⌘⇧G");
    expect(shortcutLabel("CtrlOrCmd++", true), "the + that is a key").toBe("⌘+");
    expect(shortcutLabel("CtrlOrCmd++", false)).toBe("Ctrl++");
  });

  it("labels front and back as excalidraw does on each platform", () => {
    // Ctrl+Shift off a Mac, Cmd+Alt on one (`actionZindex.tsx@1118751f:109-112`,
    // `:147-150`). The engine's keymap takes both everywhere, and `e2e/console.spec.ts`
    // presses what the menu names.
    expect(zOrderShortcut("front", false)).toBe("Ctrl+Shift+]");
    expect(zOrderShortcut("back", false)).toBe("Ctrl+Shift+[");
    expect(zOrderShortcut("front", true)).toBe("⌘⌥]");
    expect(zOrderShortcut("back", true)).toBe("⌘⌥[");
    expect(zOrderShortcut("forward", false)).toBe("Ctrl+]");
    expect(zOrderShortcut("backward", true)).toBe("⌘[");
  });
});

describe("style shortcuts", () => {
  it("copies and pastes styles on Ctrl/Cmd+Alt+C/V, by physical key", () => {
    // On a Mac Option+C types "ç": the character is no use, the key is.
    expect(
      styleShortcut(key({ key: "ç", code: "KeyC", altKey: true, metaKey: true }), selection),
    ).toBe("copyStyles");
    expect(
      styleShortcut(key({ key: "v", code: "KeyV", altKey: true, ctrlKey: true }), selection),
    ).toBe("pasteStyles");
    // The plain chords stay the engine's.
    expect(styleShortcut(key({ key: "c", code: "KeyC", ctrlKey: true }), selection)).toBeNull();
    expect(styleShortcut(key({ key: "ç", code: "KeyC", altKey: true }), selection)).toBeNull();
  });

  it("opens the stroke picker on S and the background picker on G", () => {
    expect(styleShortcut(key({ key: "s" }), selection)).toBe("strokePicker");
    expect(styleShortcut(key({ key: "g" }), selection)).toBe("backgroundPicker");
  });

  it("does nothing with the select tool and nothing selected", () => {
    // `App.tsx@1118751f:5900-5905`.
    const nothing = { ...selection, selected: 0 };
    expect(styleShortcut(key({ key: "g" }), nothing)).toBeNull();
    expect(styleShortcut(key({ key: "s" }), nothing)).toBeNull();
  });

  it("leaves S to the lasso with nothing selected, even under a drawing tool", () => {
    const drawing = { selected: 0, tool: "rectangle", strokeRow: true, backgroundRow: true };
    expect(styleShortcut(key({ key: "s" }), drawing)).toBeNull();
    expect(styleShortcut(key({ key: "g" }), drawing)).toBe("backgroundPicker");
  });

  it("opens no picker for a row that is not showing", () => {
    const arrow = { ...selection, backgroundRow: false };
    expect(styleShortcut(key({ key: "g" }), arrow)).toBeNull();
    // With Shift it is not the picker's key: it picks a colour off the board instead
    // (`App.tsx@1118751f:5961-5963`), and asks for no row.
    expect(styleShortcut(key({ key: "S", shiftKey: true }), selection)).toBe("pickStroke");
  });
});

describe("font size chords", () => {
  const up = key({ key: ">", code: "Period", ctrlKey: true, shiftKey: true });
  const down = key({ key: "<", code: "Comma", ctrlKey: true, shiftKey: true });

  it("step the font size on Ctrl/Cmd+Shift+> and <, and on what a Mac prints for them", () => {
    // `keyTest` (`actions/actionProperties.tsx@1118751f:1110-1117`, `:1133-1140`).
    expect(styleShortcut(up, selection)).toBe("fontSizeUp");
    expect(styleShortcut(down, selection)).toBe("fontSizeDown");
    expect(styleShortcut(key({ key: ".", metaKey: true, shiftKey: true }), selection)).toBe(
      "fontSizeUp",
    );
    expect(styleShortcut(key({ key: ",", metaKey: true, shiftKey: true }), selection)).toBe(
      "fontSizeDown",
    );
    expect(styleShortcut(key({ key: ">", shiftKey: true }), selection)).toBeNull();
  });

  it("reach the text being edited, and no other style key does", () => {
    // `wysiwyg/textWysiwyg.tsx@1118751f:675-678`.
    const editing = { ...selection, target: "textEditor" as const };
    expect(styleShortcut(up, editing)).toBe("fontSizeUp");
    expect(styleShortcut(key({ key: "s" }), editing)).toBeNull();
    expect(styleShortcut(key({ key: "g" }), editing)).toBeNull();
    expect(
      styleShortcut(key({ key: "c", code: "KeyC", altKey: true, ctrlKey: true }), editing),
    ).toBeNull();
  });

  it("reach no other field", () => {
    expect(styleShortcut(up, { ...selection, target: "field" })).toBeNull();
  });
});

describe("the font picker key", () => {
  it("opens on Shift+F where the font row shows", () => {
    // `App.tsx@1118751f:5921-5950`.
    const text = { ...selection, fontRow: true };
    expect(styleShortcut(key({ key: "F", shiftKey: true }), text)).toBe("fontPicker");
    expect(styleShortcut(key({ key: "F", shiftKey: true }), selection)).toBeNull();
    expect(styleShortcut(key({ key: "F", shiftKey: true }), { ...text, selected: 0 })).toBeNull();
    expect(
      styleShortcut(key({ key: "F", shiftKey: true }), { ...text, selected: 0, tool: "text" }),
    ).toBe("fontPicker");
  });
});

describe("undo and redo, pressed anywhere but on the board", () => {
  const nowhere = null;
  const at = (tagName: string, type = "", role = ""): EventTarget =>
    ({
      tagName,
      type,
      closest: (selector: string) => (role && selector.includes(`"${role}"`) ? {} : null),
    }) as unknown as EventTarget;
  const undo = key({ key: "z", ctrlKey: true });

  it("are the keys the board itself answers, with either modifier", () => {
    expect(historyShortcut(undo, nowhere)).toBe("undo");
    expect(historyShortcut(key({ key: "z", metaKey: true }), nowhere)).toBe("undo");
    expect(historyShortcut(key({ key: "Z", metaKey: true, shiftKey: true }), nowhere)).toBe("redo");
    expect(historyShortcut(key({ key: "y", ctrlKey: true }), nowhere)).toBe("redo");
    expect(historyShortcut(key({ key: "z" }), nowhere)).toBeNull();
    expect(historyShortcut(key({ key: "z", altKey: true, ctrlKey: true }), nowhere)).toBeNull();
    expect(historyShortcut(key({ key: "a", ctrlKey: true }), nowhere)).toBeNull();
  });

  it("are the drawing's on the panel and its sliders, and the field's where text is written", () => {
    for (const target of [
      at("DIV", "", "dialog"),
      at("BUTTON", "button", "dialog"),
      at("INPUT", "range", "dialog"),
      at("INPUT", "radio"),
      at("SELECT"),
    ]) {
      expect(historyShortcut(undo, target)).toBe("undo");
    }
    for (const target of [
      at("TEXTAREA"),
      at("INPUT", "text"),
      at("INPUT", "number"),
      at("INPUT"),
      { isContentEditable: true, tagName: "DIV" } as unknown as EventTarget,
      at("BUTTON", "button", "menu"),
    ]) {
      expect(historyShortcut(undo, target)).toBeNull();
    }
  });
});

describe("isTyping", () => {
  const input = (type: string) => ({ tagName: "INPUT", type }) as unknown as EventTarget;
  it("is a text or a number, and not a slider or a tick box", () => {
    for (const type of ["text", "number", "search", "url", "password"]) {
      expect(isTyping(input(type)), type).toBe(true);
    }
    for (const type of ["range", "checkbox", "radio", "file", "color"]) {
      expect(isTyping(input(type)), type).toBe(false);
    }
    expect(isTyping({ tagName: "TEXTAREA" } as unknown as EventTarget)).toBe(true);
    expect(isTyping({ tagName: "DIV", isContentEditable: true } as unknown as EventTarget)).toBe(
      true,
    );
    expect(isTyping({ tagName: "SELECT" } as unknown as EventTarget)).toBe(false);
    expect(isTyping({ tagName: "BUTTON" } as unknown as EventTarget)).toBe(false);
    expect(isTyping(null)).toBe(false);
  });
});

describe("historyKey", () => {
  it("reads undo and redo as the engine does", () => {
    expect(historyKey(key({ key: "z", ctrlKey: true }))).toBe("undo");
    expect(historyKey(key({ key: "Z", metaKey: true, shiftKey: true }))).toBe("redo");
    expect(historyKey(key({ key: "y", ctrlKey: true }))).toBe("redo");
    expect(historyKey(key({ key: "z" }))).toBeNull();
    expect(historyKey(key({ key: "z", altKey: true, ctrlKey: true }))).toBeNull();
  });
});

describe("typing", () => {
  it("is a field or an editable element, and nothing else", () => {
    const at = (tagName: string, isContentEditable = false) =>
      ({ tagName, isContentEditable }) as unknown as EventTarget;
    expect(isTextField(at("INPUT"))).toBe(true);
    expect(isTextField(at("TEXTAREA"))).toBe(true);
    expect(isTextField(at("DIV", true))).toBe(true);
    expect(isTextField(at("DIV"))).toBe(false);
    expect(isTextField(null)).toBe(false);
  });
});

describe("an overlay's keys", () => {
  /**
   * A stand-in for the element holding the focus and the ancestors above it, each named
   * by the role it carries. `closest` answers the way the DOM does for a `role="…"`
   * selector — the element itself or the nearest ancestor that carries it — so a guard
   * that forgot `role="menu"` finds nothing here, as it would in a browser. There is no
   * DOM in this environment (`vite.config.ts` › `test.environment`), so this is a
   * stand-in for the query, not a CSS engine.
   */
  const focusedIn = (...chain: string[]): EventTarget => {
    const roles = chain.map((role) => ({ role }));
    return {
      closest: (selector: string) =>
        roles.find((node) => selector.includes(`role="${node.role}"`)) ?? null,
    } as unknown as EventTarget;
  };

  it("belongs to a dialog, the backdrop itself or anything inside it", () => {
    // The card is what a dialog focuses on open (`Dialog.tsx@1118751f:63-68`), and it is
    // a plain `div[tabindex="-1"]` with no role of its own — the walk is the only way to
    // reach the dialog around it.
    expect(insideOverlay(focusedIn("dialog"))).toBe(true);
    expect(insideOverlay(focusedIn("div", "dialog"))).toBe(true);
  });

  it("belongs to a menu too, which the style guard did not match", () => {
    // The canvas menu and the main menu are `role="menu"` (`DrawContextMenu.svelte`,
    // `DrawMainMenu.svelte`), and the guard on the style chords named only dialogs — so
    // `S` and `G` reached the board with a menu open.
    expect(insideOverlay(focusedIn("menu"))).toBe(true);
    expect(insideOverlay(focusedIn("menuitem", "menu"))).toBe(true);
  });

  it("belongs to nothing on the board itself", () => {
    // The editor container is `role="application"`; a key pressed there is the board's,
    // and must stay the board's.
    expect(insideOverlay(focusedIn("application"))).toBe(false);
    expect(insideOverlay(focusedIn("menuitem"))).toBe(false);
    expect(insideOverlay(focusedIn("button", "toolbar"))).toBe(false);
    expect(insideOverlay(null)).toBe(false);
  });

  it("belongs to a dialog, but to no menu, on the app chords", () => {
    // The app chords stop at a dialog — `Ctrl+/` opened the palette on top of the
    // shortcuts dialog, and `?` stacked a second one — but they must reach the main
    // menu, which prints `Ctrl+O`, `Ctrl+S`, `Ctrl+Shift+E` and `Alt+S` beside its own
    // items (`DrawMainMenu.svelte:193`, `:204`, `:215`, `:314`). So the two guards do
    // not ask the same question, and the narrower one is this.
    expect(insideDialog(focusedIn("dialog"))).toBe(true);
    expect(insideDialog(focusedIn("div", "dialog"))).toBe(true);
    expect(insideDialog(focusedIn("menu"))).toBe(false);
    expect(insideDialog(focusedIn("menuitem", "menu"))).toBe(false);
    expect(insideDialog(focusedIn("application"))).toBe(false);
    expect(insideDialog(null)).toBe(false);
  });
});

describe("a surface with keys of its own", () => {
  const within = (attribute: string | null): EventTarget =>
    ({
      closest: (selector: string) =>
        attribute !== null && selector === `[${attribute}]` ? {} : null,
    }) as unknown as EventTarget;

  it("keeps them off the board: S on a scene of the timeline is no stroke picker", () => {
    expect(insideOwnKeys(within("data-own-keys"))).toBe(true);
    expect(insideOwnKeys(within("data-viewport-ui"))).toBe(false);
    expect(insideOwnKeys(null)).toBe(false);
  });
});

describe("Alt+C, the room's chat", () => {
  const altC = {
    key: "ç",
    code: "KeyC",
    altKey: true,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
  };

  it("is Alt+C by its place, and leaves the chords beside it alone", () => {
    expect(appShortcut(altC, false)).toBe("chat");
    expect(appShortcut({ ...altC, shiftKey: true }, false)).toBe("copyAsPng");
    expect(appShortcut({ ...altC, ctrlKey: true }, false)).toBeNull();
    expect(appShortcut({ ...altC, metaKey: true }, false)).toBeNull();
    expect(appShortcut({ ...altC, altKey: false }, false)).toBeNull();
  });

  it("is typing in a field, and is not heard while presenting", () => {
    expect(appShortcut(altC, false, "field")).toBeNull();
    expect(appShortcut(altC, false, "textEditor")).toBeNull();
    expect(appShortcut(altC, true)).toBeNull();
  });
});

describe("the timeline's key", () => {
  const altB = {
    key: "∫",
    code: "KeyB",
    altKey: true,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
  };

  it("is Alt+B by its place on the keyboard, whatever a Mac types with it", () => {
    expect(appShortcut(altB, false)).toBe("band");
    expect(appShortcut({ ...altB, key: "b", code: "KeyN" }, false)).toBeNull();
    expect(appShortcut({ ...altB, ctrlKey: true }, false)).toBeNull();
    expect(appShortcut({ ...altB, metaKey: true }, false)).toBeNull();
    expect(appShortcut({ ...altB, shiftKey: true }, false)).toBeNull();
  });

  it("closes it from inside it, and is typing in a field", () => {
    expect(appShortcut(altB, false, "overlay")).toBe("band");
    expect(appShortcut(altB, false, "field")).toBeNull();
    expect(appShortcut(altB, false, "textEditor")).toBeNull();
  });

  it("is not heard while presenting, where there is no timeline", () => {
    expect(appShortcut(altB, true)).toBeNull();
  });
});
