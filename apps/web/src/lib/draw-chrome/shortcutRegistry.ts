/**
 * The one list of keyboard shortcuts this app advertises. `DrawShortcutsDialog.svelte`
 * renders every entry, grouped by section; `commandPalette.ts` prints the same label for
 * any command whose shortcut lives here. One list, so the two cannot drift the way the
 * dialog's old hand-written copy did (hard-coded ⌘ off a Mac, no Shift+2/3, no Tab note).
 *
 * Sections and labels for "Tools" / "View" / "Editor" follow the oracle's own help dialog
 * (`HelpDialog.tsx@1118751f`, labels from `packages/excalidraw/locales/en.json`) for every
 * chord this app actually has. "Video", "Timeline", "Presentation" and "Flowchart" are ours: features or chords
 * the oracle does not have, kept out of the oracle-derived sections so the two are never
 * mixed under one label.
 *
 * `shortcutRegistry.test.ts` is the proof that every chord below is real: each one is run
 * through the real handler that owns it (the engine's key dispatch, or the chrome's own
 * `styleShortcut` / `presentKeyAction` / `appShortcut` / `bandKey`) and asserted to do what the label
 * says.
 */

import type { DrawTool } from "@osionos/draw-engine/types";
import { EYE_DROP_WORDS } from "./colors.ts";
import { toolDef, toolKeys } from "./tools.ts";
import { ERASER_WORDS } from "./eraserWords.ts";
import { BACK_WORDS } from "./backWords.ts";
import { FIND_WORDS } from "./findWords.ts";
import { KEY_WORDS } from "./keyWords.ts";
import { chordsHere } from "./layoutKeys.ts";
import { TRACE_WORDS } from "./traceWords.ts";
import { BAND_WORDS } from "./bandWords.ts";
import { CHAT_WORDS } from "../chat/words.ts";
import { PIECE_WORDS } from "./pieces.ts";
import { IS_MAC, shortcutLabel } from "./shortcuts.ts";

export type ShortcutSection =
  "Tools" | "View" | "Editor" | "Video" | "Timeline" | "Presentation" | "Flowchart";

/** What a section is headed with in the list: those of ours that have their words so far. */
export const sectionTitle = (section: ShortcutSection): string => {
  if (section === "Video") return FIND_WORDS.keys.section;
  return section === "Timeline" ? BAND_WORDS.title : section;
};

export interface ShortcutEntry {
  id: string;
  section: ShortcutSection;
  label: string;
  /** Chord syntax from `shortcuts.ts`'s `shortcutLabel` (`"CtrlOrCmd+Shift+Z"`), or a bare
   *  key (`"Enter"`, `"ArrowUp"`) for one that takes no modifier. Every chord a person can
   *  press to do the same thing — not just the one this app's own UI happens to print. */
  chords: string[];
}

/** A tool's own chords, from `tools.ts` — the toolbar's single source for what keys each
 *  tool answers to, so this registry never re-types one `tools.ts` could drift from. The
 *  letter comes first, as the bar prints it. */
function toolChords(tool: DrawTool): string[] {
  const def = toolDef(tool);
  if (!def) throw new Error(`shortcutRegistry: no ToolDef for "${tool}"`);
  return def.shift ? [`Shift+${def.hotkey}`] : toolKeys(def);
}

/**
 * Oracle tools this app also has, `toolBar.*` labels (`en.json`), in the oracle's order,
 * each with its letter and its digit as there (`HelpDialog.tsx@1118751f`'s
 * `shortcuts={[KEYS.V, KEYS["1"]]}` and the rest of the shape row).
 */
const ORACLE_TOOLS: readonly { tool: DrawTool; label: string }[] = [
  { tool: "select", label: "Selection" },
  { tool: "hand", label: "Hand (panning tool)" },
  { tool: "rectangle", label: "Rectangle" },
  { tool: "diamond", label: "Diamond" },
  { tool: "ellipse", label: "Ellipse" },
  { tool: "arrow", label: "Arrow" },
  { tool: "line", label: "Line" },
  { tool: "freedraw", label: "Draw" },
  { tool: "text", label: "Text" },
  // The oracle grew a sticky note tool of its own (`toolBar.stickynote`, also N) — no
  // longer ours alone, so it sits here rather than in an "ours" section.
  { tool: "stickynote", label: "Sticky note" },
  { tool: "eraser", label: "Eraser" },
  { tool: "image", label: "Insert image" },
  { tool: "frame", label: "Frame tool" },
  { tool: "bucketfill", label: "Bucket fill" },
  { tool: "laser", label: "Laser pointer" },
];

export const SHORTCUT_REGISTRY: readonly ShortcutEntry[] = [
  // --- Tools (HelpDialog.tsx's "Tools" island) ---------------------------------------
  ...ORACLE_TOOLS.map(({ tool, label }): ShortcutEntry => ({
    id: `tool.${tool}`,
    section: "Tools",
    label,
    chords: toolChords(tool),
  })),
  // Ours: the oracle's eraser has no kinds and no size. The chrome's own keys
  // (`shortcuts.ts` › `eraserKey`), ahead of the engine, which reads Shift+E as E.
  {
    id: "tool.eraserKind",
    section: "Tools",
    label: ERASER_WORDS.nextKind,
    chords: ["Shift+E"],
  },
  {
    id: "tool.eraserSize",
    section: "Tools",
    label: ERASER_WORDS.changeSize,
    chords: ["ArrowUp", "ArrowDown"],
  },
  {
    id: "tool.lockActive",
    section: "Tools",
    label: "Keep selected tool active after drawing",
    chords: ["Q"],
  },
  { id: "tool.editText", section: "Tools", label: "Edit text / add label", chords: ["Enter"] },
  // `toolBar.convertElementType` (`HelpDialog.tsx@1118751f`), the oracle's own label for
  // Tab's shape switch (`shapeSwitch.ts`) — owned by `switchKey`, not the engine.
  {
    id: "tool.shapeSwitch",
    section: "Tools",
    label: "Toggle shape type",
    chords: ["Tab", "Shift+Tab"],
  },

  // --- View (HelpDialog.tsx's "View" island) ------------------------------------------
  { id: "view.zoomIn", section: "View", label: "Zoom in", chords: ["CtrlOrCmd+="] },
  { id: "view.zoomOut", section: "View", label: "Zoom out", chords: ["CtrlOrCmd+-"] },
  { id: "view.zoomReset", section: "View", label: "Reset zoom", chords: ["CtrlOrCmd+0"] },
  // The oracle's three fits (`actionCanvas.tsx@1118751f:290-410`), each its own action
  // with its own label — not "ours": `zoomToFitSelectionInViewport` (Shift+2) and
  // `zoomToFitSelection` (Shift+3, `Contain`, can zoom past 100%) are both the oracle's.
  {
    id: "view.zoomToFit",
    section: "View",
    label: "Zoom to fit all elements",
    chords: ["Shift+1"],
  },
  {
    id: "view.zoomToFitSelectionInViewport",
    section: "View",
    label: "Zoom to fit in viewport",
    chords: ["Shift+2"],
  },
  {
    id: "view.zoomToFitSelection",
    section: "View",
    label: "Zoom to selection",
    chords: ["Shift+3"],
  },
  {
    id: "view.movePageUpDown",
    section: "View",
    label: "Move page up/down",
    chords: ["PageUp", "PageDown"],
  },
  {
    id: "view.movePageLeftRight",
    section: "View",
    label: "Move page left/right",
    chords: ["Shift+PageUp", "Shift+PageDown"],
  },
  { id: "view.snap", section: "View", label: "Snap to objects", chords: ["Alt+S"] },
  { id: "view.grid", section: "View", label: "Toggle grid", chords: ["CtrlOrCmd+'"] },
  {
    id: "view.commandPalette",
    section: "View",
    label: "Command palette",
    chords: ["CtrlOrCmd+/", "CtrlOrCmd+Shift+P"],
  },
  // Zen mode, the oracle's own `keyTest` — `!CTRL_OR_CMD && altKey && code === Z`
  // (`actionToggleZenMode.tsx@1118751f:34-35`), and only that: Shift with Alt still
  // toggles, because the oracle never asks about it. Host-only, as `shortkey.md:384`
  // describes it — the flag hides chrome and leaves the canvas alone, so it needs nothing
  // from the engine, and `zen.ts` holds the inventory of what it hides.
  { id: "view.zenMode", section: "View", label: "Toggle zen mode", chords: ["Alt+Z"] },

  // Ours: the oracle has no tracing picture. Only while the board has one to show or hide.
  { id: "view.tracing", section: "View", label: TRACE_WORDS.shortcut, chords: ["Alt+T"] },
  // Ours: the oracle has no chat (`docs/reference/chat.md`).
  { id: "view.chat", section: "View", label: CHAT_WORDS.shortcut, chords: ["Alt+C"] },

  // --- Editor (HelpDialog.tsx's "Editor" island) --------------------------------------
  { id: "editor.delete", section: "Editor", label: "Delete", chords: ["Delete", "Backspace"] },
  { id: "editor.cut", section: "Editor", label: "Cut", chords: ["CtrlOrCmd+X"] },
  { id: "editor.copy", section: "Editor", label: "Copy", chords: ["CtrlOrCmd+C"] },
  { id: "editor.selectAll", section: "Editor", label: "Select all", chords: ["CtrlOrCmd+A"] },
  {
    id: "editor.copyStyles",
    section: "Editor",
    label: "Copy styles",
    chords: ["CtrlOrCmd+Alt+C"],
  },
  // "Copy to clipboard as PNG" (`locales/en.json@1118751f:17`) — the oracle's own chord,
  // `code === C && altKey && shiftKey` (`actionClipboard.tsx@1118751f:250`). **The raster
  // alone**: `actionCopyAsSvg` declares no `keyTest` at all (`:124-190` ends at
  // `keywords`), so copy-as-SVG is a context-menu entry and not a chord, and listing both
  // here would advertise a key the oracle does not have.
  {
    id: "editor.copyAsPng",
    section: "Editor",
    label: "Copy to clipboard as PNG",
    chords: ["Alt+Shift+C"],
  },
  {
    id: "editor.pasteStyles",
    section: "Editor",
    label: "Paste styles",
    chords: ["CtrlOrCmd+Alt+V"],
  },
  {
    id: "editor.sendToBack",
    section: "Editor",
    label: "Send to back",
    chords: ["CtrlOrCmd+Alt+[", "CtrlOrCmd+Shift+["],
  },
  {
    id: "editor.bringToFront",
    section: "Editor",
    label: "Bring to front",
    chords: ["CtrlOrCmd+Alt+]", "CtrlOrCmd+Shift+]"],
  },
  {
    id: "editor.sendBackward",
    section: "Editor",
    label: "Send backward",
    chords: ["CtrlOrCmd+["],
  },
  {
    id: "editor.bringForward",
    section: "Editor",
    label: "Bring forward",
    chords: ["CtrlOrCmd+]"],
  },
  // The oracle's four (`labels.alignTop/Bottom/Left/Right`, `actionAlign.tsx@1118751f`),
  // each its own action — `engine/src/host/keys.ts`'s `ALIGN_ARROWS` routes all four.
  {
    id: "editor.alignTop",
    section: "Editor",
    label: "Align top",
    chords: ["CtrlOrCmd+Shift+ArrowUp"],
  },
  {
    id: "editor.alignBottom",
    section: "Editor",
    label: "Align bottom",
    chords: ["CtrlOrCmd+Shift+ArrowDown"],
  },
  {
    id: "editor.alignLeft",
    section: "Editor",
    label: "Align left",
    chords: ["CtrlOrCmd+Shift+ArrowLeft"],
  },
  {
    id: "editor.alignRight",
    section: "Editor",
    label: "Align right",
    chords: ["CtrlOrCmd+Shift+ArrowRight"],
  },
  { id: "editor.duplicate", section: "Editor", label: "Duplicate", chords: ["CtrlOrCmd+D"] },
  {
    id: "editor.toggleLock",
    section: "Editor",
    label: "Lock/unlock selection",
    chords: ["CtrlOrCmd+Shift+L"],
  },
  { id: "editor.undo", section: "Editor", label: "Undo", chords: ["CtrlOrCmd+Z"] },
  {
    id: "editor.redo",
    section: "Editor",
    label: "Redo",
    chords: ["CtrlOrCmd+Shift+Z", "CtrlOrCmd+Y"],
  },
  { id: "editor.group", section: "Editor", label: "Group selection", chords: ["CtrlOrCmd+G"] },
  {
    id: "editor.ungroup",
    section: "Editor",
    label: "Ungroup selection",
    chords: ["CtrlOrCmd+Shift+G"],
  },
  // The oracle has no help-dialog entry for the arrow keys (`App.tsx@1118751f:5801-5810`),
  // so this label is ours — `nudge_step` (`engine/crates/draw-engine/src/engine/arrange.rs`)
  // moves the selection 1px, 5px with Shift, matching the oracle's own step exactly.
  {
    id: "editor.moveSelection",
    section: "Editor",
    label: "Move selection 1px, 5px with Shift",
    chords: ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"],
  },
  { id: "editor.flipHorizontal", section: "Editor", label: "Flip horizontal", chords: ["Shift+H"] },
  { id: "editor.flipVertical", section: "Editor", label: "Flip vertical", chords: ["Shift+V"] },
  {
    id: "editor.showStroke",
    section: "Editor",
    label: "Show stroke color picker",
    chords: ["S"],
  },
  {
    id: "editor.showBackground",
    section: "Editor",
    label: "Show background color picker",
    chords: ["G"],
  },
  // The oracle's two pickers off the canvas (`App.tsx@1118751f:5959-5971`), which its help
  // dialog lists as one row, "Pick color from canvas" (`HelpDialog.tsx@1118751f`). Two
  // here, because which of the two colours a key fills is what trips a person up.
  {
    id: "editor.pickStroke",
    section: "Editor",
    label: EYE_DROP_WORDS.shortcuts.stroke,
    chords: ["Shift+S"],
  },
  {
    id: "editor.pickBackground",
    section: "Editor",
    label: EYE_DROP_WORDS.shortcuts.background,
    chords: ["I", "Shift+G"],
  },
  // Ours: the pieces of a scene. Enter is "Edit text / add label" with something selected and
  // is this with a drawing tool held and nothing selected, where that one does nothing.
  {
    id: "editor.nextPiece",
    section: "Editor",
    label: PIECE_WORDS.shortcuts.next,
    chords: ["Enter"],
  },
  {
    id: "editor.nextPieceAfterPause",
    section: "Editor",
    label: PIECE_WORDS.shortcuts.nextAfterPause,
    chords: ["Shift+Enter"],
  },
  { id: "editor.showFonts", section: "Editor", label: "Show font picker", chords: ["Shift+F"] },
  {
    id: "editor.decreaseFontSize",
    section: "Editor",
    label: "Decrease font size",
    chords: ["CtrlOrCmd+Shift+<"],
  },
  {
    id: "editor.increaseFontSize",
    section: "Editor",
    label: "Increase font size",
    chords: ["CtrlOrCmd+Shift+>"],
  },

  // --- Video (ours: the oracle animates and plays nothing) -----------------------------
  // M is `filmKeys.ts`'s, in the chrome's own capture phase; the Alt keys are the app's
  // (`shortcuts.ts` › `appShortcut`), read by the place of the key.
  { id: "video.animate", section: "Video", label: FIND_WORDS.keys.animate, chords: ["M"] },
  { id: "video.playScene", section: "Video", label: FIND_WORDS.keys.playScene, chords: ["Alt+P"] },
  {
    id: "video.playVideo",
    section: "Video",
    label: FIND_WORDS.film.playVideo,
    chords: ["Alt+Shift+P"],
  },
  { id: "video.pause", section: "Video", label: FIND_WORDS.keys.pause, chords: ["Space"] },
  {
    id: "video.sceneBefore",
    section: "Video",
    label: FIND_WORDS.keys.before,
    chords: ["Alt+PageUp"],
  },
  {
    id: "video.sceneNext",
    section: "Video",
    label: FIND_WORDS.keys.next,
    chords: ["Alt+PageDown"],
  },
  { id: "video.turnScene", section: "Video", label: BACK_WORDS.key, chords: ["Alt+R"] },

  // --- Timeline (ours: the oracle makes no film) --------------------------------------
  { id: "band.toggle", section: "Timeline", label: BAND_WORDS.shortcut, chords: ["Alt+B"] },
  // On a scene of the timeline, which has the focus then: `band.ts` › `bandKey`. The same
  // arrows with Alt walk a flowchart on the board.
  {
    id: "band.move",
    section: "Timeline",
    label: BAND_WORDS.keyMove,
    chords: ["Alt+ArrowLeft", "Alt+ArrowRight"],
  },
  {
    id: "band.length",
    section: "Timeline",
    label: BAND_WORDS.keyLength,
    chords: ["Shift+ArrowLeft", "Shift+ArrowRight"],
  },

  // --- Presentation (ours: the oracle has no presentation mode) ----------------------
  {
    id: "presentation.enter",
    section: "Presentation",
    label: "Present — the board's frames as slides",
    chords: ["CtrlOrCmd+Alt+P"],
  },
  {
    id: "presentation.next",
    section: "Presentation",
    label: "Next slide",
    chords: ["ArrowRight", "ArrowDown", "PageDown", "Enter"],
  },
  {
    // Space is the film's while one plays (`video.pause`).
    id: "presentation.nextSpace",
    section: "Presentation",
    label: "Next slide, when no video is playing",
    chords: ["Space"],
  },
  {
    id: "presentation.prev",
    section: "Presentation",
    label: "Previous slide",
    chords: ["ArrowLeft", "ArrowUp", "PageUp", "Backspace"],
  },
  {
    id: "presentation.firstLast",
    section: "Presentation",
    label: "First / last slide",
    chords: ["Home", "End"],
  },
  {
    id: "presentation.black",
    section: "Presentation",
    label: "Blank the screen black, and back",
    chords: ["B", "."],
  },
  {
    id: "presentation.white",
    section: "Presentation",
    label: "Blank the screen white, and back",
    chords: ["W", ","],
  },
  {
    id: "presentation.exit",
    section: "Presentation",
    label: "Exit presentation",
    chords: ["Escape"],
  },

  // --- Flowchart (create/navigate follow the oracle; the shape picker is ours) -------
  {
    id: "flowchart.create",
    section: "Flowchart",
    label: "Create a flowchart from a generic element",
    chords: [
      "CtrlOrCmd+ArrowUp",
      "CtrlOrCmd+ArrowDown",
      "CtrlOrCmd+ArrowLeft",
      "CtrlOrCmd+ArrowRight",
    ],
  },
  {
    id: "flowchart.navigate",
    section: "Flowchart",
    label: "Navigate a flowchart",
    chords: ["Alt+ArrowUp", "Alt+ArrowDown", "Alt+ArrowLeft", "Alt+ArrowRight"],
  },
  {
    id: "flowchart.shape",
    section: "Flowchart",
    label: "Rectangle / diamond / ellipse, while creating a flowchart node",
    chords: ["CtrlOrCmd+1", "CtrlOrCmd+2", "CtrlOrCmd+3"],
  },
];

/** Every entry, grouped by section in the order each section was first seen — the same
 *  shape `commandPalette.ts`'s `groupCommands` builds for `Command`, over this registry's
 *  own entry type instead. */
export function groupedShortcuts(
  entries: readonly ShortcutEntry[] = SHORTCUT_REGISTRY,
): { section: ShortcutSection; entries: ShortcutEntry[] }[] {
  const order: ShortcutSection[] = [];
  const bySection = new Map<ShortcutSection, ShortcutEntry[]>();
  for (const entry of entries) {
    if (!bySection.has(entry.section)) {
      bySection.set(entry.section, []);
      order.push(entry.section);
    }
    bySection.get(entry.section)!.push(entry);
  }
  return order.map((section) => ({ section, entries: bySection.get(section)! }));
}

/**
 * What the help dialog and the palette both print for a registry entry: every chord it
 * takes on this keyboard (`layoutKeys.ts`), written for this platform, joined with "or". Throws on an
 * unknown id so a typo in `commandPalette.ts` fails loudly instead of showing no shortcut.
 */
export function shortcutFor(id: string, mac: boolean = IS_MAC): string {
  const entry = SHORTCUT_REGISTRY.find((candidate) => candidate.id === id);
  if (!entry) throw new Error(`shortcutRegistry: no entry "${id}"`);
  return chordsHere(entry.chords)
    .map((chord) => shortcutLabel(chord, mac))
    .join(` ${KEY_WORDS.or} `);
}

/** Keys that read better as the glyph printed on them than as the name a browser gives them. */
const KEY_CAPS: Readonly<Record<string, string>> = {
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  Escape: "Esc",
};

/**
 * The same chords as `shortcutFor`, key by key, for a dialog that draws each key as a cap:
 * one list per chord a person can press, one label per key in it. Modifiers are the
 * platform's (`⌘` on a Mac, `Ctrl` elsewhere), and the arrows are arrows.
 */
export function shortcutCaps(id: string, mac: boolean = IS_MAC): string[][] {
  const entry = SHORTCUT_REGISTRY.find((candidate) => candidate.id === id);
  if (!entry) throw new Error(`shortcutRegistry: no entry "${id}"`);
  return chordsHere(entry.chords).map((chord) =>
    chord.split(/\+(?=.)/).map((key) => {
      const label = shortcutLabel(key, mac);
      return KEY_CAPS[label] ?? label;
    }),
  );
}

/**
 * Whether an entry answers what someone typed into the dialog's filter: any word of it in
 * the label, the section or a key's name. An empty filter matches everything.
 */
export function shortcutMatches(entry: ShortcutEntry, filter: string): boolean {
  const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const text = [entry.label, entry.section, ...entry.chords, shortcutFor(entry.id)]
    .join(" ")
    .toLowerCase();
  return words.every((word) => text.includes(word));
}
