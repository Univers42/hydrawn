import type { FormFactor } from "./formFactor.ts";
import { wordsFor } from "./wordsFor.ts";

/**
 * The one panel: which tabs it has, which one is showing, and which of its sections are
 * folded away.
 *
 * There is one settings panel on the board and no second one. What it shows is a matter
 * of what is selected — the **selection** tab, which is the style panel as it always was —
 * or of the board as a whole — the **board** tab, which holds what used to open a sidebar
 * of its own (the presentation path) and what is still to come (video, chat). A feature
 * that needs settings adds a section to one of the two tabs; it does not add a panel.
 *
 * No oracle: Excalidraw has one flat list of rows and no tabs. The selection tab keeps its
 * rows and their order, so everything `shapeActions.ts` transcribes still reads the same.
 *
 * Pure on purpose. `DrawSurface.svelte` holds the two booleans and the component draws the
 * plan; nothing here measures, and nothing here knows what a section contains.
 */

/** What the selection's tab is called over something drawn by hand. */
export const DRAWING = wordsFor("Drawing", "Dessin");

export type PanelTab = "selection" | "board";

export interface PanelPlan {
  /** Whether the panel is drawn at all. */
  visible: boolean;
  /** The tab that is showing. Meaningless while `visible` is false. */
  tab: PanelTab;
  /** The tabs on offer, in order. One tab is drawn as a heading, not as a choice. */
  tabs: PanelTab[];
}

export interface PanelFacts {
  /** `shapeActions.visible`, held still during a drag: there is something to style. */
  selectionVisible: boolean;
  /** The board tab was asked for — a menu, the palette, the tab itself — and not closed. */
  boardOpen: boolean;
  /** The style rows go ahead of an open board tab, for now: `Look` below. */
  lookFirst: boolean;
  formFactor: FormFactor;
}

/**
 * A desktop draws the panel whenever either tab has something to show, and offers the
 * board tab beside the selection's so it is one click away from any styling.
 *
 * A tablet and a phone style through their own compact chrome (`docs/reference/mobile.md`:
 * the full inspector is never drawn there), so for them the panel is the board tab or it
 * is nothing.
 *
 * The board tab is sticky. A selection made while it is open does not flip the panel back:
 * reordering scenes selects nothing, but clicking the board to look at one does, and a
 * panel that changed under the pointer each time would be the sidebar this replaced. Taking
 * a tool that has a look does (`Look`): its colours were nowhere, behind the other tab.
 */
export function panelPlan({
  selectionVisible,
  boardOpen,
  lookFirst,
  formFactor,
}: PanelFacts): PanelPlan {
  if (formFactor !== "desktop") {
    return boardOpen
      ? { visible: true, tab: "board", tabs: ["board"] }
      : { visible: false, tab: "selection", tabs: [] };
  }
  if (selectionVisible) {
    const tab = boardOpen && !lookFirst ? "board" : "selection";
    return { visible: true, tab, tabs: ["selection", "board"] };
  }
  return boardOpen
    ? { visible: true, tab: "board", tabs: ["board"] }
    : { visible: false, tab: "selection", tabs: [] };
}

/**
 * Whose look the style rows show ahead of an open board tab: that of the tool just taken
 * (`made: null`), then of the thing it made, by its ids, until that thing is let go.
 * `null`: nobody's, and the board tab shows.
 *
 * It tells a tool that ended by itself from Select taken by hand without a clock: a tool
 * that ends leaves what it made selected, and taking Select from a drawing tool leaves
 * nothing selected (`engine/mod.rs` › `set_tool_step`).
 */
export type Look = { made: readonly string[] | null } | null;

/** A tool that draws, writes or fills has just been taken (`isDrawingTool`). */
export const LOOK_OF_TOOL: Look = { made: null };

const sameIds = (one: readonly string[], other: readonly string[]): boolean =>
  one.length === other.length && one.every((id) => other.includes(id));

/** The look after the tool or the selection changed. Never begins one: taking a tool does. */
export function lookAfter(look: Look, now: { draws: boolean; selected: readonly string[] }): Look {
  if (look === null || now.draws) return look;
  if (now.selected.length === 0) return null;
  if (look.made === null) return { made: [...now.selected] };
  return sameIds(look.made, now.selected) ? look : null;
}

/**
 * What the board tab keeps while it is away, handed to the panel that draws it: how far it
 * was rolled, and whether it comes back by itself — then it leaves the focus where it is.
 */
export interface BoardRoll {
  top: number;
  byItself: boolean;
}

/**
 * The tab an arrow key moves to — the WAI-ARIA tabs pattern, without wrapping: two tabs
 * that wrap make Left and Right the same key. `null` for a key that is not the tab row's.
 */
export function nextTab<Tab extends string>(
  tabs: readonly Tab[],
  current: Tab,
  key: string,
): Tab | null {
  const at = tabs.indexOf(current);
  if (at < 0) return null;
  if (key === "ArrowRight") return tabs[Math.min(at + 1, tabs.length - 1)] ?? null;
  if (key === "ArrowLeft") return tabs[Math.max(at - 1, 0)] ?? null;
  if (key === "Home") return tabs[0] ?? null;
  if (key === "End") return tabs[tabs.length - 1] ?? null;
  return null;
}

/** Every section the panel has. A new one is added here, and to the tab that draws it. */
export const PANEL_SECTIONS = [
  "style",
  "animate",
  "scene",
  "arrange",
  "script",
  "scenes",
  "voice",
  "video",
  "library",
  "chat",
] as const;

export type PanelSectionId = (typeof PANEL_SECTIONS)[number];

export const COLLAPSED_KEY = "drawnosaurus:panelCollapsed";

const isSection = (value: unknown): value is PanelSectionId =>
  typeof value === "string" && (PANEL_SECTIONS as readonly string[]).includes(value);

/** The sections folded away, as this browser last left them. Anything unreadable is none. */
export function readCollapsed(
  storage: Pick<Storage, "getItem"> | null | undefined,
): PanelSectionId[] {
  try {
    const parsed: unknown = JSON.parse(storage?.getItem(COLLAPSED_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter(isSection) : [];
  } catch {
    return [];
  }
}

/** A convenience, never a failure: a full or refused store leaves the panel as it is. */
export function keepCollapsed(
  storage: Pick<Storage, "setItem"> | null | undefined,
  collapsed: readonly PanelSectionId[],
): void {
  try {
    storage?.setItem(COLLAPSED_KEY, JSON.stringify(collapsed));
  } catch {
    // Private mode, a full disk, a blocked store.
  }
}

export function toggleSection(
  collapsed: readonly PanelSectionId[],
  section: PanelSectionId,
): PanelSectionId[] {
  return collapsed.includes(section)
    ? collapsed.filter((id) => id !== section)
    : [...collapsed, section];
}
