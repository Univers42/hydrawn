/**
 * Picking a place on the canvas for the panel: "Place its joint", "Add a joint along
 * it…", "Pin it to…", "Point it at…", "Move it to…", "Reach for…"
 * (`docs/reference/rig.md` › "The panel").
 *
 * A button in the panel starts it, and the next click on the board is not a click of the
 * tool in hand: it is where the joint goes, what the thing is pinned to, where an act
 * points or takes it. The engine owns what that click means — it is handed the pointer's
 * canvas pixels and nothing this file worked out (`setJointAt`, `cutJointAt`, `pinToAt`,
 * `aimActAt`, `moveActTo`, `reachActAt`). What is here is only **whose click it is**: a
 * state, and what each thing that can happen to it does. No DOM, no engine, no clock of its own, so every rule is a
 * line of `canvasPick.test.ts`; `DrawSurface.svelte` holds one `PickState` and asks.
 *
 * The rules, each of which a first try got wrong:
 *
 * - **Only the primary button is claimed.** The host hands every button but the right and
 *   the middle to the callback; a claimed pen-eraser press would strand the eraser tool.
 * - **The click is the release**, where it is let go. A second finger on a phone takes
 *   the press for a pinch (`holdPick`), and the pinch's last lift is then nobody's click;
 *   a release that never reached the canvas is not a click either.
 * - **A joint on a stroke keeps it going, along the stroke.** `setJointAt` answers
 *   `"end"` when the joint landed on an end of a stroke that can be cut, and `"cut"` when
 *   the click cut one in two; the far piece is then selected. Either way the clicks that
 *   follow are the joints **along** it — shoulder, elbow, wrist — and each is
 *   `cutJointAt`, which cuts or does nothing. That selection change is the engine's own
 *   and must not end what it continues, so selection events are not read between the
 *   release and the answer (`held`).
 * - **A click along it that cuts nothing is the last, and changes nothing.** It used to be
 *   `setJointAt` again, which carried the wrist just made off to wherever a person
 *   clicked to be done.
 * - **Any other change of selection ends it**, compared by the ids: a pinch and a long
 *   press each drop the selection and put it back, which is two events and no change.
 * - **Two quick clicks are a double-click**, which the board answers by opening a text or
 *   a line's points. One that ends on a picked click is swallowed.
 *
 * No oracle: Excalidraw picks nothing off the canvas for a panel.
 */
import type { JointPlaced } from "@osionos/draw-engine/types";

/** What a button of the panel asks the next click for. */
export type PickRequest =
  | { kind: "joint" }
  | { kind: "along" }
  | { kind: "pin" }
  | { kind: "aim"; act: number }
  | { kind: "move"; act: number }
  | { kind: "reach"; act: number };

/**
 * What the next click is for.
 *
 * `"joint"` is the first click of "Place its joint" and "Move the joint": the joint goes
 * where it lands. `"along"` is every click after a joint is on a stroke, and the click
 * of "Add a joint along it…": it cuts the stroke there, or does nothing. `cuts` is how
 * many joints this run has cut a stroke at, and `onEnd` whether it began with a joint put
 * on the stroke's end.
 */
export type Picking =
  | { kind: "joint" }
  | { kind: "along"; cuts: number; onEnd: boolean }
  | { kind: "pin" }
  | { kind: "aim"; act: number }
  | { kind: "move"; act: number }
  | { kind: "reach"; act: number };

export interface PickState {
  picking: Picking | null;
  /** What was selected when it began, and after each cut: another selection ends it. */
  ids: readonly string[];
  /** A primary press on the board has been claimed; its release is the click. */
  armed: boolean;
  /**
   * Selection events are not read: the engine is changing the selection on this pick's
   * own account, or a gesture has dropped it and is about to put it back.
   */
  held: boolean;
  /** When the last picked click was acted on, on the caller's clock. */
  actedAt: number | null;
}

export const IDLE_PICK: PickState = {
  picking: null,
  ids: [],
  armed: false,
  held: false,
  actedAt: null,
};

/** How long after a picked click a double-click is still that click's, in milliseconds. */
export const DOUBLE_CLICK_MS = 500;

/** Whether `picking` is what `request` asks for: the button that started it is pressed. */
export function samePick(picking: Picking | null, request: PickRequest): boolean {
  if (picking === null || picking.kind !== request.kind) return false;
  if ("act" in picking) return picking.act === (request as { act: number }).act;
  return true;
}

/** The same ids in any order. A selection names each of its elements once. */
function sameIds(one: readonly string[], other: readonly string[]): boolean {
  if (one.length !== other.length) return false;
  const others = new Set(other);
  return one.every((id) => others.has(id));
}

/**
 * A button of the panel is pressed. The one that started the picking under way ends it,
 * with nothing done; any other starts its own, for what is selected now.
 */
export function startPick(
  state: PickState,
  request: PickRequest,
  ids: readonly string[],
): PickState {
  if (samePick(state.picking, request)) return cancelPick(state);
  const picking: Picking =
    request.kind === "along" ? { kind: "along", cuts: 0, onEnd: false } : { ...request };
  return { ...state, picking, ids: [...ids], armed: false, held: false };
}

/** Escape, a right-click, another tool, the show starting: over, with nothing done. */
export function cancelPick(state: PickState): PickState {
  return { ...state, picking: null, ids: [], armed: false, held: false };
}

/**
 * A press on the board. `claim` is what the host's pointer callback returns: `true` and
 * the engine never hears of the press, so it selects, draws and drags nothing.
 */
export function pressPick(
  state: PickState,
  press: { button: number },
): { state: PickState; claim: boolean } {
  if (state.picking === null || press.button !== 0) return { state, claim: false };
  return { state: { ...state, armed: true }, claim: true };
}

/** The click a release makes: what it is for, and where, in the canvas's pixels. */
export interface PickedClick {
  picking: Picking;
  x: number;
  y: number;
}

/**
 * The release of a press. A claimed one that really was let go on the board is the click,
 * and from here until `settlePick` the selection is the engine's to change. `type` is the
 * event's: the host also ends a gesture whose release it never saw, on whatever event
 * showed it, and that is the end of a press and no click.
 */
export function releasePick(
  state: PickState,
  release: { type: string; x: number; y: number },
): { state: PickState; click: PickedClick | null } {
  if (state.picking === null || !state.armed) return { state, click: null };
  if (release.type !== "pointerup") return { state: { ...state, armed: false }, click: null };
  return {
    state: { ...state, armed: false, held: true },
    click: { picking: state.picking, x: release.x, y: release.y },
  };
}

/** What the engine answered a picked click. */
export type PickAnswer = JointPlaced | boolean;

/** The engine's six calls a click can end in, as `engine/src/engine.ts` has them. */
export interface PickEngine {
  setJointAt(sx: number, sy: number): JointPlaced;
  cutJointAt(sx: number, sy: number): boolean;
  pinToAt(sx: number, sy: number): boolean;
  aimActAt(index: number, sx: number, sy: number): boolean;
  moveActTo(index: number, sx: number, sy: number): boolean;
  reachActAt(index: number, sx: number, sy: number): boolean;
}

/** Hands the click to the engine: the pointer's own pixels, and nothing worked out here. */
export function applyPick(engine: PickEngine, click: PickedClick): PickAnswer {
  const { picking, x, y } = click;
  switch (picking.kind) {
    case "joint":
      return engine.setJointAt(x, y);
    case "along":
      return engine.cutJointAt(x, y);
    case "pin":
      return engine.pinToAt(x, y);
    case "aim":
      return engine.aimActAt(picking.act, x, y);
    case "move":
      return engine.moveActTo(picking.act, x, y);
    case "reach":
      return engine.reachActAt(picking.act, x, y);
  }
}

/**
 * What a picking goes on as once the engine has answered its click, `null` when that
 * click was the last: a joint put on the end of a stroke, or a stroke cut, is followed
 * by the joints along it.
 */
function goesOn(picking: Picking | null, answer: PickAnswer): Picking | null {
  if (picking?.kind === "joint") {
    if (answer === "cut") return { kind: "along", cuts: 1, onEnd: false };
    if (answer === "end") return { kind: "along", cuts: 0, onEnd: true };
  }
  if (picking?.kind === "along" && answer === true) {
    return { kind: "along", cuts: picking.cuts + 1, onEnd: picking.onEnd };
  }
  return null;
}

/**
 * The engine has answered. A joint on a stroke goes on along it — after a cut, along the
 * far piece, which is what `ids`, the selection as it is now, holds; anything else is the
 * end of it.
 */
export function settlePick(
  state: PickState,
  answer: PickAnswer,
  ids: readonly string[],
  now: number,
): PickState {
  const picking = goesOn(state.picking, answer);
  if (picking === null) return { ...cancelPick(state), actedAt: now };
  return { picking, ids: [...ids], armed: false, held: false, actedAt: now };
}

/** The selection changed. Someone else's change ends the picking, with nothing done. */
export function selectionPick(state: PickState, ids: readonly string[]): PickState {
  if (state.picking === null || state.held || sameIds(state.ids, ids)) return state;
  return cancelPick(state);
}

/**
 * A gesture is about to drop the selection and put it back — a second finger, a long
 * press. The press it interrupts is no longer a click, and what the selection does until
 * `resumePick` is not read.
 */
export function holdPick(state: PickState): PickState {
  if (state.picking === null) return state;
  return { ...state, armed: false, held: true };
}

/** The gesture is done: the picking goes on if what is selected is what was. */
export function resumePick(state: PickState, ids: readonly string[]): PickState {
  if (state.picking === null) return state;
  return selectionPick({ ...state, held: false }, ids);
}

/**
 * Whether a double-click on the board is a picked click's second half, and so not the
 * board's to open an editor on: while picking, and for a moment after a click was picked.
 */
export function swallowsDoubleClick(state: PickState, now: number): boolean {
  if (state.picking !== null) return true;
  return state.actedAt !== null && now - state.actedAt <= DOUBLE_CLICK_MS;
}

/** The cursor over the board while picking; `null` leaves it to the tool and the hover. */
export function pickCursor(state: PickState): "crosshair" | null {
  return state.picking === null ? null : "crosshair";
}

/**
 * The act whose pose the board shows for a picking, `null` when it shows none: the act
 * being pointed or moved, as it will be. The rows show a pose under a pointer or the
 * focus, and a finger is neither — and a phone's sheet is shut by then — so the picking
 * says it.
 */
export function pickPose(picking: Picking | null): number | null {
  return picking !== null && "act" in picking ? picking.act : null;
}

/** Whether the pose of act `index` stays on the board: its own pointing is under way. */
export function pickHoldsPose(picking: Picking | null, index: number): boolean {
  return pickPose(picking) === index;
}

/**
 * What the bar over the board says while picking. With a pointer and a keyboard, Esc is
 * the way out of each and the bar says so; `"tap"` is for a phone or a tablet, which has
 * no Esc — the bar there carries a button, named by `pickLeave`.
 */
export function pickHint(picking: Picking, by: "click" | "tap" = "click"): string {
  const press = by === "tap" ? "Tap" : "Click";
  const leave = (word: string): string => (by === "tap" ? "" : ` — Esc to ${word}`);
  switch (picking.kind) {
    case "joint":
      return `${press} where it turns${leave("cancel")}`;
    case "along":
      if (picking.cuts > 0) return `Cut there. ${press} the next joint along it${leave("finish")}`;
      return picking.onEnd
        ? `Its joint is on that end. ${press} the next joint along it${leave("finish")}`
        : `${press} on its line, where the next joint is${leave("cancel")}`;
    case "pin":
      return `${press} what it is pinned to${leave("cancel")}`;
    case "aim":
      return `${press} where it points${leave("cancel")}`;
    case "move":
      return `${press} where it goes${leave("cancel")}`;
    case "reach":
      return `${press} what it reaches for${leave("cancel")}`;
  }
}

/**
 * What the button that leaves a picking says. Once a joint has been placed or a stroke
 * cut, leaving undoes nothing: it is done, not cancelled.
 */
export function pickLeave(picking: Picking): "Cancel" | "Done" {
  return picking.kind === "along" && (picking.cuts > 0 || picking.onEnd) ? "Done" : "Cancel";
}

/** What to tell a person whose click the engine could do nothing with; `null` when it did. */
export function pickRefusal(picking: Picking, answer: PickAnswer): string | null {
  if (answer !== null && answer !== false) return null;
  switch (picking.kind) {
    case "joint":
      return "A joint cannot be put there.";
    case "along":
      // The click that ends a run of joints is a way of being done, and no mistake.
      return picking.cuts > 0 || picking.onEnd
        ? null
        : "That is not on its line, away from both ends: nothing was cut.";
    case "pin":
      return "There is nothing there to pin it to.";
    case "aim":
      return "It cannot be pointed there.";
    case "move":
      return "It cannot be moved there.";
    case "reach":
      return "It cannot reach: it is not pinned to something with a joint.";
  }
}

/**
 * What to tell a person whose click was done and left something they cannot see; `null`
 * when there is nothing to say. `outOfScene` is the engine's answer once the pose is
 * shown again (`posedOutOfScene`): the act put all of the selection outside its scene,
 * whose frame cuts off what it holds. That is written all the same — a thing may well
 * leave its scene — but its frame is then drawn round nothing, and this is why.
 */
export function pickWarning(
  picking: Picking,
  answer: PickAnswer,
  outOfScene: boolean,
): string | null {
  if (picking.kind !== "move" || answer !== true || !outOfScene) return null;
  return "It goes outside its scene there, where it is not seen.";
}
