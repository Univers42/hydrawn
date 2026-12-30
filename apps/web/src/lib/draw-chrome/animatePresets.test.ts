import { describe, expect, it, vi } from "vitest";
import { MAX_ACTS, MAX_LOOSE_MS, MAX_MOTIONS, drawElementSchema } from "@drawnosaurus/contract";
import {
  ANIMATE_PRESETS,
  applyPreset,
  presetGroups,
  type AnimatePreset,
} from "./animatePresets.ts";
import { ANIMATE_WORDS, type PresetId } from "./animateWords.ts";
import { MOTION_KIND_OPTIONS } from "./inspector.ts";

/** A thing a preset could be put on: a valid element, pinned, so a lag can be stored. */
const pinned = {
  id: "tail",
  type: "rectangle",
  x: 0,
  y: 0,
  width: 100,
  height: 50,
  angle: 0,
  strokeColor: "#1e1e1e",
  backgroundColor: "transparent",
  fillStyle: "hachure",
  strokeWidth: 2,
  strokeStyle: "solid",
  roughness: 1,
  opacity: 100,
  roundness: 8,
  seed: 12345,
  version: 1,
  versionNonce: 1000,
  updated: 0,
  isDeleted: false,
  frameId: "scene",
};

/**
 * The element as the engine stores it once `preset` is written on a thing that did
 * nothing before: nothing empty is kept, and a half the preset leaves is not there.
 */
function written(preset: AnimatePreset): Record<string, unknown> {
  const motions = preset.motions ?? [];
  const acts = preset.acts ?? [];
  return {
    ...pinned,
    joint: { x: 0, y: 25, to: "body", ...(preset.loose ? { loose: preset.loose } : {}) },
    ...(motions.length > 0 ? { motion: motions } : {}),
    ...(acts.length > 0 ? { acts } : {}),
    ...(preset.actsEvery !== null ? { actsEvery: preset.actsEvery } : {}),
  };
}

const { choices, says } = ANIMATE_WORDS.presets;
const name = (id: PresetId): string => choices[id];

const preset = (id: PresetId): AnimatePreset => {
  const found = ANIMATE_PRESETS.find((each) => each.id === id);
  if (!found) throw new Error(`no preset ${id}`);
  return found;
};

describe("the presets", () => {
  it("are the thirteen the design lists, in its order, by its words but for one", () => {
    expect(ANIMATE_PRESETS.map((each) => name(each.id))).toEqual([
      "Waves hello",
      "Nods",
      "Steps",
      "Steps, other leg",
      "Walks",
      "Walks, other leg",
      "Sways",
      "Breathes",
      "Wags",
      "Talks",
      "Blinks",
      "Appears later",
      "Stays still",
    ]);
    expect(new Set(ANIMATE_PRESETS.map((each) => each.id)).size).toBe(ANIMATE_PRESETS.length);
  });

  it("never use a word of How it moves for something else", () => {
    // The two rows are one screen apart in the same section. "Wave" was once the
    // word of both: a line that ripples, and an arm that is raised.
    for (const each of ANIMATE_PRESETS) {
      const moves = MOTION_KIND_OPTIONS.find((option) => option.label === name(each.id));
      if (moves === undefined) continue;
      expect(
        (each.motions ?? []).map((motion) => motion.kind),
        `${name(each.id)} is a way of moving, and the preset moves that way`,
      ).toEqual(moves.value === "still" ? [] : [moves.value]);
      // Still takes the acts off as well; any other says nothing of them.
      expect(each.acts, name(each.id)).toEqual(moves.value === "still" ? [] : null);
    }
    expect(name("wave")).toBe("Waves hello");
  });

  it.each(ANIMATE_PRESETS.map((each) => [name(each.id), each] as const))(
    "%s is a document the contract accepts, with nothing of it dropped",
    (_label, each) => {
      const element = written(each);
      const parsed = drawElementSchema.safeParse(element);
      expect(parsed.success, JSON.stringify(parsed.error?.issues)).toBe(true);
      // The schema strips what it does not know: what comes back is what went in.
      expect(parsed.data).toEqual(element);
    },
  );

  it.each(ANIMATE_PRESETS.map((each) => [name(each.id), each] as const))(
    "%s says only what the engine would store: no default, nothing out of order",
    (_label, each) => {
      const motions = each.motions ?? [];
      const acts = each.acts ?? [];
      expect(motions.length).toBeLessThanOrEqual(MAX_MOTIONS);
      expect(acts.length).toBeLessThanOrEqual(MAX_ACTS);
      for (const motion of motions) {
        expect(motion.speed, "normal is not stored").not.toBe("normal");
        expect(motion.amount, "normal is not stored").not.toBe("normal");
        expect(motion.together, "alone is not stored").not.toBe(false);
        expect(motion.offset, "the first beat is not stored").not.toBe(0);
        expect(motion.stiff, "bending is not stored").not.toBe(false);
        expect(motion.going, "moving all the time is not stored").not.toBe(false);
      }
      for (const act of acts) {
        expect(act.over, "400 ms is not stored").not.toBe(400);
        expect(act.turn, "no turn is not stored").not.toBe(0);
        expect([act.dx, act.dy], "no move is not stored").not.toContain(0);
        expect(act.scale, "as drawn is not stored").not.toBe(1);
        expect(act.seen, "seen is not stored").not.toBe(true);
      }
      const times = acts.map((act) => act.at);
      expect(times, "in the order they happen").toEqual([...times].sort((a, b) => a - b));
      if (each.actsEvery !== null) {
        const done = Math.max(...acts.map((act) => act.at + (act.over ?? 400)));
        expect(acts.length, "nothing starts over with no act").toBeGreaterThan(0);
        expect(each.actsEvery, "no sooner than the last act is done").toBeGreaterThanOrEqual(done);
      }
      if (each.loose !== null) {
        expect(each.loose).toBeGreaterThanOrEqual(0);
        expect(each.loose).toBeLessThanOrEqual(MAX_LOOSE_MS);
      }
      expect(says[each.id].length, "it says what it does").toBeGreaterThan(10);
    },
  );

  it("are what the design says each is", () => {
    expect(preset("wave")).toMatchObject({
      motions: [{ kind: "swing", speed: "fast", amount: "small" }],
      acts: [{ at: 0, turn: -70 }],
      actsEvery: null,
    });
    expect(preset("nod")).toMatchObject({
      motions: null,
      acts: [
        { at: 0, over: 300, turn: 12 },
        { at: 500, over: 300 },
      ],
      actsEvery: 2400,
    });
    // A leg is one stiff piece: a swing that bent it along its length was a rope.
    expect(preset("step").motions).toEqual([{ kind: "swing", stiff: true }]);
    expect(preset("step-other").motions, "the other beat").toEqual([
      { kind: "swing", offset: 0.5, stiff: true },
    ]);
    // A walk is a step that stops when the figure has arrived.
    expect(preset("walk").motions).toEqual([{ kind: "swing", stiff: true, going: true }]);
    expect(preset("walk-other").motions, "the other beat").toEqual([
      { kind: "swing", offset: 0.5, stiff: true, going: true },
    ]);
    expect(preset("sway").motions).toEqual([{ kind: "sway" }]);
    expect(preset("breathe").motions).toEqual([{ kind: "pulse", speed: "slow", amount: "small" }]);
    expect(preset("wag")).toMatchObject({
      motions: [{ kind: "swing", speed: "fast", amount: "small" }],
      loose: 120,
    });
    expect(preset("talk").motions).toEqual([{ kind: "talk" }]);
    expect(preset("blink").motions).toEqual([{ kind: "blink" }]);
    // Hidden as it arrives and shown later, at once: nothing fades.
    expect(preset("appear-later").acts).toEqual([
      { at: 0, over: 0, seen: false },
      { at: 1500, over: 0 },
    ]);
    expect(preset("still")).toMatchObject({ motions: [], acts: [], actsEvery: null, loose: 0 });
  });

  it("write the half they are about, and leave the other as it is", () => {
    // A way of moving pressed on an arm that points left the arm level: the preset
    // took its act away with nothing said. A preset says the motions, or the acts, or —
    // the two that are about both — both; what it does not say is `null`, and is left.
    const says = (each: AnimatePreset): string =>
      `${each.motions === null ? "" : "moves"}${each.acts === null ? "" : "acts"}`;
    expect(Object.fromEntries(ANIMATE_PRESETS.map((each) => [each.id, says(each)]))).toEqual({
      wave: "movesacts",
      nod: "acts",
      step: "moves",
      "step-other": "moves",
      walk: "moves",
      "walk-other": "moves",
      sway: "moves",
      breathe: "moves",
      wag: "moves",
      talk: "moves",
      blink: "moves",
      "appear-later": "acts",
      still: "movesacts",
    });
    // How often the acts start over goes with the acts: never said without them.
    for (const each of ANIMATE_PRESETS) {
      if (each.acts === null) expect(each.actsEvery, each.id).toBeNull();
    }
  });

  it("say nothing of how far a thing trails, but for the two that are about it", () => {
    const saying = ANIMATE_PRESETS.filter((each) => each.loose !== null).map((each) => each.id);
    expect(saying).toEqual(["wag", "still"]);
  });

  it("set the two feet of a pair apart by the beat and by nothing else", () => {
    // What "Steps" and "Steps, other leg" are to each other, "Walks" and "Walks, other
    // leg" are: two legs so set are on opposite beats and alike in all the rest.
    for (const [one, other] of [
      ["step", "step-other"],
      ["walk", "walk-other"],
    ] as const) {
      const [first] = preset(one).motions!;
      const [second] = preset(other).motions!;
      expect(first!.offset, one).toBeUndefined();
      expect(second, other).toEqual({ ...first, offset: 0.5 });
      expect(name(other), "named after its pair").toBe(`${name(one)}, other leg`);
    }
    // And a walk is a step that says one thing more.
    expect(preset("walk").motions).toEqual([{ ...preset("step").motions![0]!, going: true }]);
    // The acts are left: a leg told to walk keeps the act that takes it somewhere.
    expect(preset("walk").acts).toBeNull();
    expect(preset("walk-other").acts).toBeNull();
  });

  it("keep a leg and its other leg on one line of the row, and every other alone", () => {
    const groups = presetGroups().map((group) => group.map((each) => each.id));
    expect(groups.flat(), "every one of them, once, in order").toEqual(
      ANIMATE_PRESETS.map((each) => each.id),
    );
    expect(groups.filter((group) => group.length > 1)).toEqual([
      ["step", "step-other"],
      ["walk", "walk-other"],
    ]);
    // Only what is named after the one before it: two that merely stand together do not.
    const [step, other, walk] = [preset("step"), preset("step-other"), preset("walk")];
    expect(presetGroups([other, step, walk]).map((group) => group.length)).toEqual([1, 1, 1]);
    expect(presetGroups([])).toEqual([]);
  });

  it("use a person's words", () => {
    const said = ANIMATE_PRESETS.map((each) => `${name(each.id)} ${says[each.id]}`).join(" ");
    expect(said).not.toMatch(/\b(bone|rig|keyframe|IK|FK)\b/i);
  });
});

describe("applyPreset", () => {
  it("is one call to the engine, with all of the preset and none of its name", () => {
    const engine = { setAnimation: vi.fn() };
    const nod = preset("nod");
    applyPreset(engine, nod);
    expect(engine.setAnimation).toHaveBeenCalledTimes(1);
    expect(engine.setAnimation).toHaveBeenCalledWith(nod.motions, nod.acts, 2400, null);
    expect(nod.motions, "a nod says nothing of how it keeps moving").toBeNull();
    applyPreset(engine, preset("wag"));
    expect(engine.setAnimation).toHaveBeenLastCalledWith(
      [{ kind: "swing", speed: "fast", amount: "small" }],
      null,
      null,
      120,
    );
    expect(engine.setAnimation, "a nod leaves the motions").toHaveBeenNthCalledWith(
      1,
      null,
      nod.acts,
      2400,
      null,
    );
  });

  it("hands over copies: nothing done to them reaches the list", () => {
    const engine = {
      setAnimation: vi.fn((motions: { kind: string }[] | null, acts: { at: number }[] | null) => {
        for (const motion of motions ?? []) motion.kind = "spin";
        for (const act of acts ?? []) act.at = 99;
        motions?.push({ kind: "bob" });
      }),
    };
    applyPreset(engine, preset("wave"));
    expect(preset("wave").motions).toEqual([{ kind: "swing", speed: "fast", amount: "small" }]);
    expect(preset("wave").acts).toEqual([{ at: 0, turn: -70 }]);
  });
});
