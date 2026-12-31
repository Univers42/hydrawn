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
}

export const NONE_TURNED: Turned = { own: new Set() };

export function isTurned(turned: Turned, id: string): boolean {
  return turned.own.has(id);
}

/** One scene, turned over or back. */
export function turnOne(turned: Turned, id: string): Turned {
  const own = new Set(turned.own);
  if (!own.delete(id)) own.add(id);
  return { own };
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
}

/** The cards to draw: every turned scene with some of it on the screen. */
export function cardsOf(
  boxes: readonly SceneBox[],
  turned: Turned,
  rows: readonly { frameId: string; note: string; lengthMs: number }[],
  voiced: (id: string) => boolean,
): Card[] {
  const said = new Map(rows.map((row) => [row.frameId, row]));
  return boxes
    .filter((box) => box.visible && isTurned(turned, box.id))
    .map((box) => ({
      box,
      note: said.get(box.id)?.note ?? "",
      lengthMs: said.get(box.id)?.lengthMs ?? null,
      voiced: voiced(box.id),
    }));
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
