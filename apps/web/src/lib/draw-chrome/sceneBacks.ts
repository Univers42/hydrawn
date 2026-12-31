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
    return { own: turned.own, together: new Set(ids.filter((id) => !turned.own.has(id))) };
  }
  if (ids.every((id) => turned.own.has(id))) return NONE_TURNED;
  return { own: turned.own, together: new Set() };
}

/** A frame narrower than this on the screen has no room over it for the button. */
const ROOM_FOR_BUTTON = { mouse: 48, touch: 72 } as const;

/** The scenes on the screen that have the button beside their name. */
export function turners(boxes: readonly SceneBox[], pointer: "mouse" | "touch"): SceneBox[] {
  return boxes.filter((box) => box.visible && box.width >= ROOM_FOR_BUTTON[pointer]);
}

/** A scene that is turned over, as its back shows it. */
export interface Card {
  box: SceneBox;
  /** What is said over it; empty when nobody wrote anything yet. */
  note: string;
  /** How long it lasts by the engine's plan; `null` until that is read. */
  lengthMs: number | null;
  /** Whether it has a recorded voice. */
  voiced: boolean;
  /** Who else in the room has the scene, by name. */
  holder: string | null;
}

/** On a card smaller than this on the screen there is no room to write. */
export const WRITES_FROM = { width: 240, height: 130 } as const;

/** What a card says beside its place, by the scene's id. */
export interface CardFacts {
  rows: readonly { frameId: string; note: string; lengthMs: number }[];
  /** Words typed for a scene somebody else has, which wait to be written. */
  waiting: (id: string) => string | undefined;
  voiced: (id: string) => boolean;
  holder: (id: string) => string | null;
}

/** The cards to draw: every turned scene with some of it on the screen. */
export function cardsOf(
  boxes: readonly SceneBox[],
  turned: Turned,
  { rows, waiting, voiced, holder }: CardFacts,
): Card[] {
  const said = new Map(rows.map((row) => [row.frameId, row]));
  return boxes
    .filter((box) => box.visible && isTurned(turned, box.id))
    .map((box) => ({
      box,
      note: waiting(box.id) ?? said.get(box.id)?.note ?? "",
      lengthMs: said.get(box.id)?.lengthMs ?? null,
      voiced: voiced(box.id),
      holder: holder(box.id),
    }));
}

/**
 * The card at a point of the screen, the one on top where two lie over each other. The back
 * covers its whole frame, so a press there is on the card and on nothing drawn under it.
 */
export function cardAt(cards: Iterable<Card>, x: number, y: number): Card | null {
  let top: Card | null = null;
  for (const card of cards) {
    const { box } = card;
    const inside = x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;
    if (inside && (top === null || box.layer > top.box.layer)) top = card;
  }
  return top;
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
