import type { Motion, Pen, Pt } from "./pen.ts";

/**
 * The two travellers. Each is drawn the way a hand would: what is behind first, the body,
 * then the head, and the face last — which is also the order they appear in when a scene
 * is played. Each is one group, so each arrives as one drawing: twenty strokes end to end
 * in a little over half a second (`docs/reference/playback.md` › "The pace").
 *
 * Both stand on `(x, y)`: the ground under their feet. `facing` is 1 to look right, -1 left.
 *
 * **And both move once they are drawn** (`docs/reference/motion.md`). A motion of the whole
 * of one — a bob, a dance — is the group's, so a bird bobs as a bird; a limb's is its own,
 * and a limb is drawn from where it is jointed, so that is what it turns about. Here it is
 * only said; the engine works out where everything is.
 */

/** Both dance to the same beat, so they land together. */
const DANCE: Motion = { kind: "dance" };
const BOB: Motion = { kind: "bob" };
const FLAP: Motion = { kind: "flap" };
/** An arm that waves, and one thrown about in a dance. */
const SWING: Motion = { kind: "swing" };
const SWING_WIDE: Motion = { kind: "swing", amount: "big" };

const SKIN = "#ffd8a8";
const HAIR = "#7f4f24";
const DRESS = "#ff6b6b";
const PACK = "#4dabf7";
const SHOE = "#343a40";
const CHEEK = "#ffa8a8";

export type MiaPose = "wave" | "point" | "stand" | "cheer";

/**
 * Mia: a girl with two bunches, a red dress and a blue backpack. About 270 tall.
 *
 * The arm she waves with swings from the shoulder. `dancing`, the whole of her hops and
 * leans, and her arms swing wide.
 */
export function mia(
  pen: Pen,
  x: number,
  y: number,
  facing: 1 | -1,
  pose: MiaPose,
  speaking = false,
  dancing = false,
): void {
  const at = (lx: number, ly: number): Pt => [x + lx * facing, y + ly];
  const all = (points: readonly Pt[]): Pt[] => points.map(([lx, ly]) => at(lx, ly));
  // What an arm does: nothing, unless she is waving it or dancing.
  const waved = pose === "wave" ? { motion: SWING } : {};
  const swing: { motion?: Motion } = dancing ? { motion: SWING_WIDE } : waved;
  const draw = () => {
    // The backpack, behind her.
    pen.round(...at(-36, -150), 22, 36, { fill: PACK });
    // Legs and shoes.
    pen.line(
      all([
        [-14, -72],
        [-15, -36],
        [-16, -4],
      ]),
    );
    pen.line(
      all([
        [14, -72],
        [15, -36],
        [16, -4],
      ]),
    );
    pen.round(...at(-9, 0), 17, 8, { fill: SHOE, width: 3 });
    pen.round(...at(23, 0), 17, 8, { fill: SHOE, width: 3 });
    // The arm behind.
    pen.line(
      all([
        [-22, -160],
        [-42, -128],
        [-38, -98],
      ]),
    );
    // The dress.
    pen.shape(
      all([
        [-24, -172],
        [0, -178],
        [24, -172],
        [36, -120],
        [46, -68],
        [0, -62],
        [-46, -68],
        [-36, -120],
      ]),
      { fill: DRESS },
    );
    // Her bunches, then her head over them, then her hair over that.
    pen.round(...at(-56, -204), 16, 18, { fill: HAIR });
    pen.round(...at(56, -204), 16, 18, { fill: HAIR });
    pen.round(...at(0, -214), 46, 44, { fill: SKIN });
    pen.shape(
      all([
        [-47, -214],
        [-42, -246],
        [-14, -264],
        [22, -260],
        [44, -236],
        [47, -214],
        [30, -236],
        [2, -242],
        [-26, -234],
      ]),
      { fill: HAIR },
    );
    // The arm in front says what she is doing. Drawn over her hair, and reaching past it:
    // a hand that is waved goes where her bunches are, and would be lost behind them.
    const arm: Record<MiaPose, Pt[]> = {
      wave: [
        [22, -160],
        [54, -178],
        [82, -214],
      ],
      point: [
        [22, -160],
        [58, -154],
        [92, -166],
      ],
      stand: [
        [22, -160],
        [42, -128],
        [38, -98],
      ],
      cheer: [
        [22, -162],
        [56, -176],
        [86, -206],
      ],
    };
    // An arm and its hand are one stroke, from the shoulder: a hand drawn apart would be
    // left behind by an arm that swings.
    pen.limb(all(arm[pose]), 8, { fill: SKIN, ...swing });
    if (pose === "cheer") {
      pen.limb(
        all([
          [-22, -162],
          [-56, -176],
          [-86, -206],
        ]),
        8,
        { fill: SKIN, ...swing },
      );
    }
    // Her face.
    pen.wash(
      all([
        [-34, -196],
        [-27, -202],
        [-20, -196],
        [-27, -190],
      ]),
      CHEEK,
    );
    pen.wash(
      all([
        [24, -196],
        [31, -202],
        [38, -196],
        [31, -190],
      ]),
      CHEEK,
    );
    pen.dot(...at(-12, -212), 4.5);
    pen.dot(...at(18, -212), 4.5);
    if (speaking) {
      pen.round(...at(4, -188), 9, 7, { fill: "#c92a2a", width: 3 });
    } else {
      pen.line(
        all([
          [-10, -190],
          [3, -182],
          [17, -190],
        ]),
        { width: 3 },
      );
    }
  };
  pen.together("mia", draw, undefined, dancing ? DANCE : undefined);
}

const FEATHER = "#ffd43b";
const WING = "#fab005";
const BEAK = "#ff922b";
const BELLY = "#fff3bf";

export type PipPose = "stand" | "flap";

/**
 * Pip: a small round yellow bird. About 100 tall.
 *
 * A bird is never quite still: the whole of it bobs, or dances when `dancing`, and a wing
 * that is up flaps — on the body that bobs, since the wing's motion is its own and the
 * body's is the group's.
 */
export function pip(
  pen: Pen,
  x: number,
  y: number,
  facing: 1 | -1,
  pose: PipPose,
  speaking = false,
  dancing = false,
): void {
  const at = (lx: number, ly: number): Pt => [x + lx * facing, y + ly];
  const all = (points: readonly Pt[]): Pt[] => points.map(([lx, ly]) => at(lx, ly));
  const draw = () => {
    // Its legs and feet.
    pen.line(
      all([
        [-9, -20],
        [-9, -2],
        [-18, 0],
      ]),
      { width: 3, stroke: BEAK },
    );
    pen.line(
      all([
        [9, -20],
        [9, -2],
        [18, 0],
      ]),
      { width: 3, stroke: BEAK },
    );
    // Its tail.
    pen.line(
      all([
        [-34, -50],
        [-58, -66],
      ]),
    );
    pen.line(
      all([
        [-36, -42],
        [-62, -46],
      ]),
    );
    // Its body, and the pale front of it.
    pen.round(...at(0, -50), 40, 34, { fill: FEATHER });
    pen.wash(
      all([
        [-6, -40],
        [10, -56],
        [28, -44],
        [20, -26],
        [0, -24],
      ]),
      BELLY,
    );
    // Its wing: folded, or up in the air and flapping. Drawn from where it joins the body,
    // which is what it turns about.
    pen.shape(
      pose === "flap"
        ? all([
            [-16, -62],
            [-40, -96],
            [-26, -104],
            [-2, -68],
          ])
        : all([
            [-20, -62],
            [-42, -46],
            [-22, -32],
            [-4, -46],
          ]),
      { fill: WING, ...(pose === "flap" ? { motion: FLAP } : {}) },
    );
    // The tuft on its head.
    pen.line(
      all([
        [4, -82],
        [0, -98],
      ]),
    );
    pen.line(
      all([
        [12, -82],
        [18, -100],
      ]),
    );
    // Its beak — open when it speaks — and its eye.
    if (speaking) {
      pen.shape(
        all([
          [34, -62],
          [60, -64],
          [36, -52],
        ]),
        { fill: BEAK, width: 3, sharp: true },
      );
      pen.shape(
        all([
          [34, -50],
          [56, -40],
          [34, -42],
        ]),
        { fill: BEAK, width: 3, sharp: true },
      );
    } else {
      pen.shape(
        all([
          [34, -60],
          [60, -52],
          [34, -44],
        ]),
        { fill: BEAK, width: 3, sharp: true },
      );
    }
    pen.round(...at(18, -64), 10, 10, { fill: "#ffffff", width: 3 });
    pen.dot(...at(21, -64), 4);
  };
  pen.together("pip", draw, undefined, dancing ? DANCE : BOB);
}
