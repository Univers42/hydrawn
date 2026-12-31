import { describe, expect, it } from "vitest";
import {
  AT_REST,
  bandGesture,
  type BandAct,
  type BandFact,
  type BandGrip,
  type GestureState,
} from "./bandGesture.ts";

/** Runs facts through the machine and keeps every act that is not nothing. */
function played(facts: BandFact[], from: GestureState = AT_REST) {
  let state = from;
  const acts: BandAct[] = [];
  for (const fact of facts) {
    const next = bandGesture(state, fact);
    state = next.state;
    if (next.act) acts.push(next.act);
  }
  return { state, acts };
}

// Fifty pixels a second.
const at = (x: number, away = false) => ({ pointerId: 1, x, ms: x * 20, away });
const press = (x: number, grip: BandGrip, touch = false): BandFact => ({
  kind: "press",
  ...at(x),
  touch,
  grip,
});
const move = (x: number, away = false): BandFact => ({ kind: "move", ...at(x, away) });
const lift = (x: number, away = false): BandFact => ({ kind: "lift", ...at(x, away) });

const BLOCK: BandGrip = { on: "block", frameId: "one", drags: true };
const END: BandGrip = { on: "end", frameId: "one", endMs: 2000 };

describe("a press on a block", () => {
  it("that hardly moves is a pick, and writes nothing", () => {
    expect(played([press(40, BLOCK), move(42), lift(43)]).acts).toEqual([
      { act: "pick", frameId: "one" },
    ]);
    expect(played([press(40, BLOCK, true), move(47), lift(47)]).acts, "a finger is wider").toEqual([
      { act: "pick", frameId: "one" },
    ]);
  });

  it("that moves is one new place, on lift", () => {
    const { acts, state } = played([press(40, BLOCK), move(60), move(200), move(260), lift(260)]);
    expect(acts).toEqual([{ act: "order", frameId: "one", ms: 5200 }]);
    expect(state).toBe(AT_REST);
    const halfway = played([press(40, BLOCK), move(200)]).state;
    expect(halfway).toMatchObject({ kind: "moving", what: "order", frameId: "one", ms: 4000 });
  });

  it("by a finger on one that is not picked is neither: the swipe is the scroll's", () => {
    const still: BandGrip = { on: "block", frameId: "one", drags: false };
    expect(played([press(40, still, true), move(90), lift(90)]).acts).toEqual([]);
    expect(played([press(40, still, true), lift(41)]).acts).toEqual([
      { act: "pick", frameId: "one" },
    ]);
  });
});

describe("a press on a block's end", () => {
  it("dragged for thirty moves is one act, on lift", () => {
    const moves = Array.from({ length: 30 }, (_, step) => move(100 + step));
    const { acts } = played([press(97, END), ...moves, lift(147)]);
    // Held three pixels in from the end: the end goes as far as the pointer does.
    expect(acts).toEqual([{ act: "length", frameId: "one", endMs: 3000 }]);
  });

  it("let go where it was taken writes nothing, however far it went", () => {
    // Not moved at all it is a press on the scene, which a pick is no write of.
    expect(played([press(97, END), lift(97)]).acts).toEqual([{ act: "pick", frameId: "one" }]);
    expect(played([press(97, END), move(200), move(99), lift(99)]).acts).toEqual([]);
  });
});

describe("a press on the ruler", () => {
  it("looks at once, and at every move", () => {
    const { acts } = played([press(40, { on: "ruler" }), move(41), move(80), lift(80)]);
    expect(acts).toEqual([
      { act: "look", ms: 800 },
      { act: "look", ms: 820 },
      { act: "look", ms: 1600 },
    ]);
  });
});

describe("a drag given up", () => {
  it("does nothing, for the browser's cancel and for Escape", () => {
    for (const grip of [BLOCK, END]) {
      const { acts, state } = played([press(97, grip), move(300), { kind: "cancel" }, lift(300)]);
      expect(acts).toEqual([]);
      expect(state).toBe(AT_REST);
    }
  });

  it("does nothing let go far from the timeline, and is on again when it comes back", () => {
    for (const grip of [BLOCK, END]) {
      const gone = played([press(97, grip), move(200), move(300, true)]);
      expect(gone.state).toMatchObject({ kind: "moving", away: true });
      expect(played([lift(300, true)], gone.state)).toEqual({ acts: [], state: AT_REST });
      expect(played([move(300), lift(300)], gone.state).acts).toHaveLength(1);
    }
    // The mark writes nothing: it is followed wherever the hand goes.
    const looked = played([press(40, { on: "ruler" }), move(80, true), lift(80, true)]).acts;
    expect(looked.at(-1)).toEqual({ act: "look", ms: 1600 });
  });

  it("is not ended by another finger", () => {
    const other: BandFact = { kind: "lift", ...at(300), pointerId: 2 };
    const { acts, state } = played([press(40, BLOCK), move(200), other]);
    expect(acts).toEqual([]);
    expect(state).toMatchObject({ kind: "moving", what: "order" });
    const second: BandFact = { ...press(10, { on: "ruler" }), pointerId: 2 } as BandFact;
    expect(bandGesture(state, second)).toEqual({ state, act: null });
  });
});
