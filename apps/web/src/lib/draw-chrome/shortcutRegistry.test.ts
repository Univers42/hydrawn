/**
 * Proof that every chord in `shortcutRegistry.ts` is real. Each chord is parsed into the
 * fields a real KeyboardEvent would carry (`parseChord`, below) and run through the
 * handler that actually owns it — the engine's `dispatchKeyDown` (mirroring
 * `engine/src/host/keys.test.ts`'s own `recording()` mock, imported through the alias
 * `apps/web/svelte.config.js` declares), or one of the chrome's own `styleShortcut` /
 * `presentKeyAction` / `appShortcut` / `switchKey` — then asserted to do what the
 * registry's label says. The last section proves the command palette's printed shortcut
 * never drifts from this same registry.
 */
import { describe, expect, it } from "vitest";
import {
  dispatchKeyDown,
  type KeyEngine,
  type KeyEvent,
  type KeySession,
} from "@osionos/draw-engine/host/keys";
import {
  SHORTCUT_REGISTRY,
  groupedShortcuts,
  shortcutCaps,
  shortcutFor,
  shortcutMatches,
  type ShortcutEntry,
} from "./shortcutRegistry.ts";
import { bandKey } from "./band.ts";
import { appShortcut, eraserKey, styleShortcut } from "./shortcuts.ts";
import { presentKeyAction } from "./presentation.ts";
import { switchKey } from "./shapeSwitch.ts";
import { buildCommands } from "./commandPalette.ts";
import { animateKey } from "./filmKeys.ts";
import { everythingSelected, paletteHost, wholeBoard } from "./paletteGhost.ts";

function entry(id: string): ShortcutEntry {
  const found = SHORTCUT_REGISTRY.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`shortcutRegistry.test: no entry "${id}"`);
  return found;
}

// --- a registry chord ("CtrlOrCmd+Shift+ArrowUp") as a real KeyboardEvent reports it ---

interface Chord {
  key: string;
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

function keyAndCode(token: string, shiftKey: boolean): { key: string; code: string } {
  if (token === "Space") return { key: " ", code: "Space" }; // the registry's readable stand-in
  if (/^[a-zA-Z]$/.test(token)) {
    const upper = token.toUpperCase();
    // A browser's `key` follows Shift for a letter (`keys.test.ts`'s own `z`/`Z` chords);
    // `code` is the physical key, which no modifier changes.
    return { key: shiftKey ? upper : upper.toLowerCase(), code: `Key${upper}` };
  }
  if (/^[0-9]$/.test(token)) return { key: token, code: `Digit${token}` };
  if (token === "[") return { key: token, code: "BracketLeft" };
  if (token === "]") return { key: token, code: "BracketRight" };
  if (token === "'") return { key: token, code: "Quote" };
  return { key: token, code: token };
}

function parseChord(chord: string): Chord {
  const parts = chord.split("+");
  const token = parts[parts.length - 1]!;
  const mods = parts.slice(0, -1);
  const shiftKey = mods.includes("Shift");
  return {
    ...keyAndCode(token, shiftKey),
    ctrlKey: mods.includes("CtrlOrCmd"),
    metaKey: false,
    altKey: mods.includes("Alt"),
    shiftKey,
  };
}

function keyEvent(chord: string): KeyEvent {
  return { ...parseChord(chord), repeat: false };
}

// --- the engine's own recording mock, mirrored from `engine/src/host/keys.test.ts` -----

function session(engine: KeyEngine, extras: Partial<KeySession> = {}): KeySession {
  return { engine, callbacks: {}, spaceHeld: false, ...extras };
}

function recording(
  selection: string[] = [],
  creatingFlowchart = false,
): { engine: KeyEngine; calls: string[] } {
  const calls: string[] = [];
  let locked = false;
  const engine = {
    flowchartCreate: (direction: string) => calls.push(`flowchartCreate:${direction}`),
    flowchartSetShape: (shape: string) => calls.push(`flowchartSetShape:${shape}`),
    flowchartCommit: () => calls.push("flowchartCommit"),
    flowchartCancel: () => calls.push("flowchartCancel"),
    isCreatingFlowchart: () => creatingFlowchart,
    flowchartNavigate: (direction: string) => {
      calls.push(`flowchartNavigate:${direction}`);
      return null;
    },
    flowchartNavigationEnd: () => calls.push("flowchartNavigationEnd"),
    cancelPointer: () => calls.push("cancelPointer"),
    deleteSelection: () => calls.push("deleteSelection"),
    getSelection: () => selection,
    nudgeSelection: (dx: number, dy: number) => calls.push(`nudge:${dx},${dy}`),
    nudgeStep: (shift: boolean) => (shift ? 5 : 1),
    redo: () => calls.push("redo"),
    undo: () => calls.push("undo"),
    selectAll: () => calls.push("selectAll"),
    duplicateSelection: () => calls.push("duplicateSelection"),
    ungroupSelection: () => calls.push("ungroupSelection"),
    groupSelection: () => calls.push("groupSelection"),
    toggleGroupSelection: () => calls.push("toggleGroupSelection"),
    toggleLockSelection: () => calls.push("toggleLockSelection"),
    reorderSelection: (mode: string) => calls.push(`reorder:${mode}`),
    alignSelection: (mode: string) => calls.push(`align:${mode}`),
    canAlign: () => selection.length > 1,
    zoomIn: () => calls.push("zoomIn"),
    zoomOut: () => calls.push("zoomOut"),
    zoomReset: () => calls.push("zoomReset"),
    copySelection: () => {
      calls.push("copySelection");
      return null;
    },
    cutSelection: () => {
      calls.push("cutSelection");
      return null;
    },
    zoomToFit: () => calls.push("zoomToFit"),
    zoomToFitSelectionInViewport: () => calls.push("zoomToFitSelectionInViewport"),
    zoomToFitSelection: () => calls.push("zoomToFitSelection"),
    pageBy: (x: number, y: number) => calls.push(`pageBy:${x},${y}`),
    editSelectedText: () => {
      calls.push("editSelectedText");
      return false;
    },
    flipSelection: (axis: string) => calls.push(`flip:${axis}`),
    setToolLocked: (next: boolean) => {
      locked = next;
      calls.push(`setToolLocked:${next}`);
    },
    getToolLocked: () => locked,
    setTool: (tool: string) => calls.push(`setTool:${tool}`),
    activateTool: (tool: string) => calls.push(`activateTool:${tool}`),
    linearInProgress: () => false,
    finishLinear: () => calls.push("finishLinear"),
  } as unknown as KeyEngine;
  return { engine, calls };
}

describe("registry integrity", () => {
  it("names every chord once", () => {
    const ids = SHORTCUT_REGISTRY.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("groups every entry exactly once, section-first-seen order", () => {
    const groups = groupedShortcuts();
    const total = groups.reduce((sum, group) => sum + group.entries.length, 0);
    expect(total).toBe(SHORTCUT_REGISTRY.length);
    expect(new Set(groups.map((g) => g.section)).size).toBe(groups.length);
  });

  it("binds Alt+Z once, and no other entry claims the key", () => {
    const claiming = SHORTCUT_REGISTRY.filter((e) => e.chords.includes("Alt+Z"));
    expect(claiming.map((e) => e.id)).toEqual(["view.zenMode"]);
  });

  it("wires Alt+Z the way a browser reports it, so the proof below is the real chord", () => {
    // The literal in `zen.test.ts`, tied to this file's own parser — one chord, one
    // description of it, or the two files drift into testing different keys.
    expect(parseChord(entry("view.zenMode").chords[0]!)).toEqual({
      key: "z",
      code: "KeyZ",
      ctrlKey: false,
      metaKey: false,
      altKey: true,
      shiftKey: false,
    });
  });

  it("leaves Alt+Z to the chrome: no other handler in the app answers it", () => {
    // Shadowing is the failure that hides itself — the chord is printed, the registry entry
    // is proven, and the key silently does something else. So the engine and each of the
    // chrome's own handlers are asked directly, and every one of them must decline.
    const chord = entry("view.zenMode").chords[0]!;
    const parsed = parseChord(chord);

    const { engine, calls } = recording();
    expect(dispatchKeyDown(session(engine), keyEvent(chord))).toBe("pass");
    expect(calls).toEqual([]);

    expect(
      styleShortcut(parsed, { selected: 1, tool: "select", strokeRow: true, backgroundRow: true }),
    ).toBeNull();
    expect(switchKey(parsed, { open: false, switchable: true, onBoard: true })).toBeNull();
    expect(presentKeyAction(parsed.key)).toBeNull();
  });
});

describe("tool chords activate the right tool", () => {
  const NOT_A_TOOL = new Set([
    "tool.lockActive",
    "tool.editText",
    "tool.shapeSwitch",
    "tool.eraserKind",
    "tool.eraserSize",
  ]);
  const toolEntries = SHORTCUT_REGISTRY.filter(
    (e) => e.id.startsWith("tool.") && !NOT_A_TOOL.has(e.id),
  );

  for (const { id, chords, label } of toolEntries) {
    const tool = id.slice("tool.".length);
    for (const chord of chords) {
      it(`${chord} activates ${tool} (${label})`, () => {
        const { engine, calls } = recording();
        expect(dispatchKeyDown(session(engine), keyEvent(chord))).toBe("prevent");
        expect(calls).toEqual([`activateTool:${tool}`]);
      });
    }
  }
});

describe("tool lock, edit text, and the shape switch", () => {
  it("Q toggles the tool lock", () => {
    const { engine, calls } = recording();
    expect(dispatchKeyDown(session(engine), keyEvent(entry("tool.lockActive").chords[0]!))).toBe(
      "prevent",
    );
    expect(calls).toEqual(["setToolLocked:true"]);
  });

  it("Enter edits the selected text", () => {
    const { engine, calls } = recording();
    expect(dispatchKeyDown(session(engine), keyEvent(entry("tool.editText").chords[0]!))).toBe(
      "pass", // the mock's `editSelectedText` returns false, same as `keys.test.ts`'s own
    );
    expect(calls).toEqual(["editSelectedText"]);
  });

  it("Enter and Shift+Enter begin the next piece where there is nothing to edit", () => {
    const asked: boolean[] = [];
    const callbacks = { onNextPiece: (afterPause: boolean) => asked.push(afterPause) > 0 };
    for (const id of ["editor.nextPiece", "editor.nextPieceAfterPause"]) {
      const { engine } = recording();
      const chord = keyEvent(entry(id).chords[0]!);
      expect(dispatchKeyDown(session(engine, { callbacks }), chord), id).toBe("prevent");
    }
    expect(asked).toEqual([false, true]);
    // With a shape selected Enter is its label's, as `tool.editText` says.
    const { engine, calls } = recording(["shape"]);
    dispatchKeyDown(session(engine, { callbacks }), keyEvent(entry("tool.editText").chords[0]!));
    expect(calls).toEqual(["editSelectedText"]);
    expect(asked).toHaveLength(2);
  });

  it("Tab opens the switch, Shift+Tab steps it back once open (`toolBar.convertElementType`)", () => {
    const [tab, shiftTab] = entry("tool.shapeSwitch").chords;
    expect(switchKey(parseChord(tab!), { open: false, switchable: true, onBoard: true })).toBe(
      "open",
    );
    expect(switchKey(parseChord(shiftTab!), { open: true, switchable: true, onBoard: true })).toBe(
      "back",
    );
  });
});

describe("the eraser's own chords (owned by the chrome, ahead of the engine)", () => {
  const key = (chord: string, repeat = false) => ({ ...parseChord(chord), repeat });
  const eraser = { tool: "eraser", selected: 0, onBoard: true };

  it("Shift+E takes the eraser, then its next kind, and held down no more than one", () => {
    const [chord] = entry("tool.eraserKind").chords;
    expect(eraserKey(key(chord!), { ...eraser, tool: "freedraw" })).toBe("take");
    expect(eraserKey(key(chord!), eraser)).toBe("nextKind");
    expect(eraserKey(key(chord!, true), eraser), "taken, and nothing done").toBe("nothing");
  });

  it("↑ and ↓ are its size, the eraser in hand and nothing selected", () => {
    const [up, down] = entry("tool.eraserSize").chords;
    expect(eraserKey(key(up!), eraser)).toBe("bigger");
    expect(eraserKey(key(down!), eraser)).toBe("smaller");
    expect(eraserKey(key(up!), { ...eraser, tool: "select" }), "another tool's").toBeNull();
    expect(eraserKey(key(up!), { ...eraser, selected: 1 }), "they move it").toBeNull();
  });

  it("leaves E alone, a chord, and every key pressed off the board", () => {
    expect(eraserKey(key("E"), eraser)).toBeNull();
    expect(eraserKey(key("CtrlOrCmd+Shift+E"), eraser), "Export").toBeNull();
    expect(eraserKey(key("CtrlOrCmd+ArrowUp"), eraser), "a flowchart").toBeNull();
    expect(eraserKey(key("Shift+E"), { ...eraser, onBoard: false })).toBeNull();
    expect(eraserKey(key("ArrowDown"), { ...eraser, onBoard: false })).toBeNull();
  });
});

describe("view zoom and paging chords", () => {
  it("Ctrl/Cmd+=, +-, +0 zoom in, out, and reset", () => {
    const cases: [string, string][] = [
      ["view.zoomIn", "zoomIn"],
      ["view.zoomOut", "zoomOut"],
      ["view.zoomReset", "zoomReset"],
    ];
    for (const [id, call] of cases) {
      const { engine, calls } = recording();
      expect(dispatchKeyDown(session(engine), keyEvent(entry(id).chords[0]!))).toBe("prevent");
      expect(calls).toEqual([call]);
    }
  });

  it("Shift+1/2/3 fit everything, fit the selection in-viewport, and fit the selection", () => {
    const cases: [string, string][] = [
      ["view.zoomToFit", "zoomToFit"],
      ["view.zoomToFitSelectionInViewport", "zoomToFitSelectionInViewport"],
      ["view.zoomToFitSelection", "zoomToFitSelection"],
    ];
    for (const [id, call] of cases) {
      const { engine, calls } = recording();
      expect(dispatchKeyDown(session(engine), keyEvent(entry(id).chords[0]!))).toBe("prevent");
      expect(calls).toEqual([call]);
    }
  });

  it("Page Up/Down page the board, Shift+Page Up/Down page sideways", () => {
    const cases: [string, string][] = [
      ["PageUp", "pageBy:0,-1"],
      ["PageDown", "pageBy:0,1"],
      ["Shift+PageUp", "pageBy:-1,0"],
      ["Shift+PageDown", "pageBy:1,0"],
    ];
    expect(entry("view.movePageUpDown").chords).toEqual(["PageUp", "PageDown"]);
    expect(entry("view.movePageLeftRight").chords).toEqual(["Shift+PageUp", "Shift+PageDown"]);
    for (const [chord, call] of cases) {
      const { engine, calls } = recording();
      expect(dispatchKeyDown(session(engine), keyEvent(chord))).toBe("prevent");
      expect(calls).toEqual([call]);
    }
  });
});

describe("editor chords", () => {
  it("Delete and Backspace both delete the selection", () => {
    for (const chord of entry("editor.delete").chords) {
      const { engine, calls } = recording();
      expect(dispatchKeyDown(session(engine), keyEvent(chord))).toBe("prevent");
      expect(calls).toEqual(["deleteSelection"]);
    }
  });

  it("Ctrl/Cmd+X cuts, +C copies, +A selects all, +D duplicates", () => {
    const cases: [string, string][] = [
      ["editor.cut", "cutSelection"],
      ["editor.copy", "copySelection"],
      ["editor.selectAll", "selectAll"],
      ["editor.duplicate", "duplicateSelection"],
    ];
    for (const [id, call] of cases) {
      const { engine, calls } = recording();
      expect(dispatchKeyDown(session(engine), keyEvent(entry(id).chords[0]!))).toBe("prevent");
      expect(calls).toEqual([call]);
    }
  });

  it("the four z-order chords reorder the selection", () => {
    const REORDER: Record<string, string> = {
      "editor.sendToBack": "back",
      "editor.bringToFront": "front",
      "editor.sendBackward": "backward",
      "editor.bringForward": "forward",
    };
    for (const [id, mode] of Object.entries(REORDER)) {
      for (const chord of entry(id).chords) {
        const { engine, calls } = recording();
        expect(dispatchKeyDown(session(engine), keyEvent(chord))).toBe("prevent");
        expect(calls).toEqual([`reorder:${mode}`]);
      }
    }
  });

  it("the four align chords align a multi-element selection to that edge", () => {
    const EDGE: Record<string, string> = {
      "editor.alignTop": "top",
      "editor.alignBottom": "bottom",
      "editor.alignLeft": "left",
      "editor.alignRight": "right",
    };
    for (const [id, edgeName] of Object.entries(EDGE)) {
      const { engine, calls } = recording(["a", "b"]);
      expect(dispatchKeyDown(session(engine), keyEvent(entry(id).chords[0]!))).toBe("prevent");
      expect(calls).toEqual([`align:${edgeName}`]);
    }
  });

  it("leaves an align chord alone with nothing to align (`alignActionsPredicate`)", () => {
    const { engine, calls } = recording(["one"]);
    expect(dispatchKeyDown(session(engine), keyEvent(entry("editor.alignTop").chords[0]!))).toBe(
      "pass",
    );
    expect(calls).toEqual([]);
  });

  it("Ctrl/Cmd+Shift+L locks/unlocks a selection", () => {
    const { engine, calls } = recording(["id"]);
    expect(dispatchKeyDown(session(engine), keyEvent(entry("editor.toggleLock").chords[0]!))).toBe(
      "prevent",
    );
    expect(calls).toEqual(["toggleLockSelection"]);
  });

  it("Ctrl/Cmd+Z undoes, both redo chords redo", () => {
    const undo = recording();
    expect(dispatchKeyDown(session(undo.engine), keyEvent(entry("editor.undo").chords[0]!))).toBe(
      "prevent",
    );
    expect(undo.calls).toEqual(["undo"]);

    for (const chord of entry("editor.redo").chords) {
      const { engine, calls } = recording();
      expect(dispatchKeyDown(session(engine), keyEvent(chord))).toBe("prevent");
      expect(calls).toEqual(["redo"]);
    }
  });

  it("Ctrl/Cmd+G toggles grouping (this app's own divergence, documented in `keys.ts`), +Shift+G ungroups", () => {
    const group = recording();
    expect(dispatchKeyDown(session(group.engine), keyEvent(entry("editor.group").chords[0]!))).toBe(
      "prevent",
    );
    expect(group.calls).toEqual(["toggleGroupSelection"]);

    const ungroup = recording();
    expect(
      dispatchKeyDown(session(ungroup.engine), keyEvent(entry("editor.ungroup").chords[0]!)),
    ).toBe("prevent");
    expect(ungroup.calls).toEqual(["ungroupSelection"]);
  });

  it("the arrow keys move the selection 1px, 5px with Shift", () => {
    const plain = recording(["id"]);
    for (const chord of entry("editor.moveSelection").chords) {
      dispatchKeyDown(session(plain.engine), keyEvent(chord));
    }
    expect(plain.calls).toEqual(["nudge:0,-1", "nudge:0,1", "nudge:-1,0", "nudge:1,0"]);

    const shifted = recording(["id"]);
    dispatchKeyDown(session(shifted.engine), { ...keyEvent("ArrowUp"), shiftKey: true });
    expect(shifted.calls).toEqual(["nudge:0,-5"]);
  });

  it("Shift+H flips horizontal, Shift+V flips vertical, with a selection", () => {
    const h = recording(["id"]);
    expect(
      dispatchKeyDown(session(h.engine), keyEvent(entry("editor.flipHorizontal").chords[0]!)),
    ).toBe("prevent");
    expect(h.calls).toEqual(["flip:horizontal"]);

    const v = recording(["id"]);
    expect(
      dispatchKeyDown(session(v.engine), keyEvent(entry("editor.flipVertical").chords[0]!)),
    ).toBe("prevent");
    expect(v.calls).toEqual(["flip:vertical"]);
  });
});

describe("flowchart chords", () => {
  it("Ctrl/Cmd+Arrow grows the flowchart in that direction", () => {
    for (const chord of entry("flowchart.create").chords) {
      const { engine, calls } = recording();
      expect(dispatchKeyDown(session(engine), keyEvent(chord))).toBe("prevent");
      expect(calls[0]).toMatch(/^flowchartCreate:(up|down|left|right)$/);
    }
  });

  it("Alt+Arrow navigates it, with one element selected", () => {
    for (const chord of entry("flowchart.navigate").chords) {
      const { engine, calls } = recording(["id"]);
      expect(dispatchKeyDown(session(engine), keyEvent(chord))).toBe("prevent");
      expect(calls[0]).toMatch(/^flowchartNavigate:(up|down|left|right)$/);
    }
  });

  it("Ctrl/Cmd+1/2/3 pick rectangle/diamond/ellipse, only while creating one", () => {
    const shapes = ["rectangle", "diamond", "ellipse"];
    entry("flowchart.shape").chords.forEach((chord, i) => {
      const { engine, calls } = recording([], true);
      expect(dispatchKeyDown(session(engine), keyEvent(chord))).toBe("prevent");
      expect(calls).toEqual([`flowchartSetShape:${shapes[i]}`]);
    });

    const idle = recording([], false);
    expect(
      dispatchKeyDown(session(idle.engine), keyEvent(entry("flowchart.shape").chords[0]!)),
    ).toBe("pass");
    expect(idle.calls).toEqual([]);
  });
});

describe("style chords (owned by the chrome, ahead of the engine)", () => {
  const selection = {
    selected: 1,
    tool: "select",
    strokeRow: true,
    backgroundRow: true,
    fontRow: true,
  };

  it("Ctrl/Cmd+Alt+C copies styles, +Alt+V pastes them", () => {
    expect(styleShortcut(parseChord(entry("editor.copyStyles").chords[0]!), selection)).toBe(
      "copyStyles",
    );
    expect(styleShortcut(parseChord(entry("editor.pasteStyles").chords[0]!), selection)).toBe(
      "pasteStyles",
    );
  });

  it("S opens the stroke picker, G the background picker, with a selection", () => {
    expect(styleShortcut(parseChord(entry("editor.showStroke").chords[0]!), selection)).toBe(
      "strokePicker",
    );
    expect(styleShortcut(parseChord(entry("editor.showBackground").chords[0]!), selection)).toBe(
      "backgroundPicker",
    );
  });

  it("Shift+F opens the font picker, where the font row shows", () => {
    expect(styleShortcut(parseChord(entry("editor.showFonts").chords[0]!), selection)).toBe(
      "fontPicker",
    );
  });

  it("Shift+S picks the line colour off the board, I and Shift+G the fill, with any tool", () => {
    // As the oracle's (`App.tsx@1118751f:5961-5971`): the pen held and nothing selected is
    // the case it is for, and there S and G alone say nothing.
    for (const context of [
      selection,
      { ...selection, selected: 0, tool: "freedraw" },
      { ...selection, selected: 0, tool: "select" },
    ]) {
      for (const chord of entry("editor.pickStroke").chords) {
        expect(styleShortcut(parseChord(chord), context), chord).toBe("pickStroke");
      }
      for (const chord of entry("editor.pickBackground").chords) {
        // A bare letter is typed small.
        const typed = parseChord(chord);
        expect(
          styleShortcut(
            typed.shiftKey ? typed : { ...typed, key: typed.key.toLowerCase() },
            context,
          ),
          chord,
        ).toBe("pickBackground");
      }
    }
    const shiftS = parseChord("Shift+S");
    for (const target of ["field", "textEditor", "overlay"] as const) {
      expect(styleShortcut(shiftS, { ...selection, target }), target).toBeNull();
    }
    // Snap to objects is Alt+S and stays it, with Shift too.
    expect(styleShortcut({ ...shiftS, altKey: true }, selection)).toBeNull();
  });

  it("Alt+T shows or hides the tracing pictures, and is nobody's with none", () => {
    const chord = parseChord(entry("view.tracing").chords[0]!);
    const pen = { ...selection, selected: 0, tool: "freedraw" };
    expect(styleShortcut(chord, { ...pen, tracing: true })).toBe("toggleTracing");
    // What a Mac types with it.
    expect(styleShortcut({ ...chord, key: "†" }, { ...pen, tracing: true })).toBe("toggleTracing");
    expect(styleShortcut(chord, { ...pen, tracing: false })).toBeNull();
    expect(styleShortcut(chord, { ...pen, tracing: true, target: "field" })).toBeNull();
    // The letter alone is the text tool's.
    expect(styleShortcut({ ...chord, altKey: false }, { ...pen, tracing: true })).toBeNull();
    // And the engine makes nothing of the chord, so none of its own is taken.
    const { engine, calls } = recording([], false);
    expect(dispatchKeyDown(session(engine), keyEvent("Alt+T"))).toBe("pass");
    expect(calls).toEqual([]);
  });

  it("Ctrl/Cmd+Shift+< steps the font size down, +Shift+> steps it up", () => {
    expect(styleShortcut(parseChord(entry("editor.decreaseFontSize").chords[0]!), selection)).toBe(
      "fontSizeDown",
    );
    expect(styleShortcut(parseChord(entry("editor.increaseFontSize").chords[0]!), selection)).toBe(
      "fontSizeUp",
    );
  });
});

/** The context `styleShortcut` wants: a selection, with both rows present. */
const ON_THE_BOARD = {
  selected: 1,
  tool: "select",
  strokeRow: true,
  backgroundRow: true,
};

describe("app chords (owned by the chrome)", () => {
  it("Alt+S toggles snap", () => {
    expect(appShortcut(parseChord(entry("view.snap").chords[0]!), false)).toBe("snap");
  });

  it("Ctrl/Cmd+' toggles the grid", () => {
    expect(appShortcut(parseChord(entry("view.grid").chords[0]!), false)).toBe("grid");
  });

  it("both command-palette chords open it", () => {
    for (const chord of entry("view.commandPalette").chords) {
      expect(appShortcut(parseChord(chord), false)).toBe("palette");
    }
  });

  it("Ctrl/Cmd+Alt+P presents, unless already presenting", () => {
    const chord = entry("presentation.enter").chords[0]!;
    expect(appShortcut(parseChord(chord), false)).toBe("present");
    expect(appShortcut(parseChord(chord), true)).toBeNull();
  });

  it("Alt+Z toggles zen mode", () => {
    const chord = entry("view.zenMode").chords[0]!;
    expect(chord).toBe("Alt+Z");
    expect(appShortcut(parseChord(chord), false)).toBe("zen");
  });

  it("Alt+Shift+C copies as PNG, and only that", () => {
    // The oracle's own chord, for the raster alone: `keyTest: (event) => event.code ===
    // CODES.C && event.altKey && event.shiftKey` (`actionClipboard.tsx@1118751f:250`).
    // `actionCopyAsSvg` has **no** `keyTest` at all (`:124-190` ends at `keywords`), so the
    // vector is a menu entry and not a chord — and that asymmetry is the oracle's, so the
    // registry carries one entry here rather than two.
    const chord = entry("editor.copyAsPng").chords[0]!;
    expect(chord).toBe("Alt+Shift+C");
    expect(appShortcut(parseChord(chord), false)).toBe("copyAsPng");
  });

  it("binds Alt+Shift+C once, and no other entry claims the key", () => {
    const claiming = SHORTCUT_REGISTRY.filter((e) => e.chords.includes("Alt+Shift+C"));
    expect(claiming.map((e) => e.id)).toEqual(["editor.copyAsPng"]);
  });

  it("leaves Ctrl/Cmd+Alt+C to copy styles, which the oracle also keeps there", () => {
    // `actionStyles.ts@1118751f:78-79` is `CTRL_OR_CMD && altKey && code === C`. The oracle
    // gives that chord **no shift test** and the copy-as-PNG test **no Ctrl/Cmd test**, so
    // on Ctrl+Alt+Shift+C both `keyTest`s match — and `handleKeyDown` then refuses to
    // choose: `if (data.length !== 1) { … return false }` with a
    // "Canceling as multiple actions match this shortcut" warning
    // (`actions/manager.tsx@1118751f:114-119`). The oracle's own answer to the four-key
    // chord is *nothing at all*.
    //
    // Ours has to pick one, because `appShortcut` is a first-match chain rather than a
    // filter. Copy styles wins, on the same `mod` guard zen mode and snap already use
    // (`shortcuts.ts`): the chord with the modifier nobody asked for is not taken. That is
    // a divergence from a no-op, and it is the smallest one available — reproducing "nothing
    // happens" would mean a chord that is printed and does nothing, which this file's own
    // `view.zenMode` comment calls worse than printing nothing.
    // Ctrl held as well: the four-key press, which is the only one both `keyTest`s can
    // match. `parseChord` reads the registry's own chord, so Ctrl is added here rather
    // than written as a second literal.
    const four = { ...parseChord(entry("editor.copyAsPng").chords[0]!), ctrlKey: true };
    expect(appShortcut(four, false), "the app chord must not take it").toBeNull();
    expect(styleShortcut(four, ON_THE_BOARD)).toBe("copyStyles");
    // And the three-key press is still the copy, with Ctrl absent.
    const three = parseChord(entry("editor.copyAsPng").chords[0]!);
    expect(appShortcut(three, false)).toBe("copyAsPng");
    expect(styleShortcut(three, ON_THE_BOARD)).toBeNull();
  });

  it("declines the copy chord wherever a field is holding the focus", () => {
    const chord = entry("editor.copyAsPng").chords[0]!;
    for (const target of ["textEditor", "field"] as const) {
      expect(appShortcut(parseChord(chord), false, target), target).toBeNull();
    }
  });

  it("Alt+Z is declined wherever a field is holding the focus", () => {
    // The oracle's own guard: `App.tsx@1118751f:5516` wraps its key dispatch in
    // `if (!isInputLike(event.target))`, so no chord fires while a field has the focus.
    // `zen.ts` holds the inventory; this holds the trap shut.
    const chord = entry("view.zenMode").chords[0]!;
    for (const target of ["textEditor", "field"] as const) {
      expect(appShortcut(parseChord(chord), false, target), target).toBeNull();
    }
  });

  it("Alt+Z does not toggle while presenting, where the way out of it is hidden", () => {
    // `!presenting`, as the present chord above carries. Presenting hides the exit button
    // and the palette, so a flag set from in there is on with nothing to clear it.
    const chord = entry("view.zenMode").chords[0]!;
    expect(appShortcut(parseChord(chord), true)).toBeNull();
  });

  it("Alt+Z is still reachable from inside a menu, which prints its own chords", () => {
    // The regression this registry's guard caused when the zen chord brought a `KeyTarget`
    // along: `overlay` covers `[role="menu"]`, and the main menu prints `Alt+S` and
    // `Ctrl+Alt+P` beside its items. The two chords below are the ones it took with it.
    const chord = entry("view.zenMode").chords[0]!;
    expect(appShortcut(parseChord(chord), false, "overlay")).toBe("zen");

    const snap = entry("view.snap").chords[0]!;
    const present = entry("presentation.enter").chords[0]!;
    expect(appShortcut(parseChord(snap), false, "overlay"), "Alt+S from the main menu").toBe(
      "snap",
    );
    expect(
      appShortcut(parseChord(present), false, "overlay"),
      "Ctrl+Alt+P from the main menu",
    ).toBe("present");
  });
});

describe("the keys for a film", () => {
  const PRESSED: readonly (readonly [string, string])[] = [
    ["video.playScene", "playScene"],
    ["video.playVideo", "playVideo"],
    ["video.sceneBefore", "sceneBefore"],
    ["video.sceneNext", "sceneNext"],
    ["video.turnScene", "turnScene"],
  ];

  for (const [id, verdict] of PRESSED) {
    it(`${id} is the app's, and nobody else's`, () => {
      const chord = entry(id).chords[0]!;
      expect(appShortcut(parseChord(chord), false)).toBe(verdict);
      // The engine leaves it alone: Page Up by itself is the engine's, and moves the view.
      const { engine, calls } = recording(["a"]);
      expect(dispatchKeyDown(session(engine), keyEvent(chord))).toBe("pass");
      expect(calls).toEqual([]);
      // While something is presented every key is the presentation's.
      expect(appShortcut(parseChord(chord), true)).toBeNull();
      expect(appShortcut(parseChord(chord), false, "field"), "typed into a text").toBeNull();
    });
  }

  it("reads P by its place, since a Mac's Option types a sign", () => {
    const mac = { ...parseChord("Alt+P"), key: "π" };
    expect(appShortcut(mac, false)).toBe("playScene");
    expect(appShortcut({ ...mac, key: "∏", shiftKey: true }, false)).toBe("playVideo");
    // Present keeps its own chord.
    expect(appShortcut({ ...mac, ctrlKey: true }, false)).toBe("present");
  });

  it("reads R by its place too, and leaves R and Shift+Alt+R alone", () => {
    const mac = { ...parseChord("Alt+R"), key: "®" };
    expect(appShortcut(mac, false)).toBe("turnScene");
    expect(appShortcut({ ...mac, altKey: false, key: "r" }, false)).toBeNull();
    expect(appShortcut({ ...mac, shiftKey: true }, false)).toBeNull();
  });

  it("M goes to how a thing appears, then to how it moves, and is no tool's key", () => {
    const m = parseChord(entry("video.animate").chords[0]!);
    expect(animateKey(m, { onBoard: true, row: null })).toBe("appears");
    expect(animateKey(m, { onBoard: false, row: "enter" })).toBe("moves");
    const { engine, calls } = recording([]);
    expect(dispatchKeyDown(session(engine), keyEvent("M"))).toBe("pass");
    expect(calls).toEqual([]);
  });

  it("has a section of its own in the list", () => {
    const sections = groupedShortcuts().map((group) => group.section);
    expect(sections).toContain("Video");
    expect(shortcutFor("video.playScene", true)).toBe("⌥P");
    expect(shortcutFor("video.sceneNext", false)).toBe("Alt+Page Down");
  });
});

describe("Space while a film is on", () => {
  it("pauses it and goes on, and is Next where there is none", () => {
    const [space] = entry("video.pause").chords;
    const { key } = parseChord(space!);
    for (const film of ["playing", "paused"] as const) {
      expect(presentKeyAction(key, film)).toBe("pause");
    }
    const byHand = entry("presentation.nextSpace");
    expect(byHand.chords).toEqual([space]);
    expect(presentKeyAction(key)).toBe("next");
    // The row of Next does not promise it of Space too.
    expect(entry("presentation.next").chords).not.toContain(space);
    const found = SHORTCUT_REGISTRY.filter((each) => shortcutMatches(each, "pause"));
    // The other pause is one between two pieces of a scene.
    expect(found.map((each) => each.id)).toEqual(["editor.nextPieceAfterPause", "video.pause"]);
  });
});

describe("the chat's chord", () => {
  it("Alt+C goes to the room's chat, and no other handler in the app answers it", () => {
    const { chords } = entry("view.chat");
    expect(chords).toEqual(["Alt+C"]);
    const parsed = parseChord(chords[0]!);
    expect(appShortcut(parsed, false)).toBe("chat");

    const { engine, calls } = recording();
    expect(dispatchKeyDown(session(engine), keyEvent(chords[0]!))).toBe("pass");
    expect(calls).toEqual([]);
    expect(
      styleShortcut(parsed, {
        selected: 1,
        tool: "select",
        strokeRow: true,
        backgroundRow: true,
        fontRow: true,
        tracing: true,
      }),
    ).toBeNull();
    expect(switchKey(parsed, { open: false, switchable: true, onBoard: true })).toBeNull();
    const taken = SHORTCUT_REGISTRY.filter((each) => each.chords.includes("Alt+C"));
    expect(taken.map((each) => each.id)).toEqual(["view.chat"]);
  });
});

describe("the timeline's chords", () => {
  const inBand = (chord: string) => ({ ...parseChord(chord), repeat: false });

  it("Alt+B shows and hides it, and no other handler in the app answers it", () => {
    const { chords } = entry("band.toggle");
    expect(chords).toEqual(["Alt+B"]);
    const parsed = parseChord(chords[0]!);
    expect(appShortcut(parsed, false)).toBe("band");

    const { engine, calls } = recording();
    expect(dispatchKeyDown(session(engine), keyEvent(chords[0]!))).toBe("pass");
    expect(calls).toEqual([]);
    expect(
      styleShortcut(parsed, {
        selected: 1,
        tool: "select",
        strokeRow: true,
        backgroundRow: true,
        fontRow: true,
        tracing: true,
      }),
    ).toBeNull();
    expect(switchKey(parsed, { open: false, switchable: true, onBoard: true })).toBeNull();
    // Presenting, B blanks the screen whatever is held with it, and this is not asked.
    expect(appShortcut(parsed, true)).toBeNull();
  });

  it("Alt+← and Alt+→ move the scene one place, on a scene of it", () => {
    const { chords } = entry("band.move");
    expect(chords.map((chord) => bandKey(inBand(chord), "block"))).toEqual([
      { act: "move", by: -1 },
      { act: "move", by: 1 },
    ]);
  });

  it("Shift+← and Shift+→ make the scene shorter and longer, on a scene of it", () => {
    const { chords } = entry("band.length");
    expect(chords.map((chord) => bandKey(inBand(chord), "block"))).toEqual([
      { act: "length", byMs: -500 },
      { act: "length", byMs: 500 },
    ]);
  });
});

describe("presentation stepping chords", () => {
  it("every 'next' chord steps forward", () => {
    for (const chord of entry("presentation.next").chords) {
      expect(presentKeyAction(parseChord(chord).key)).toBe("next");
    }
  });

  it("every 'prev' chord steps back", () => {
    for (const chord of entry("presentation.prev").chords) {
      expect(presentKeyAction(parseChord(chord).key)).toBe("prev");
    }
  });

  it("Home and End jump to the first and last slide", () => {
    const [home, end] = entry("presentation.firstLast").chords;
    expect(presentKeyAction(parseChord(home!).key)).toBe("home");
    expect(presentKeyAction(parseChord(end!).key)).toBe("end");
  });

  it("B and . blank the screen black, W and , white", () => {
    for (const chord of entry("presentation.black").chords) {
      expect(presentKeyAction(parseChord(chord).key), chord).toBe("black");
    }
    for (const chord of entry("presentation.white").chords) {
      expect(presentKeyAction(parseChord(chord).key), chord).toBe("white");
    }
  });

  it("Escape exits", () => {
    expect(presentKeyAction(parseChord(entry("presentation.exit").chords[0]!).key)).toBe("exit");
  });
});

describe("the command palette prints this registry's own text", () => {
  // Everything selected and every panel row shown, so every element command is printed.
  const host = paletteHost({
    selection: everythingSelected,
    more: wholeBoard(),
    toggleTracing: () => {},
    nextPiece: () => {},
    openRemote: null,
    toggleBand: () => {},
  });
  const commands = buildCommands(host);

  it("picking a colour and hiding the tracing pictures print their own keys", () => {
    const printed = (id: string): string | undefined => commands.find((c) => c.id === id)?.shortcut;
    expect(printed("board:pick:stroke")).toBe(shortcutFor("editor.pickStroke"));
    expect(printed("board:pick:background")).toBe(shortcutFor("editor.pickBackground"));
    expect(printed("view:tracing")).toBe(shortcutFor("view.tracing"));
    // And no command to hide what there is none of.
    const none = buildCommands({ ...host, toggleTracing: null });
    expect(none.some((c) => c.id === "view:tracing")).toBe(false);
  });

  it("every element and editor command with a registry entry prints that entry's text", () => {
    const printed = commands.filter((c) => /^(element|editor):/.test(c.id));
    expect(printed.length).toBeGreaterThan(20);
    for (const command of printed) {
      const registryId = `editor.${command.id.split(":")[1]}`;
      if (SHORTCUT_REGISTRY.some((e) => e.id === registryId)) {
        expect(command.shortcut, command.id).toBe(shortcutFor(registryId));
      }
    }
  });

  it("never repeats a command id", () => {
    const ids = commands.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("every tool command with a registry entry prints that entry's text", () => {
    const toolCommands = commands.filter((c) => c.id.startsWith("tool:"));
    expect(toolCommands.length).toBeGreaterThan(0);
    for (const command of toolCommands) {
      const registryId = `tool.${command.id.slice("tool:".length)}`;
      if (SHORTCUT_REGISTRY.some((e) => e.id === registryId)) {
        expect(command.shortcut).toBe(shortcutFor(registryId));
      }
    }
  });

  const VIEW_AND_PRESENT_IDS: Record<string, string> = {
    "view:zoomIn": "view.zoomIn",
    "view:zoomOut": "view.zoomOut",
    "view:zoomReset": "view.zoomReset",
    "view:fit": "view.zoomToFit",
    "view:zoomToFitViewport": "view.zoomToFitSelectionInViewport",
    "view:zoomToSelection": "view.zoomToFitSelection",
    "view:grid": "view.grid",
    "view:snap": "view.snap",
    "view:zenMode": "view.zenMode",
    "view:present": "presentation.enter",
    "film:playScene": "video.playScene",
    "film:turnScene": "video.turnScene",
    "film:playVideo": "video.playVideo",
    "film:before": "video.sceneBefore",
    "film:next": "video.sceneNext",
    "view:band": "band.toggle",
    "go:chat": "view.chat",
  };

  for (const [commandId, registryId] of Object.entries(VIEW_AND_PRESENT_IDS)) {
    it(`${commandId}'s shortcut equals shortcutFor("${registryId}")`, () => {
      const command = commands.find((c) => c.id === commandId);
      expect(command?.shortcut).toBe(shortcutFor(registryId));
    });
  }
});

describe("the help dialog's key caps", () => {
  it("draws each key of a chord by itself, with the platform's modifiers", () => {
    expect(shortcutCaps("editor.delete", false)).toEqual([["Delete"], ["Backspace"]]);
    expect(shortcutCaps("editor.redo", true)[0]).toEqual(["⌘", "⇧", "Z"]);
    expect(shortcutCaps("editor.redo", false)[0]).toEqual(["Ctrl", "Shift", "Z"]);
  });

  it("says the same as the one-line label, key for key", () => {
    // Off a Mac the label is the caps joined by "+", and the chords by " or ": the dialog
    // and the palette cannot print two different chords for one entry.
    for (const entry of SHORTCUT_REGISTRY) {
      if (entry.chords.some((chord) => /Arrow|Escape/.test(chord))) continue;
      const fromCaps = shortcutCaps(entry.id, false)
        .map((keys) => keys.join("+"))
        .join(" or ");
      expect(fromCaps, entry.id).toBe(shortcutFor(entry.id, false));
    }
  });

  it("draws the arrow keys as arrows", () => {
    const arrows = SHORTCUT_REGISTRY.find((entry) => entry.chords.includes("ArrowUp"));
    expect(arrows, "no entry takes a bare ArrowUp").toBeDefined();
    expect(shortcutCaps(arrows!.id, false).flat()).toContain("↑");
    expect(shortcutCaps(arrows!.id, false).flat().join(" ")).not.toMatch(/Arrow/);
  });

  it("filters by what an entry is called, where it is filed and what is pressed", () => {
    const entry = SHORTCUT_REGISTRY.find((candidate) => candidate.id === "editor.delete")!;
    expect(shortcutMatches(entry, "")).toBe(true);
    expect(shortcutMatches(entry, "dele")).toBe(true);
    expect(shortcutMatches(entry, "backspace")).toBe(true);
    expect(shortcutMatches(entry, "editor delete")).toBe(true);
    expect(shortcutMatches(entry, "zoom")).toBe(false);
  });
});
