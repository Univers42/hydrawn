/**
 * The Animate section's presets: one button, one step, and nothing hidden in it
 * (`docs/reference/rig.md` › "The panel").
 *
 * A preset is data — the motions, the acts and how often the acts start over — handed to
 * the engine in one call, `setAnimation`. It writes only what the rows under it then
 * show and let a person change: there is no "preset" stored on an element, and none of
 * these does anything a person could not set by hand. `animatePresets.test.ts` holds
 * every one of them to the contract's schema.
 *
 * **A preset writes the half it is about.** A thing has what it keeps doing (its
 * motions) and what it does once (its acts). A way of moving — Step, Sway, Wag, Talk —
 * says the motions and nothing of the acts, so an arm that was pointed still points
 * while it wags; Nod and Appear later say the acts and leave how it keeps moving. What a
 * preset does not say is `null` here, and the engine leaves it. Only Wave hello, which
 * is both, and Still, which is neither, replace both. (Replacing both from every button
 * took a pointed arm's act away the moment Wag was pressed on it, with nothing said.)
 *
 * Turns are in degrees and **clockwise is positive** (`scene/rig.rs`). A raised arm is
 * −70 here: the arm on the right of a figure, lifted out and up. The one on the left
 * wants 70, which is what the Turn row is for.
 *
 * No oracle: Excalidraw animates nothing.
 */
import type { Act, Motion } from "@osionos/draw-engine/types";

export interface AnimatePreset {
  id: string;
  /** The button's word. */
  label: string;
  /** What it does, for the button's tooltip and a screen reader. */
  says: string;
  /** The motions it writes in place of the ones there; `null` leaves those as they are. */
  motions: Motion[] | null;
  /** The acts it writes in place of the ones there; `null` leaves those as they are. */
  acts: Act[] | null;
  /** How often the acts start over, in milliseconds; `null` for once. Goes with `acts`. */
  actsEvery: number | null;
  /**
   * How long what is pinned trails behind, in milliseconds. `null` leaves that as it is:
   * it is the joint's own, and most presets say nothing of it.
   */
  loose: number | null;
}

export const ANIMATE_PRESETS: readonly AnimatePreset[] = [
  {
    id: "wave",
    // Not "Wave": that is a word of the Moves row, where it ripples a line.
    label: "Wave hello",
    says: "It rises 70° and stays up, with a small quick swing",
    motions: [{ kind: "swing", speed: "fast", amount: "small" }],
    acts: [{ at: 0, turn: -70 }],
    actsEvery: null,
    loose: null,
  },
  {
    id: "nod",
    label: "Nod",
    says: "Every 2.4 seconds it dips 12° and comes back",
    motions: null,
    acts: [
      { at: 0, over: 300, turn: 12 },
      { at: 500, over: 300 },
    ],
    actsEvery: 2400,
    loose: null,
  },
  {
    id: "step",
    label: "Step",
    says: "It swings, as a leg does",
    motions: [{ kind: "swing" }],
    acts: null,
    actsEvery: null,
    loose: null,
  },
  {
    id: "step-other",
    label: "Step, other foot",
    says: "The same swing on the other beat: two legs so set, walk",
    motions: [{ kind: "swing", offset: 0.5 }],
    acts: null,
    actsEvery: null,
    loose: null,
  },
  {
    id: "sway",
    label: "Sway",
    says: "It leans from side to side",
    motions: [{ kind: "sway" }],
    acts: null,
    actsEvery: null,
    loose: null,
  },
  {
    id: "breathe",
    label: "Breathe",
    says: "It swells and settles, slowly and a little",
    motions: [{ kind: "pulse", speed: "slow", amount: "small" }],
    acts: null,
    actsEvery: null,
    loose: null,
  },
  {
    id: "wag",
    label: "Wag",
    says: "A small quick swing that trails a little behind what it is pinned to",
    motions: [{ kind: "swing", speed: "fast", amount: "small" }],
    acts: null,
    actsEvery: null,
    loose: 120,
  },
  {
    id: "talk",
    label: "Talk",
    says: "It opens and shuts in bursts, as a mouth does",
    motions: [{ kind: "talk" }],
    acts: null,
    actsEvery: null,
    loose: null,
  },
  {
    id: "blink",
    label: "Blink",
    says: "It shuts for a moment every few seconds, as an eye does",
    motions: [{ kind: "blink" }],
    acts: null,
    actsEvery: null,
    loose: null,
  },
  {
    id: "appear-later",
    label: "Appear later",
    says: "It is hidden when it arrives, and shown a second and a half later",
    motions: null,
    acts: [
      { at: 0, over: 0, seen: false },
      { at: 1500, over: 0 },
    ],
    actsEvery: null,
    loose: null,
  },
  {
    id: "still",
    label: "Still",
    says: "It does nothing: every motion and every act is taken off",
    motions: [],
    acts: [],
    actsEvery: null,
    loose: 0,
  },
];

/** What the engine's `setAnimation` takes: the preset and nothing of its name. */
export interface PresetEngine {
  setAnimation(
    motions: Motion[] | null,
    acts: Act[] | null,
    actsEvery: number | null,
    loose: number | null,
  ): void;
}

/**
 * Writes `preset` on the selection: one call, so one step of undo. Copies are handed
 * over, so nothing the engine does to them reaches the list every press reads. A half
 * the preset does not say goes over as `null`, and is left as it is.
 */
export function applyPreset(engine: PresetEngine, preset: AnimatePreset): void {
  engine.setAnimation(
    preset.motions && preset.motions.map((motion) => ({ ...motion })),
    preset.acts && preset.acts.map((act) => ({ ...act })),
    preset.actsEvery,
    preset.loose,
  );
}
