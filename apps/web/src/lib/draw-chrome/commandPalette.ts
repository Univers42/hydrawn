/**
 * The command palette's data model — plain and DOM-free, so `DrawCommandPalette.svelte` is
 * only a thin list. Fuzzy search, grouping and the registry itself all live here, unit
 * tested without mounting anything (`CommandPalette.tsx@1118751f:145-146` is the oracle's
 * own palette this one is styled after: fuzzy search, grouped categories, a shortcut beside
 * each entry).
 */

import type { DrawEngine } from "@osionos/draw-engine/engine";
import {
  ERASER_MODES,
  type DrawTool,
  type EraserMode,
  type FigureParams,
  type StylePatch,
} from "@osionos/draw-engine/types";
import { shapesToClipboard } from "./clipboard.ts";
import { ALL_TOOL_DEFS, hotkeyLabel } from "./tools.ts";
import { shortcutLabel } from "./shortcuts.ts";
import { SHORTCUT_REGISTRY, shortcutFor } from "./shortcutRegistry.ts";
import {
  ARROW_TYPES,
  FIGURE_KIND_OPTIONS,
  roundnessFor,
  TEXT_ALIGNS,
  VERTICAL_ALIGNS,
} from "./inspector.ts";
import { ERASER_KEYWORDS, ERASER_TOOL_KEYWORDS, ERASER_WORDS } from "./eraserWords.ts";
import { ALSO } from "./findWords.ts";
import { FONT_CHOICES } from "./fonts.ts";
import {
  AI_LABEL,
  SCENES_LABEL,
  WRAP_FRAME_LABEL,
  vectorizeAction,
  type MenuElementInfo,
} from "./menu.ts";
import { FILMS_WORDS } from "./filmsWords.ts";
import { moreCommands, type PaletteMore } from "./paletteMore.ts";
import type { ShapeActions } from "./shapeActions.ts";
import type { ThemePreference } from "./theme.ts";
import { LIBRARY_WORDS } from "../library/words.ts";
import { VIDEO_WORDS } from "../video/words.ts";
import { EYE_DROP_WORDS } from "./colors.ts";
import { TRACE_WORDS } from "./traceWords.ts";
import { BAND_WORDS } from "./bandWords.ts";
import { PIECE_WORDS } from "./pieces.ts";
import { REMOTE_WORDS } from "../remote/remoteSays.ts";

export interface Command {
  id: string;
  label: string;
  category: string;
  /** Printed beside the label, e.g. `shortcutLabel("CtrlOrCmd+Alt+P")`. */
  shortcut?: string;
  /** Extra text the query may match, invisible in the row. */
  keywords?: readonly string[];
  run: () => void;
}

/** `Télécharger` and `telecharger` are one word. */
const fold = (text: string): string => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** The longest word whose letters may be scattered through a name: "zin" for "Zoom in". */
const SCATTERED = 3;

/**
 * How well `query` matches `text`, or `null` for no match at all. A substring always beats
 * a mere subsequence, and an earlier substring beats a later one — the two properties an
 * incremental filter needs to keep the obvious answer on top without pulling in a fuzzy-
 * matching dependency for what a few lines do.
 *
 * Letters scattered through a name are a match for a word of three or fewer only: "film"
 * is in "Zoom to **fi**t a**l**l ele**m**ents", and that is nobody's film.
 */
export function matchScore(query: string, text: string): number | null {
  const q = fold(query.trim());
  if (q === "") return 0;
  const t = fold(text);

  const index = t.indexOf(q);
  if (index !== -1) return 10_000 - index;
  if (q.length > SCATTERED) return null;

  // Subsequence fallback: every character of `q` appears in `t`, in order, not
  // necessarily touching. Consecutive runs score higher than scattered ones.
  let cursor = 0;
  let score = 0;
  let run = 0;
  for (const char of q) {
    const found = t.indexOf(char, cursor);
    if (found === -1) return null;
    run = found === cursor ? run + 1 : 0;
    score += 1 + run;
    cursor = found + 1;
  }
  return score;
}

/**
 * How a command was found, the best first: its name or one of its words typed whole, the
 * beginning of a word of either, somewhere inside its name, every word typed but not in a
 * row, its group's heading, scattered letters. Inside a word nobody sees is no match:
 * "enter" is in "présenter".
 */
const FOUND = { whole: 7, begins: 5, inside: 3, everyWord: 2, group: 1, scattered: 0 } as const;
const STEP = 100_000;

/** The best score `query` gets in a command's name, its words and its group's. */
function bestScore(command: Command, query: string): number | null {
  const q = fold(query.trim());
  const also = command.keywords ?? [];
  let best: number | null = null;
  const found = (how: number, score = 0): void => {
    const total = how * STEP + score;
    if (best === null || total > best) best = total;
  };
  for (const [at, text] of [command.label, ...also].entries()) {
    const score = matchScore(query, text);
    if (score === null) continue;
    const t = fold(text);
    // The name before the words nobody sees, found alike.
    const shown = at === 0 ? 1 : 0;
    if (t.replace(/…$/, "") === q) found(FOUND.whole + shown, score);
    else if (` ${t.replace(/[^\p{L}\p{N}]/gu, " ")}`.includes(` ${q}`)) {
      found(FOUND.begins + shown, score);
    } else if (at === 0) found(t.includes(q) ? FOUND.inside : FOUND.scattered, score);
  }
  const everything = fold([command.label, ...also].join(" "));
  const words = q.split(/\s+/);
  if (words.length > 1 && words.every((word) => everything.includes(word))) found(FOUND.everyWord);
  if (fold(command.category).includes(q)) found(FOUND.group);
  return best;
}

/** The query is the command's name or one of its words, typed whole. */
export const matchedWhole = (command: Command, query: string): boolean =>
  (bestScore(command, query) ?? 0) >= FOUND.whole * STEP;

/** The list for a phone, which prints no keys: there are none to press (`menuShortcuts`). */
export function withoutKeys(commands: readonly Command[]): Command[] {
  return commands.map(({ shortcut: _, ...command }) => command);
}

/** Every command the query matches, best match first. Everything, in order, for `""`. */
export function filterCommands(commands: readonly Command[], query: string): Command[] {
  if (query.trim() === "") return [...commands];
  return commands
    .map((command) => ({ command, score: bestScore(command, query) }))
    .filter((entry): entry is { command: Command; score: number } => entry.score !== null)
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.command);
}

export interface CommandGroup {
  category: string;
  commands: Command[];
}

/** Every command, grouped by category in the order each category was first seen. */
export function groupCommands(commands: readonly Command[]): CommandGroup[] {
  const order: string[] = [];
  const byCategory = new Map<string, Command[]>();
  for (const command of commands) {
    if (!byCategory.has(command.category)) {
      byCategory.set(command.category, []);
      order.push(command.category);
    }
    byCategory.get(command.category)!.push(command);
  }
  return order.map((category) => ({ category, commands: byCategory.get(category)! }));
}

/**
 * The oracle's own name for the group the command it remembers sits in
 * (`t("commandPalette.recents")`, `CommandPalette.tsx@1118751f:918`).
 */
export const RECENT_CATEGORY = "Recents";

/**
 * What the palette renders: grouped by category with an empty query (browsing), or one
 * ranked group while searching — Excalidraw's own palette collapses categories the same
 * way once there is a query to rank against. `[]`, not a group with nothing in it, when
 * the query matches nothing.
 *
 * `lastUsedId` is the one command last **run**, and the oracle's palette is not a
 * most-recently-used *list* — it remembers a single item (`lastUsedPaletteItem`,
 * `CommandPalette.tsx@1118751f:85`) and lifts it into a group of its own above the rest,
 * having taken it out of the category it was declared in (`:844-857`, rendered `:915-938`).
 * So no other row moves: a command that was never run is never demoted, which is the
 * whole point — a sort by usage would push exactly the commands a new user is looking for
 * down the list. The memory is filled when a command is performed (`:665`), never by
 * hovering or arrowing onto one (`:933`, `:951`), and it is not shown at all while a query
 * is being typed (`:844`).
 *
 * Matched by `id` where the oracle matches by `label` (`:622-624`, `:852`): its commands
 * are rebuilt on every open and it has nothing else to hold, while ours carry an id that
 * is unique (a `buildCommands` test holds that) and stable, so two commands cannot share a
 * label and have the wrong one lifted.
 */
export function paletteGroups(
  commands: readonly Command[],
  query: string,
  /** Required, and no default: a caller who forgets it should be told, not silently given a
   *  palette with no recents. Pass `null` for "nothing has been run". */
  lastUsedId: string | null,
): CommandGroup[] {
  if (query.trim() !== "") {
    const filtered = filterCommands(commands, query);
    return filtered.length === 0 ? [] : [{ category: "Results", commands: filtered }];
  }
  if (lastUsedId === null || !commands.some((command) => command.id === lastUsedId)) {
    return groupCommands(commands);
  }
  // Group what is left, so a category the run command emptied has no heading of its own —
  // the oracle's `getNextCommandsByCategory` (`:819-830`) cannot leave an empty one either.
  return [
    {
      category: RECENT_CATEGORY,
      commands: commands.filter((command) => command.id === lastUsedId),
    },
    ...groupCommands(commands.filter((command) => command.id !== lastUsedId)),
  ];
}

/** The saved style presets the palette offers, named minimally to stay decoupled from
 *  `stylePresets.ts` — the palette needs only what it prints and what it hands back. */
export interface PresetSummary {
  id: string;
  name: string;
}

/** What is selected, as the panel (`getShapeActions`) and the context menu
 *  (`menuElementFromSelection`) already read it — the palette asks nothing of its own. */
export interface PaletteSelection {
  can: ShapeActions;
  element: Pick<MenuElementInfo, "locked" | "multi" | "grouped" | "vectorizeId" | "wrapFrame">;
  /** Tab's shape switch has something to switch. */
  switchable: boolean;
}

/** Every real host action the palette can run, gathered in one bag so `buildCommands` is a
 *  pure function of it — testable with plain spies, no engine or DOM. */
export interface PaletteHost {
  setTool: (tool: DrawTool) => void;
  /** Takes the eraser, of this kind. */
  takeEraser: (kind: EraserMode) => void;
  insertShape: (kind: "rectangle" | "diamond" | "ellipse") => void;
  insertFigure: (figure: FigureParams) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  zoomReset: () => void;
  zoomToFit: () => void;
  zoomToFitSelectionInViewport: () => void;
  zoomToFitSelection: () => void;
  pickTheme: (mode: ThemePreference) => void;
  toggleGrid: () => void;
  toggleObjectsSnap: () => void;
  toggleFocusMode: () => void;
  toggleZenMode: () => void;
  openExport: () => void;
  openTemplates: () => void;
  /** "New video…": a script made into scenes. */
  openVideo: () => void;
  /** "Trace over a picture…", and Show or Hide for what is being traced over. `null` for
   *  the second while the board has no tracing picture. */
  traceOver: () => void;
  toggleTracing: (() => void) | null;
  /** The next press on the board picks a colour off it. */
  pickColour: (kind: "stroke" | "background") => void;
  /** The next piece of the scene; `null` while there is none to draw in, or no tool to. */
  nextPiece: ((afterPause: boolean) => void) | null;
  openMermaid: () => void;
  openAi: () => void;
  enterPresent: () => void;
  /** `null` where the phone remote is not offered (`remoteRules.ts` › `remoteOffered`). */
  openRemote: (() => void) | null;
  openPath: () => void;
  /** Shows or hides the timeline; `null` on a phone, which has none. */
  toggleBand: (() => void) | null;
  presets: readonly PresetSummary[];
  applyStylePreset: (id: string) => void;
  /** `null` with nothing selected, which leaves the Elements and Style commands out, as
   *  the oracle's predicate does (`CommandPalette.tsx@1118751f:347-356`). */
  selection: PaletteSelection | null;
  /** An engine action, run as the context menu and the panel run theirs. */
  run: (action: (engine: DrawEngine) => void) => void;
  applyStyle: (patch: StylePatch) => void;
  openPicker: (kind: "stroke" | "background") => void;
  openShapeSwitch: () => void;
  copyStyles: () => void;
  /** Adds the selection to the library; `null` where the host keeps none. */
  addToLibrary: (() => void) | null;
  stepFontSize: (increase: boolean) => void;
  /** Opens the Vectorize dialog on the image the context menu names — the same row, the
   *  same id (`menu.ts` › `vectorizeAction`). */
  vectorize: (id: string) => void;
  /** The film, the ways to animate, the panel's rows and the rest of the main menu. */
  more: PaletteMore;
}

type Offer = Omit<Command, "category"> & { when?: boolean };

/** A command's `run` for an engine action. */
function engineRun(host: PaletteHost, action: (engine: DrawEngine) => void): () => void {
  return () => host.run(action);
}

/** `offers` whose `when` holds, in `category`. */
function offered(category: string, offers: Offer[]): Command[] {
  return offers
    .filter((offer) => offer.when !== false)
    .map(({ when: _when, ...command }) => ({ ...command, category }));
}

/**
 * The oracle's Elements commands this app has, in its order and with its labels
 * (`CommandPalette.tsx@1118751f:310-341`, `:452-500`; `en.json`), each offered when the
 * panel or the context menu would offer it.
 */
function elementCommands(host: PaletteHost, { can, element, switchable }: PaletteSelection) {
  // The canvas menu's own Vectorize row, offered on the same rule and built from the same
  // declaration — the label and the target id come from `vectorizeAction`, never from a
  // second copy here, so the palette entry cannot stop matching the menu item.
  const vectorize = vectorizeAction(element);
  return offered("Elements", [
    {
      id: "element:group",
      label: "Group selection",
      shortcut: shortcutFor("editor.group"),
      when: element.multi && !element.grouped,
      run: engineRun(host, (e) => e.groupSelection()),
    },
    {
      id: "element:ungroup",
      label: "Ungroup selection",
      shortcut: shortcutFor("editor.ungroup"),
      when: element.grouped,
      run: engineRun(host, (e) => e.ungroupSelection()),
    },
    // Ours: the oracle has it in the canvas menu alone (`App.tsx@1118751f:13778-13797`).
    {
      id: "element:addToLibrary",
      label: LIBRARY_WORDS.add,
      when: host.addToLibrary !== null,
      run: () => host.addToLibrary?.(),
    },
    {
      id: "element:wrapInFrame",
      label: WRAP_FRAME_LABEL,
      keywords: ["put it in a scene", "mettre dans un cadre", "mettre dans une scène"],
      when: element.wrapFrame,
      run: engineRun(host, (e) => e.wrapSelectionInFrame()),
    },
    {
      id: "element:cut",
      label: "Cut",
      shortcut: shortcutFor("editor.cut"),
      run: engineRun(host, (e) => shapesToClipboard(e, "cut")),
    },
    {
      id: "element:copy",
      label: "Copy",
      shortcut: shortcutFor("editor.copy"),
      run: engineRun(host, (e) => shapesToClipboard(e, "copy")),
    },
    {
      id: "element:delete",
      label: "Delete",
      shortcut: shortcutFor("editor.delete"),
      run: engineRun(host, (e) => e.deleteSelection()),
    },
    {
      id: "element:copyStyles",
      label: "Copy styles",
      shortcut: shortcutFor("editor.copyStyles"),
      run: host.copyStyles,
    },
    {
      id: "element:pasteStyles",
      label: "Paste styles",
      shortcut: shortcutFor("editor.pasteStyles"),
      run: engineRun(host, (e) => e.pasteStyles()),
    },
    ...(
      [
        ["bringToFront", "Bring to front", "front"],
        ["bringForward", "Bring forward", "forward"],
        ["sendBackward", "Send backward", "backward"],
        ["sendToBack", "Send to back", "back"],
      ] as const
    ).map(([id, label, to]) => ({
      id: `element:${id}`,
      label,
      shortcut: shortcutFor(`editor.${id}`),
      when: can.layers,
      run: engineRun(host, (e) => e.reorderSelection(to)),
    })),
    ...(
      [
        ["alignTop", "Align top", "top"],
        ["alignBottom", "Align bottom", "bottom"],
        ["alignLeft", "Align left", "left"],
        ["alignRight", "Align right", "right"],
        ["centerVertically", "Center vertically", "centerY"],
        ["centerHorizontally", "Center horizontally", "centerX"],
      ] as const
    ).map(([id, label, mode]) => ({
      id: `element:${id}`,
      label,
      shortcut: REGISTRY_IDS.has(`editor.${id}`) ? shortcutFor(`editor.${id}`) : undefined,
      when: can.align,
      run: engineRun(host, (e) => e.alignSelection(mode)),
    })),
    {
      id: "element:duplicate",
      label: "Duplicate",
      shortcut: shortcutFor("editor.duplicate"),
      run: engineRun(host, (e) => e.duplicateSelection()),
    },
    {
      id: "element:flipHorizontal",
      label: "Flip horizontal",
      shortcut: shortcutFor("editor.flipHorizontal"),
      when: can.mirror,
      run: engineRun(host, (e) => e.flipSelection("horizontal")),
    },
    {
      id: "element:flipVertical",
      label: "Flip vertical",
      shortcut: shortcutFor("editor.flipVertical"),
      when: can.mirror,
      run: engineRun(host, (e) => e.flipSelection("vertical")),
    },
    {
      id: "element:increaseFontSize",
      label: "Increase font size",
      shortcut: shortcutFor("editor.increaseFontSize"),
      when: can.text,
      run: () => host.stepFontSize(true),
    },
    {
      id: "element:decreaseFontSize",
      label: "Decrease font size",
      shortcut: shortcutFor("editor.decreaseFontSize"),
      when: can.text,
      run: () => host.stepFontSize(false),
    },
    {
      id: "element:shapeSwitch",
      label: "Switch shape",
      shortcut: shortcutFor("tool.shapeSwitch"),
      when: switchable,
      run: host.openShapeSwitch,
    },
    {
      id: "element:changeStroke",
      label: "Change stroke color",
      shortcut: shortcutFor("editor.showStroke"),
      keywords: ["color", "outline"],
      when: can.strokeColor,
      run: () => host.openPicker("stroke"),
    },
    {
      id: "element:changeBackground",
      label: "Change background color",
      shortcut: shortcutFor("editor.showBackground"),
      keywords: ["color", "fill"],
      when: can.backgroundColor,
      run: () => host.openPicker("background"),
    },
    {
      id: "element:lock",
      label: element.locked ? "Unlock" : "Lock",
      shortcut: shortcutFor("editor.toggleLock"),
      run: engineRun(host, (e) => e.toggleLockSelection()),
    },
    ...(vectorize
      ? [
          {
            id: "element:vectorize",
            label: vectorize.label,
            keywords: ["image", "bitmap", "trace", "convert", "png", "jpg"],
            run: () => host.vectorize(vectorize.elementId),
          },
        ]
      : []),
  ]);
}

/**
 * Every choice of the panel's rows, one command each — beyond the oracle's palette, which
 * leaves them to its panel, because here the panel is out of the keyboard's reach while a
 * shape is selected: Tab is the shape switch's. Named as the oracle names the buttons
 * (`en.json`), offered where the panel shows the row, applied as the panel applies it.
 */
function styleCommands(host: PaletteHost, { can }: PaletteSelection): Command[] {
  const rows: { row: keyof ShapeActions; name: string; picks: [string, StylePatch][] }[] = [
    {
      row: "fill",
      name: "Fill",
      picks: [
        ["Hachure", { fillStyle: "hachure" }],
        ["Cross-hatch", { fillStyle: "cross-hatch" }],
        ["Solid", { fillStyle: "solid" }],
      ],
    },
    {
      row: "strokeWidth",
      name: "Stroke width",
      picks: [
        ["Thin", { strokeWidthKey: 1 }],
        ["Bold", { strokeWidthKey: 2 }],
        ["Extra bold", { strokeWidthKey: 4 }],
      ],
    },
    {
      row: "strokeStyle",
      name: "Stroke style",
      picks: [
        ["Solid", { strokeStyle: "solid" }],
        ["Dashed", { strokeStyle: "dashed" }],
        ["Dotted", { strokeStyle: "dotted" }],
      ],
    },
    {
      row: "sloppiness",
      name: "Sloppiness",
      picks: [
        ["Architect", { roughness: 0 }],
        ["Artist", { roughness: 1 }],
        ["Cartoonist", { roughness: 2 }],
      ],
    },
    {
      row: "roundness",
      name: "Edges",
      picks: [
        ["Sharp", { roundness: roundnessFor("sharp") }],
        ["Round", { roundness: roundnessFor("round") }],
      ],
    },
    {
      row: "text",
      name: "Font size",
      picks: [
        ["Small", { fontSizeKey: 16 }],
        ["Medium", { fontSizeKey: 20 }],
        ["Large", { fontSizeKey: 28 }],
        ["Very large", { fontSizeKey: 36 }],
      ],
    },
  ];
  const commands = rows
    .filter(({ row }) => can[row])
    .flatMap(({ name, picks }) =>
      picks.map(([pick, patch]) => ({
        id: `style:${name}:${pick}`,
        label: `${name}: ${pick}`,
        category: "Style",
        run: () => host.applyStyle(patch),
      })),
    );
  // The rows the panel sets through the engine rather than a style patch.
  return [
    ...commands,
    ...fontFamilyCommands(can.text, host),
    ...offered(
      "Style",
      TEXT_ALIGNS.map(({ label, value }) => ({
        id: `style:textAlign:${value}`,
        label,
        when: can.textAlign,
        run: engineRun(host, (e) => e.setTextAlign(value)),
      })),
    ),
    ...offered(
      "Style",
      VERTICAL_ALIGNS.map(({ label, value }) => ({
        id: `style:verticalAlign:${value}`,
        label,
        when: can.verticalAlign,
        run: engineRun(host, (e) => e.setVerticalAlign(value)),
      })),
    ),
    ...offered(
      "Style",
      ARROW_TYPES.map(({ label, value }) => ({
        id: `style:arrowType:${value}`,
        label,
        when: can.arrowType,
        run: engineRun(host, (e) => e.setArrowType(value)),
      })),
    ),
  ];
}

/**
 * The font family row, one command per family: the same `FONT_CHOICES` the picker lists
 * and the same `can.text` that shows the row (`shapeActions.ts:143-144`), applied through
 * the same style patch the panel's own pick applies. Beyond the oracle, which leaves the
 * row to its properties panel and has no font command in its palette at `@1118751f` — this
 * is the palette being reachable where the panel is not.
 */
function fontFamilyCommands(canText: boolean, host: PaletteHost): Command[] {
  return offered(
    "Style",
    FONT_CHOICES.map((font) => ({
      id: `style:fontFamily:${font.id}`,
      label: `Font: ${font.label}`,
      when: canText,
      run: () => host.applyStyle({ fontFamily: font.id }),
    })),
  );
}

const REGISTRY_IDS = new Set(SHORTCUT_REGISTRY.map((entry) => entry.id));

/** `shortcutFor(id)` where the registry has the chord, `fallback` otherwise — a tool such
 *  as the lasso or the shapes picker has no oracle-derived registry entry, so it keeps
 *  printing its own badge (`hotkeyLabel`) instead of throwing. */
function registryShortcut(id: string, fallback: string | undefined): string | undefined {
  return REGISTRY_IDS.has(id) ? shortcutFor(id) : fallback;
}

/**
 * The registry: tools, keyboard-only shape insertion, view/zoom, theme, export, Present and
 * every saved style preset — real actions this chrome already has a callback for, never a
 * hardcoded duplicate of what `DrawSurface.svelte` does.
 */
export function buildCommands(host: PaletteHost): Command[] {
  const commands: Command[] = [];
  if (host.selection) {
    commands.push(...elementCommands(host, host.selection), ...styleCommands(host, host.selection));
  }
  commands.push(
    ...offered("Editor", [
      {
        id: "editor:undo",
        label: "Undo",
        shortcut: shortcutFor("editor.undo"),
        run: engineRun(host, (e) => e.undo()),
      },
      {
        id: "editor:redo",
        label: "Redo",
        shortcut: shortcutFor("editor.redo"),
        run: engineRun(host, (e) => e.redo()),
      },
      {
        id: "editor:selectAll",
        label: "Select all",
        shortcut: shortcutFor("editor.selectAll"),
        run: engineRun(host, (e) => e.selectAll()),
      },
      { id: "editor:unlockAll", label: "Unlock all", run: engineRun(host, (e) => e.unlockAll()) },
    ]),
  );
  commands.push(
    ...ALL_TOOL_DEFS.map((tool) => ({
      id: `tool:${tool.tool}`,
      label: tool.label,
      category: "Tools",
      shortcut: registryShortcut(`tool.${tool.tool}`, hotkeyLabel(tool)),
      keywords: tool.tool === "eraser" ? [tool.tool, ...ERASER_TOOL_KEYWORDS] : [tool.tool],
      run: () => host.setTool(tool.tool),
    })),
    // What it rubs out, found by its name, by the one it had, and by the French.
    ...ERASER_MODES.map((kind) => ({
      id: `eraser:${kind}`,
      label: ERASER_WORDS.command(kind),
      category: "Tools",
      keywords: ERASER_KEYWORDS[kind],
      run: () => host.takeEraser(kind),
    })),
    // The oracle files its dialog with the tools (`CommandPalette.tsx@1118751f:577-590`).
    {
      id: "tool:mermaid",
      label: "Mermaid to diagram…",
      category: "Tools",
      keywords: ["mermaid", "flowchart", "sequence", "import"],
      run: host.openMermaid,
    },
    // Ours, beside the dialog it is a sibling of: an AI's answer is placed as Mermaid's is.
    {
      id: "tool:ai",
      label: AI_LABEL,
      category: "Tools",
      keywords: ["ai", "assistant", "prompt", "generate", "chatgpt", "claude", "gemini", "sketch"],
      run: host.openAi,
    },
  );

  commands.push(
    {
      id: "insert:rectangle",
      label: "Add rectangle",
      category: "Insert",
      run: () => host.insertShape("rectangle"),
    },
    {
      id: "insert:diamond",
      label: "Add diamond",
      category: "Insert",
      run: () => host.insertShape("diamond"),
    },
    {
      id: "insert:ellipse",
      label: "Add ellipse",
      category: "Insert",
      run: () => host.insertShape("ellipse"),
    },
  );

  for (const kind of FIGURE_KIND_OPTIONS) {
    commands.push({
      id: `insert:figure:${kind.value}`,
      label: `Add ${kind.label.toLowerCase()}`,
      category: "Insert",
      run: () => host.insertFigure({ kind: kind.value }),
    });
  }

  commands.push(
    {
      id: "view:zoomIn",
      label: "Zoom in",
      category: "View",
      shortcut: shortcutFor("view.zoomIn"),
      run: host.zoomIn,
    },
    {
      id: "view:zoomOut",
      label: "Zoom out",
      category: "View",
      shortcut: shortcutFor("view.zoomOut"),
      run: host.zoomOut,
    },
    {
      id: "view:zoomReset",
      label: "Reset zoom",
      category: "View",
      shortcut: shortcutFor("view.zoomReset"),
      run: host.zoomReset,
    },
    {
      id: "view:fit",
      label: "Zoom to fit all elements",
      category: "View",
      shortcut: shortcutFor("view.zoomToFit"),
      run: host.zoomToFit,
    },
    {
      id: "view:zoomToFitViewport",
      label: "Zoom to fit in viewport",
      category: "View",
      shortcut: shortcutFor("view.zoomToFitSelectionInViewport"),
      run: host.zoomToFitSelectionInViewport,
    },
    {
      id: "view:zoomToSelection",
      label: "Zoom to selection",
      category: "View",
      shortcut: shortcutFor("view.zoomToFitSelection"),
      run: host.zoomToFitSelection,
    },
    {
      id: "view:grid",
      label: "Toggle grid",
      category: "View",
      shortcut: shortcutFor("view.grid"),
      run: host.toggleGrid,
    },
    {
      id: "view:snap",
      label: "Toggle snap to objects",
      category: "View",
      shortcut: shortcutFor("view.snap"),
      run: host.toggleObjectsSnap,
    },
    {
      id: "view:focusMode",
      label: "Toggle focus while typing",
      category: "View",
      run: host.toggleFocusMode,
    },
    {
      id: "view:zenMode",
      label: "Toggle zen mode",
      category: "View",
      shortcut: shortcutFor("view.zenMode"),
      run: host.toggleZenMode,
    },
    {
      id: "view:present",
      label: host.more.presentation?.name
        ? FILMS_WORDS.present(host.more.presentation.name)
        : "Present",
      category: "View",
      shortcut: shortcutFor("presentation.enter"),
      run: host.enterPresent,
    },
    ...(host.openRemote
      ? [
          {
            id: "view:remote",
            label: REMOTE_WORDS.open,
            category: "View",
            keywords: ["remote", "phone", "clicker", "presentation", "slides", "qr", "téléphone"],
            run: host.openRemote,
          },
        ]
      : []),
    {
      id: "view:path",
      label: SCENES_LABEL,
      category: "View",
      keywords: ["presentation", "path", "order", "slides", "frames", "prezi", "stops", "board"],
      run: host.openPath,
    },
    ...(host.toggleBand
      ? [
          {
            id: "view:band",
            label: BAND_WORDS.shortcut,
            category: "View" as const,
            // Phrases, where one word is another command's own: "video" plays the film.
            keywords: [
              "timeline",
              "montage",
              "video timeline",
              "strip of the film",
              "scenes along time",
              "length of each scene",
              "order of the scenes",
            ],
            shortcut: shortcutFor("band.toggle"),
            run: host.toggleBand,
          },
        ]
      : []),
  );

  commands.push(
    {
      id: "theme:light",
      label: "Theme: Light",
      category: "Theme",
      run: () => host.pickTheme("light"),
    },
    {
      id: "theme:dark",
      label: "Theme: Dark",
      category: "Theme",
      run: () => host.pickTheme("dark"),
    },
    {
      id: "theme:system",
      label: "Theme: Match system",
      category: "Theme",
      run: () => host.pickTheme("system"),
    },
  );

  commands.push(
    {
      id: "file:export",
      label: "Export…",
      category: "File",
      shortcut: shortcutLabel("CtrlOrCmd+Shift+E"),
      run: host.openExport,
    },
    {
      id: "file:templates",
      label: "Templates…",
      category: "File",
      run: host.openTemplates,
    },
    {
      id: "file:video",
      label: VIDEO_WORDS.newVideo.menu,
      category: "File",
      run: host.openVideo,
    },
    {
      id: "file:traceOver",
      label: TRACE_WORDS.choose,
      category: "File",
      keywords: ["tracing", "trace a photo", "underlay", "reference", "décalquer", "calque"],
      run: host.traceOver,
    },
    ...(host.toggleTracing
      ? [
          {
            id: "view:tracing",
            label: TRACE_WORDS.shortcut,
            category: "View" as const,
            shortcut: shortcutFor("view.tracing"),
            run: host.toggleTracing,
          },
        ]
      : []),
    ...(["stroke", "background"] as const).map((kind) => ({
      id: `board:pick:${kind}`,
      label: EYE_DROP_WORDS.shortcuts[kind],
      category: "Tools" as const,
      shortcut: shortcutFor(kind === "stroke" ? "editor.pickStroke" : "editor.pickBackground"),
      keywords: ["eyedropper", "pipette", "color picker", "choisir une couleur"],
      run: () => host.pickColour(kind),
    })),
    ...(host.nextPiece
      ? [
          {
            id: "editor:nextPiece",
            label: PIECE_WORDS.next,
            category: "Tools" as const,
            shortcut: shortcutFor("editor.nextPiece"),
            keywords: ["piece of the scene", "beat", "morceau de la scène"],
            run: () => host.nextPiece?.(false),
          },
          {
            id: "editor:nextPieceAfterPause",
            label: PIECE_WORDS.nextAfterPause,
            category: "Tools" as const,
            shortcut: shortcutFor("editor.nextPieceAfterPause"),
            keywords: ["wait", "piece after a wait", "morceau après une pause"],
            run: () => host.nextPiece?.(true),
          },
        ]
      : []),
  );

  for (const preset of host.presets) {
    commands.push({
      id: `preset:${preset.id}`,
      label: `Style: ${preset.name}`,
      category: "Style presets",
      run: () => host.applyStylePreset(preset.id),
    });
  }

  commands.push(...moreCommands(host.more));
  return commands.map((command) => {
    const also = ALSO[command.id];
    return also ? { ...command, keywords: [...(command.keywords ?? []), ...also] } : command;
  });
}
