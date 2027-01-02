/**
 * The rows of the panel as places to go to: which there are for what is selected, and the
 * control of each that takes the keys — for "Go to …" in Find a command and for M
 * (`docs/reference/shortcuts.md` › "Keys for a film").
 *
 * A place is named as the panel names its row (`InspectorRow.svelte`'s `data-label`), so it
 * is never a second word for the same thing.
 */
import { ANIMATE_WORDS } from "./animateWords.ts";
import { DRAW_WORDS } from "./drawWords.ts";
import { FONT_WORDS } from "./fontWords.ts";
import { PIECE_WORDS } from "./pieces.ts";
import { TRACE_WORDS } from "./traceWords.ts";
import { SOUND_WORDS } from "../sound/words.ts";
import { LIBRARY_WORDS } from "../library/words.ts";
import { VIDEO_WORDS } from "../video/words.ts";
import type { PanelSectionId } from "./panelTabs.ts";
import type { ShapeActions } from "./shapeActions.ts";

export interface PanelPlace {
  id: string;
  /** What it is called after "Go to". */
  name: string;
  section: PanelSectionId;
  /** The row's own label, where the place is one row; its section otherwise. */
  row?: string;
  /** The one control meant, where it is not the row's first. */
  control?: string;
}

/** The sections that are the board's and not the selection's. */
const OF_THE_BOARD: readonly PanelSectionId[] = [
  "script",
  "scenes",
  "voice",
  "video",
  "library",
  "chat",
];

export const ofTheBoard = (place: Pick<PanelPlace, "section">): boolean =>
  OF_THE_BOARD.includes(place.section);

import { FILMS_WORDS } from "./filmsWords.ts";
export interface PlaceFacts {
  filmRow?: boolean;
  /** The style rows, where the panel draws them: a desktop with something to style. */
  can: ShapeActions | null;
  /** The selection is in a scene and can be animated; it is a scene. */
  animate: boolean;
  scene: boolean;
  /** What is selected has an angle, which the panel then shows. */
  turned: boolean;
  /** How many things are selected, and whether they are one group. */
  count: number;
  group: boolean;
  /** The board tab's sections that are drawn (`DrawSurface.svelte` › `stepSections`). */
  board: readonly PanelSectionId[];
}

/** The style rows, in the panel's order: `[id, the row's label, when it is drawn]`. */
const STYLE_ROWS: readonly (readonly [string, string, keyof ShapeActions])[] = [
  ["fillStyle", "Fill style", "fill"],
  ["width", DRAW_WORDS.width.label, "strokeWidth"],
  ["pressure", DRAW_WORDS.pressure.label, "pressure"],
  ["smoothing", DRAW_WORDS.smoothing.label, "smoothing"],
  ["strokeStyle", "Stroke style", "strokeStyle"],
  ["sloppiness", "Sloppiness", "sloppiness"],
  ["edges", "Edges", "roundness"],
  ["arrowType", "Arrow type", "arrowType"],
  ["shape", "Shape", "figureKind"],
  ["sides", "Sides", "figureSides"],
  ["ratio", "Ratio", "figureRatio"],
  ["fontFamily", "Font family", "text"],
  ["fontSize", DRAW_WORDS.fontSize.label, "text"],
  ["fontWeight", FONT_WORDS.weight.label, "text"],
  ["letterSpacing", FONT_WORDS.spacing.label, "text"],
  ["letterWidth", FONT_WORDS.width.label, "text"],
  ["wrap", "Text wrap", "wrap"],
  ["arrowheads", "Arrowheads", "arrowheads"],
  ["opacity", "Opacity", "opacity"],
  ["tracing", TRACE_WORDS.title, "tracing"],
  ["piece", PIECE_WORDS.title, "nextPiece"],
];

/** The room's chat: its box to write in, or Share where there is nobody to write to. */
export const CHAT_PLACE: PanelPlace = {
  id: "chat",
  name: "Chat",
  section: "chat",
  control: "textarea, .share",
};

/** Every place there is now, in the panel's order. */
export function panelPlaces(facts: PlaceFacts): PanelPlace[] {
  const { can } = facts;
  const places: PanelPlace[] = [];
  const add = (section: PanelSectionId, id: string, row: string, name = row): void => {
    places.push({ id, name, section, row });
  };
  if (can) {
    add("style", "presets", "Presets");
    for (const [id, label, when] of STYLE_ROWS) if (can[when]) add("style", id, label);
    if (facts.turned) add("style", "angle", DRAW_WORDS.angle.label);
  }
  if (facts.animate) {
    const words = ANIMATE_WORDS;
    // With a drawing tool in hand it is a row of the style: the same thing, named once.
    if (can?.pieceOf && !can.nextPiece) add("animate", "piece", PIECE_WORDS.title);
    add("animate", "appears", words.enter.label);
    add("animate", "moves", words.motion.names[0].kinds);
    add("animate", "readyMade", words.presets.label);
    add("animate", "speed", words.speed.label, words.speed.aria);
    add("animate", "start", words.start.label, words.start.aria);
    add("animate", "stays", words.stays.label);
    add("animate", "joint", words.joint.label);
    add("animate", "acts", words.acts.label);
  }
  if (facts.scene) {
    const words = ANIMATE_WORDS.scene;
    if (facts.filmRow) add("scene", "sceneFilm", FILMS_WORDS.in.label, FILMS_WORDS.in.place);
    add("scene", "sceneHold", words.hold.label);
    add("scene", "sceneNext", words.next.label);
    add("scene", "sceneShows", words.shows.label);
    add("scene", "sceneRhythm", words.rhythm.label);
    add("scene", "sceneEnter", words.enter.label);
    add("scene", "scenePen", words.pen.label);
  }
  if (can) {
    if (can.layers) add("arrange", "layers", "Layers");
    if (facts.count >= 2 || facts.group) add("arrange", "group", "Group");
    if (can.align) add("arrange", "align", "Align");
    if (can.distribute) add("arrange", "distribute", "Distribute");
  }
  // The scenes are "Scenes…", which has been a command of its own since before this list.
  const board: readonly (readonly [PanelSectionId, string])[] = [
    ["script", VIDEO_WORDS.script.title],
    ["voice", SOUND_WORDS.title],
    ["video", "Video"],
    ["library", LIBRARY_WORDS.title],
    ["chat", CHAT_PLACE.name],
  ];
  for (const [section, name] of board) {
    if (!facts.board.includes(section)) continue;
    places.push(section === "chat" ? CHAT_PLACE : { id: section, name, section });
  }
  return places;
}

/** The keys of a row go to the choice in force, or to its first control. */
const IN_FORCE = '[role="radio"][tabindex="0"], [aria-checked="true"], [aria-pressed="true"]';
const ANY = 'input:not([tabindex="-1"]), textarea, select, button';

const usable = (control: HTMLElement): boolean =>
  !(control as HTMLButtonElement).disabled && control.getClientRects().length > 0;

function controlIn(part: Element | null, selector: string): HTMLElement | null {
  return [...(part?.querySelectorAll<HTMLElement>(selector) ?? [])].find(usable) ?? null;
}

/** The control of `place` that takes the keys, once the panel has drawn it. */
export function placeControl(root: ParentNode, place: PanelPlace): HTMLElement | null {
  // A tablet's popover and a phone's sheet have the same rows and no section round them.
  const section =
    root.querySelector(`#panel-section-${place.section}`) ??
    root.querySelector('[role="dialog"].draw-panel');
  if (!section) return null;
  if (place.control) return controlIn(section, place.control);
  if (place.row === undefined) return controlIn(section, ANY);
  const rows = [...section.querySelectorAll<HTMLElement>("[data-label]")];
  // "Opacity — 40%": a row that says its value says its name first.
  const row = rows.find((each) => each.dataset.label?.split(" — ")[0] === place.row) ?? null;
  return controlIn(row, IN_FORCE) ?? controlIn(row, ANY);
}

/** The heading of the section: where the keys go when a place never came to be drawn. */
export const placeHeading = (
  root: ParentNode,
  place: Pick<PanelPlace, "section">,
): HTMLElement | null =>
  root.querySelector<HTMLElement>(`[aria-controls="panel-section-${place.section}"]`);

/**
 * Gives the keys to what `find` finds, as soon as it is on the page: a panel that opens, a
 * section that unfolds and a download that is still being worked out each draw it later.
 * `frames` is how long is waited for it; `otherwise` has them then.
 */
export function focusWhenThere(
  find: () => HTMLElement | null,
  otherwise: () => HTMLElement | null = () => null,
  frames = 40,
): void {
  // Always a frame later: what asked for it — a list that closes — gives the keys back
  // first, and a place that was asked for is where they end.
  requestAnimationFrame(() => {
    const control = find();
    if (control) control.focus();
    else if (frames > 0) focusWhenThere(find, otherwise, frames - 1);
    else otherwise()?.focus();
  });
}
