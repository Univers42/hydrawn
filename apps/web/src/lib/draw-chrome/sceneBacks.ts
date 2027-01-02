/**
 * Which scenes are turned over, and what there is on the back of one
 * (`docs/reference/flip.md`).
 *
 * A scene is a card: its drawing on the front, what is said over it on the back. Which are
 * turned is this page's, for this visit — not in the drawing, not told to the room — so an
 * undo turns none and a colleague sees her own. Where a card *is* comes from the engine
 * (`sceneBoxes`); nothing here works a place out.
 *
 * No oracle: Excalidraw has no scenes.
 */
import type { SceneBox } from "@osionos/draw-engine/types";
import { DOUBLE_CLICK_MS } from "./canvasPick.ts";

export interface Turned {
  /** Turned one by one, in the order they were: each stays until it is turned back. */
  own: ReadonlySet<string>;
  /** Turned by the command for all of them, which is what turns these back. */
  together: ReadonlySet<string>;
}

export const NONE_TURNED: Turned = { own: new Set(), together: new Set() };

export function isTurned({ own, together }: Turned, id: string): boolean {
  return own.has(id) || together.has(id);
}

export function anyTurned({ own, together }: Turned): boolean {
  return own.size + together.size > 0;
}

/**
 * The scenes that lie, however deep, in one that is turned over: under its card with all
 * they hold, whichever side of their own is up.
 */
export function underCards(
  boxes: readonly Pick<SceneBox, "id" | "within">[],
  turned: Turned,
): ReadonlySet<string> {
  const under = new Set<string>();
  if (!anyTurned(turned)) return under;
  const within = new Map(boxes.map((box) => [box.id, box.within]));
  for (const { id } of boxes) {
    // Each looked at once: frames that say they are in each other are no way out of here.
    const seen = new Set([id]);
    for (let outer = within.get(id); outer != null && !seen.has(outer); outer = within.get(outer)) {
      if (isTurned(turned, outer)) {
        under.add(id);
        break;
      }
      seen.add(outer);
    }
  }
  return under;
}

/** One scene, turned over or back. */
export function turnOne(turned: Turned, id: string): Turned {
  const own = new Set(turned.own);
  const together = new Set(turned.together);
  const back = own.delete(id);
  if (!together.delete(id) && !back) own.add(id);
  return { own, together };
}

/** Whether every one of `ids` is turned over: the command for all of them then turns back. */
export function allTurned(turned: Turned, ids: readonly string[]): boolean {
  return ids.length > 0 && ids.every((id) => isTurned(turned, id));
}

/**
 * Every scene, turned over; or back, once every one is. A scene she had turned by itself stays
 * as she left it — unless there is no other, when the command would do nothing at all.
 *
 * It is about the scenes there are: one made afterwards shows its front, to be drawn on.
 */
export function turnAll(turned: Turned, ids: readonly string[]): Turned {
  if (!allTurned(turned, ids)) {
    return { own: turned.own, together: new Set(ids) };
  }
  if (ids.every((id) => turned.own.has(id))) return NONE_TURNED;
  return { own: turned.own, together: new Set() };
}

/** Which way each card that is turning now goes: to its back, or to its front. */
export type Turning = ReadonlyMap<string, "over" | "back">;
export const NONE_TURNING: Turning = new Map();

/** How long a card takes to turn; `SceneBacks.svelte` turns it in the same time. */
export const TURN_MS = 250;

/** More cards than this at once fade: a picture of each front is one more to paint. */
const TURNS_AT_MOST = 24;

/** The cards in sight that change sides from `before` to `after`. */
export function turningNow(before: Turned, after: Turned, inSight: readonly string[]): Turning {
  return new Map(
    inSight.flatMap((id) => {
      const over = isTurned(after, id);
      return over === isTurned(before, id) ? [] : [[id, over ? "over" : "back"] as const];
    }),
  );
}

export const turnsAsOne = (turning: Turning): boolean => turning.size > TURNS_AT_MOST;

/** A frame narrower than this on the screen has no room over it for the button. */
const ROOM_FOR_BUTTON = { mouse: 48, touch: 72 } as const;

/** The button's square and how far after the name it is, as `SceneBacks.svelte` has them. */
export const BUTTON = { gap: 6, size: { mouse: 22, touch: 32 } } as const;

/**
 * The scenes on the screen that have the button beside their name. Not where something is
 * drawn, which the button would take the press of; but one turned over keeps it, to go back.
 */
export function turners(
  boxes: readonly SceneBox[],
  pointer: "mouse" | "touch",
  drawnBeside: ReadonlySet<string>,
  turned: Turned,
): SceneBox[] {
  return boxes.filter(
    (box) =>
      box.visible &&
      box.width >= ROOM_FOR_BUTTON[pointer] &&
      (!drawnBeside.has(box.id) || isTurned(turned, box.id)),
  );
}

/** A scene that is turned over, as its back shows it. */
export interface Card {
  box: SceneBox;
  /** What is said over it; empty when nobody wrote anything yet. */
  note: string;
  /** What it shows, in her words; empty like the note. */
  about: string;
  /** How long it lasts by the engine's plan; `null` until that is read. */
  lengthMs: number | null;
  /** Whether it has a recorded voice. */
  voiced: boolean;
  /** Who else in the room has the scene, by name. */
  holder: string | null;
}

/** How much of the back there is room for, by the size of the card on the screen. */
export type Detail = "whole" | "words" | "number" | "blank";

export interface BackLook {
  detail: Detail;
  /** In pixels, whatever the zoom: of what is said, of what it shows, of the line over them,
   *  and round them. */
  words: number;
  aside: number;
  head: number;
  pad: number;
  /** Lines of words there is room for, where only the first are shown. */
  lines: number;
}

/** Nothing on a card is written smaller than this. */
export const SMALLEST_PX = 12;
/** The room each asks for: to write on, for its first words, for its number. */
const WHOLE = { width: 240, height: 170 } as const;
const FIRST_WORDS = { width: 92, height: 36 } as const;
const NUMBER = 20;
/** The least and the most the words of a whole card are. */
const WORDS = { least: 15, most: 72 } as const;
const LINE = 1.4;
/** How much of the height under its first line is for what is said (`SceneBacks.svelte`). */
const SAID = 0.6;

const between = (least: number, value: number, most: number): number =>
  Math.round(Math.max(least, Math.min(value, most)));

/**
 * How the back is set: the type as large as its words leave room for, and as the card gets
 * smaller its first words, then its number, then paper — never type too small to read.
 *
 * ponytail: `letters` are counted and not measured, at about half as wide as they are tall.
 * A sentence of wide letters or long words is set a little too large and its end is past the
 * foot of the card, where it is reached by writing on it; measuring it would be a layout for
 * each card at each step of a zoom.
 */
export function backLook(
  { width, height }: { width: number; height: number },
  letters: number,
  writing = false,
): BackLook {
  // By its height too: on one long and low they are not to take the place of the words.
  const pad = between(10, Math.min(width * 0.045, height * 0.08), 40);
  const head = between(SMALLEST_PX, Math.min(width / 30, height / 14), 22);
  const aside = between(13, width / 34, 20);
  const size = { head, pad, aside, lines: 0 };
  if (writing || (width >= WHOLE.width && height >= WHOLE.height)) {
    const high = Math.max(0, height - 2 * pad - 2 * head) * SAID;
    const room = Math.max(0, width - 2 * pad) * high;
    const fits = Math.sqrt(room / (Math.max(letters, 20) * 0.5 * LINE * 1.5));
    const most = Math.min(width / 10, height / 7, WORDS.most);
    return {
      ...size,
      detail: "whole",
      words: between(WORDS.least, Math.min(fits, most), WORDS.most),
    };
  }
  if (width >= FIRST_WORDS.width && height >= FIRST_WORDS.height) {
    const lines = Math.max(1, Math.floor((height - 16) / (13 * 1.3)));
    return { ...size, detail: "words", words: 13, lines };
  }
  const least = Math.min(width, height);
  if (least < NUMBER) return { ...size, detail: "blank", words: 0 };
  return { ...size, detail: "number", words: between(SMALLEST_PX, least * 0.5, 40) };
}

/**
 * How much of a card the view comes close for, when it is too small to be written on: what is
 * said then has five lines, and what it shows two. Under a card that has room (`WHOLE`) there is
 * no coming close, so it is more than that: come close to, it is not at the limit.
 */
export const WRITING = { width: 320, height: 240 } as const;

/** Whether she can write on the card where it is, and see what she writes. */
export function roomToWrite({ clear, sheet }: Pick<SceneBox, "clear" | "sheet">): boolean {
  return clear && backLook(sheet, 0).detail === "whole";
}

/** The two parts of a back: what is said in the scene, and what it shows. */
export type Part = "note" | "about";

/** What a card says beside its place, by the scene's id. */
export interface CardFacts {
  rows: readonly { frameId: string; note: string; about: string; lengthMs: number }[];
  /** Words typed for a scene somebody else has, which wait to be written: of either part. */
  waiting: (id: string, part: Part) => string | undefined;
  voiced: (id: string) => boolean;
  holder: (id: string) => string | null;
}

/** The cards to draw: every scene that is turned, or turning, with some of it on the screen. */
export function cardsOf(
  boxes: readonly SceneBox[],
  turned: Turned,
  { rows, waiting, voiced, holder }: CardFacts,
  turning: Turning = NONE_TURNING,
): Card[] {
  const said = new Map(rows.map((row) => [row.frameId, row]));
  return boxes
    .filter((box) => box.visible && (isTurned(turned, box.id) || turning.has(box.id)))
    .map((box) => ({
      box,
      note: waiting(box.id, "note") ?? said.get(box.id)?.note ?? "",
      about: waiting(box.id, "about") ?? said.get(box.id)?.about ?? "",
      lengthMs: said.get(box.id)?.lengthMs ?? null,
      voiced: voiced(box.id),
      holder: holder(box.id),
    }));
}

/**
 * Whether a press on a card is the card's. The hand moves the board and the laser points at
 * it from anywhere; and where the engine offers to resize, the scene is resized.
 */
export function cardTakes(tool: string, cursor: string): boolean {
  return tool !== "hand" && tool !== "laser" && !cursor.endsWith("-resize");
}

/** A press on a card that ends this near to where it began was a click: it writes. */
const CLICK_PX = 6;

export function isCardClick(from: { x: number; y: number }, to: { x: number; y: number }): boolean {
  return Math.hypot(to.x - from.x, to.y - from.y) <= CLICK_PX;
}

/** A click that began the writing on card `id`, in the part `part`, and when. */
export interface CardClick {
  id: string;
  part: Part;
  x: number;
  y: number;
  at: number;
}

/**
 * Whether a press at `point` is the second of a double one on a card. A small card has left
 * from under the pointer by then, coming close to be written on, and the press would be the
 * board's: the writing over, and a text opened where the card was.
 */
export function isSecondPress(
  first: CardClick | null,
  point: { x: number; y: number },
  now: number,
): first is CardClick {
  return first !== null && now - first.at <= DOUBLE_CLICK_MS && isCardClick(first, point);
}

/** Draw, erase, point or select with a loop: a press of theirs takes hold of nothing. */
const MOVES_NO_SCENE: ReadonlySet<string> = new Set([
  "freedraw",
  "autoshape",
  "eraser",
  "laser",
  "lasso",
]);

/**
 * Whether a press made with this tool can move a scene or a page on the board, so that where
 * they are is read again at its every move. Yes for a tool that is not on the list: one that
 * was forgotten costs a little time, and not a card left behind by its scene.
 */
export function mayMoveScenes(pressedWith: string): boolean {
  return !MOVES_NO_SCENE.has(pressedWith);
}

/**
 * The card Escape turns back: the scene that is selected, or with nothing selected the last
 * she turned by itself. `null` leaves the key to whatever is next.
 */
export function cardToTurnBack(
  turned: Turned,
  selected: readonly string[],
  there: (id: string) => boolean,
): string | null {
  if (selected.length > 1) return null;
  const [only] = selected;
  if (only !== undefined) return isTurned(turned, only) ? only : null;
  return [...turned.own].filter(there).at(-1) ?? null;
}

export const ROOM_FOR_TAG = 72;
export function tagged(
  scenes: readonly SceneBox[],
  buttons: ReadonlySet<string>,
  drawnBeside: ReadonlySet<string>,
  pointer: "mouse" | "touch",
) {
  return new Map(
    scenes.flatMap((box) =>
      box.film &&
      !drawnBeside.has(box.id) &&
      box.width -
        box.nameWidth -
        (buttons.has(box.id) ? BUTTON.size[pointer] + BUTTON.gap : 0) -
        BUTTON.gap >=
        ROOM_FOR_TAG
        ? [[box.id, box.film] as const]
        : [],
    ),
  );
}
