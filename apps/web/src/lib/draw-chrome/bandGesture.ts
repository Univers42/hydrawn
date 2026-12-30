/**
 * What a pointer does on the timeline (`band.ts`), from the press to the lift: a press on a
 * block is a pick or a drag to another place, a press on its end stretches it, a press on
 * the ruler looks at a moment.
 *
 * **The board is written to once, on lift.** While a block or its end is dragged nothing
 * but a line moves, so one drag is one step of undo, and one given up — Escape, let go far
 * from the timeline, or the browser taking the finger for a scroll — is none. Only looking answers every move: it
 * writes nothing.
 *
 * Pure: facts in, an act out.
 */

/** What was taken hold of. */
export type BandGrip =
  /** The ruler, or the mark's own head. */
  | { on: "ruler" }
  /** A block. `drags` is false where the drag belongs to the scroll: a finger on a scene
   *  that is not picked. */
  | { on: "block"; frameId: string; drags: boolean }
  | { on: "end"; frameId: string; endMs: number };

/** Where the pointer is: in pixels and in milliseconds of the film, whatever is scrolled. */
interface PointerPlace {
  pointerId: number;
  x: number;
  ms: number;
  /** Whether it has left the timeline behind (`band.ts` › `isAway`). */
  away: boolean;
}

export type BandFact =
  | ({ kind: "press"; touch: boolean; grip: BandGrip } & PointerPlace)
  | ({ kind: "move" } & PointerPlace)
  | ({ kind: "lift" } & PointerPlace)
  | { kind: "cancel" };

export type BandAct =
  | { act: "pick"; frameId: string }
  | { act: "look"; ms: number }
  | { act: "order"; frameId: string; ms: number }
  /** The scene's end, let go at `endMs` of the film. */
  | { act: "length"; frameId: string; endMs: number };

export type GestureState =
  | { kind: "idle" }
  | {
      kind: "pressed";
      pointerId: number;
      grip: Exclude<BandGrip, { on: "ruler" }>;
      fromX: number;
      fromMs: number;
      /** How far it has to go to be a drag, in pixels. */
      least: number;
    }
  | { kind: "moving"; pointerId: number; what: "mark" }
  | {
      kind: "moving";
      pointerId: number;
      what: "order" | "length";
      frameId: string;
      fromX: number;
      least: number;
      /** What is added to the pointer's time: an end is seldom taken by its very edge. */
      offMs: number;
      /** Where the block, or its end, would be let go. */
      ms: number;
      /** Let go there, nothing is done: the way out of a drag with no key. */
      away: boolean;
    }
  /** A finger's swipe, which is the scroll's: nothing until it lifts. */
  | { kind: "swiping"; pointerId: number };

export const AT_REST: GestureState = { kind: "idle" };

const MOUSE_LEAST = 4;
const TOUCH_LEAST = 8;

type Step = { state: GestureState; act: BandAct | null };
const rest = (act: BandAct | null = null): Step => ({ state: AT_REST, act });

function pressed(fact: Extract<BandFact, { kind: "press" }>): Step {
  const { grip, pointerId, x, ms } = fact;
  if (grip.on === "ruler") {
    return { state: { kind: "moving", pointerId, what: "mark" }, act: { act: "look", ms } };
  }
  const least = fact.touch ? TOUCH_LEAST : MOUSE_LEAST;
  return { state: { kind: "pressed", pointerId, grip, fromX: x, fromMs: ms, least }, act: null };
}

function moved(state: GestureState, { x, ms, away }: PointerPlace): Step {
  if (state.kind === "moving") {
    if (state.what === "mark") return { state, act: { act: "look", ms } };
    return { state: { ...state, ms: ms + state.offMs, away }, act: null };
  }
  if (state.kind !== "pressed" || Math.abs(x - state.fromX) < state.least) {
    return { state, act: null };
  }
  const { grip, pointerId, fromX, least } = state;
  if (grip.on === "block" && !grip.drags)
    return { state: { kind: "swiping", pointerId }, act: null };
  const offMs = grip.on === "end" ? grip.endMs - state.fromMs : 0;
  const what = grip.on === "end" ? "length" : "order";
  return {
    state: {
      kind: "moving",
      pointerId,
      what,
      frameId: grip.frameId,
      fromX,
      least,
      offMs,
      ms: ms + offMs,
      away,
    },
    act: null,
  };
}

function lifted(state: GestureState, place: PointerPlace): Step {
  if (state.kind === "pressed") {
    return rest({ act: "pick", frameId: state.grip.frameId });
  }
  if (state.kind !== "moving" || state.what === "mark") return rest();
  if (place.away) return rest();
  const { frameId, what } = state;
  const ms = place.ms + state.offMs;
  if (what === "order") return rest({ act: "order", frameId, ms });
  // Back where it was taken: an end brushed must not type a length over a voice's own.
  if (Math.abs(place.x - state.fromX) < state.least) return rest();
  return rest({ act: "length", frameId, endMs: ms });
}

/** The next state, and what is to be done, if anything. */
export function bandGesture(state: GestureState, fact: BandFact): Step {
  if (fact.kind === "cancel") return rest();
  if (fact.kind === "press") return state.kind === "idle" ? pressed(fact) : { state, act: null };
  // One pointer has it from the press to the lift: a second finger is nobody's.
  if (state.kind === "idle" || state.pointerId !== fact.pointerId) return { state, act: null };
  return fact.kind === "move" ? moved(state, fact) : lifted(state, fact);
}
