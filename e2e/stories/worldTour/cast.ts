import type { Act, Motion, Pen, Pt, StoryElement } from "./pen.ts";

/**
 * The two travellers. Each is drawn the way a hand would: what is behind first, the body,
 * then the head, and the face last — which is also the order they appear in when a scene
 * is played. Each is one group, so each arrives as one drawing: twenty strokes end to end
 * in under half a second (`docs/reference/playback.md` › "The pace").
 *
 * Both stand on `(x, y)`: the ground under their feet. `facing` is 1 to look right, -1 left.
 *
 * **And each is rigged the way a person would do it in the panel** (`docs/reference/rig.md`):
 * every part that turns has a joint where it turns — a shoulder, an elbow, a hip, a neck —
 * and is pinned there to the part that carries it. An arm is two strokes, the upper arm and
 * the forearm with its hand, as a stroke cut at the elbow is. So one act on a body is a
 * bow, and one on an upper arm raises the forearm, the hand and all.
 *
 * Nothing here works out where anything is at a moment: a joint is a place in the drawing,
 * an act is a number of degrees and a time, and the engine does the rest. The one thing
 * that needs care is a sign: **a turn is clockwise when positive**, and `facing` mirrors
 * the drawing but not the angle — so every turn here is said for a figure facing right and
 * multiplied by which way this one faces.
 */

/** Both dance to the same beat, so they land together. */
const DANCE: Motion = { kind: "dance" };
const BOB: Motion = { kind: "bob" };
const FLAP: Motion = { kind: "flap" };
const BLINK: Motion = { kind: "blink" };
/**
 * A bird's eye shuts at another moment than a girl's: on the other beat, which is what
 * the panel's "On the other beat" writes. Not any share of a cycle a script could say —
 * the story is rigged with what a person can set (`stories/index.test.ts`).
 */
const BLINK_LATER: Motion = { kind: "blink", offset: 0.5 };
const TALK: Motion = { kind: "talk", amount: "big" };
/** A beak opens less far than a mouth: its two halves are most of what there is to see. */
const CHIRP: Motion = { kind: "talk" };
/** A hand that waves, from the elbow. */
const WAVE: Motion = { kind: "swing", speed: "fast", amount: "small" };
/** An arm thrown about in a dance. */
const FLING: Motion = { kind: "swing", amount: "big" };
/**
 * A leg that steps, and the other leg, which steps on the other beat: the panel's presets
 * **Steps** and **Steps, other leg**. Stiff — a leg turns at the hip as one piece; told
 * only to swing, a drawn leg bends along its length like a rope.
 */
const STEP: Motion = { kind: "swing", stiff: true };
const STEP_OTHER: Motion = { kind: "swing", offset: 0.5, stiff: true };
/**
 * A leg that walks, and the other: the presets **Walks** and **Walks, other leg**, with the
 * Amount row at Big — a stride, which at the size of a figure in a scene reads where a
 * shuffle does not. The same step, taken only while an act is carrying the figure
 * somewhere (`going`): the leg is pinned to her skirt, and it is the skirt an act moves.
 */
const WALK: Motion = { ...STEP, amount: "big", going: true };
const WALK_OTHER: Motion = { ...STEP_OTHER, amount: "big", going: true };
/** The bounce of a walk: she rises and falls a little, and only while she is going. */
const BOUNCE: Motion = { kind: "bob", amount: "small", going: true };

/**
 * How long hair and feathers trail behind the head that carries them, in milliseconds:
 * "A little", of the panel's Trails behind (`animateRows.ts` › `TRAIL_OPTIONS`).
 */
const TRAILS = 120;

const SKIN = "#ffd8a8";
const HAIR = "#7f4f24";
const DRESS = "#ff6b6b";
const PACK = "#4dabf7";
const SHOE = "#343a40";
const CHEEK = "#ffa8a8";
const MOUTH = "#c92a2a";

/** A mouth, or a beak: what is there while it is shut, and what is there while it speaks. */
export interface Mouth {
  shut: StoryElement[];
  open: StoryElement[];
}

/** An arm: the upper arm, from the shoulder, and the forearm with its hand, from the elbow. */
export interface Arm {
  upper: StoryElement;
  fore: StoryElement;
  /** 1 for the arm on the side she faces, -1 for the other. */
  side: 1 | -1;
}

export interface Mia {
  facing: 1 | -1;
  /** Her skirt: what the rest of her is carried by, and what stands on her legs. */
  skirt: StoryElement;
  /** Her legs, from the hip: the one behind her as she faces, and the one in front. */
  legs: StoryElement[];
  /** Her body, from the waist up: what bows. */
  body: StoryElement;
  head: StoryElement;
  /** The arm on the side she faces, and the other. */
  arms: { near: Arm; far: Arm };
  eyes: StoryElement[];
  mouth: Mouth;
}

/** How her arms are **drawn**. In a scene they are drawn down, and an act raises them. */
export type MiaPose = "stand" | "wave" | "cheer";

/**
 * Mia: a girl with two bunches, a red dress and a blue backpack. About 270 tall.
 *
 * - `pose` is how her arms are drawn. Only the cover says one: nothing moves there, so the
 *   arm that waves is drawn waving. In a scene she is drawn standing, and what she does
 *   with her arms is an act (`waves`, `points`, `cheers`).
 * - `speaking`: she has a second mouth, open, that talks; `speaks` says when.
 * - `waving`: the hand on the side she faces waves, from the elbow.
 * - `dancing`: the whole of her hops and leans, her legs step on opposite beats and her
 *   forearms are thrown about.
 * - `walking`: her legs step on opposite beats and she bounces a little, but only while an
 *   act is taking her somewhere (`walks`). She is drawn where she sets off from.
 */
export function mia(
  pen: Pen,
  x: number,
  y: number,
  facing: 1 | -1,
  how: {
    pose?: MiaPose;
    speaking?: boolean;
    waving?: boolean;
    dancing?: boolean;
    walking?: boolean;
  } = {},
): Mia {
  const {
    pose = "stand",
    speaking = false,
    waving = false,
    dancing = false,
    walking = false,
  } = how;
  // How a leg moves, the first and the other: a step in a dance, a step of a walk.
  const stepping = dancing ? [STEP, STEP_OTHER] : walking ? [WALK, WALK_OTHER] : null;
  const at = (lx: number, ly: number): Pt => [x + lx * facing, y + ly];
  const all = (points: readonly Pt[]): Pt[] => points.map(([lx, ly]) => at(lx, ly));
  let her: Mia | null = null;
  const draw = () => {
    // The backpack, behind her.
    const pack = pen.round(...at(-36, -150), 22, 36, { fill: PACK });
    // Legs, from the hip, and a shoe on the end of each.
    const hips: Pt[] = [
      [-14, -72],
      [14, -72],
    ];
    const legs = hips.map(([hx, hy], index) =>
      pen.line(
        all([
          [hx, hy],
          [hx + Math.sign(hx), -36],
          [hx + 2 * Math.sign(hx), -4],
        ]),
        stepping ? { motion: stepping[index]! } : {},
      ),
    );
    const shoes = [-9, 23].map((sx) => pen.round(...at(sx, 0), 17, 8, { fill: SHOE, width: 3 }));
    // The dress: the skirt, and the body over it from the waist up.
    const skirt = pen.shape(
      all([
        [-33, -126],
        [0, -130],
        [33, -126],
        [40, -96],
        [46, -68],
        [0, -62],
        [-46, -68],
        [-40, -96],
      ]),
      { fill: DRESS, ...(walking ? { motion: BOUNCE } : {}) },
    );
    const body = pen.shape(
      all([
        [-24, -172],
        [0, -178],
        [24, -172],
        [30, -146],
        [35, -116],
        [0, -111],
        [-35, -116],
        [-30, -146],
      ]),
      { fill: DRESS, joint: at(0, -120), pinnedTo: skirt },
    );
    pen.joint(pack, at(-24, -150), body);
    legs.forEach((leg, index) => {
      const [hx, hy] = hips[index]!;
      pen.joint(leg, at(hx, hy), skirt);
      pen.joint(shoes[index]!, at(hx + 2 * Math.sign(hx), -4), leg);
    });
    // Her bunches, then her head over them, then her hair over that.
    const bunches = [-56, 56].map((bx) => pen.round(...at(bx, -204), 16, 18, { fill: HAIR }));
    const head = pen.round(...at(0, -214), 46, 44, {
      fill: SKIN,
      joint: at(0, -174),
      pinnedTo: body,
    });
    // A bunch hangs from the side of her head, and is a moment behind it when it turns.
    bunches.forEach((bunch, index) =>
      pen.joint(bunch, at(index === 0 ? -44 : 44, -208), head, TRAILS),
    );
    const onHead = { joint: at(0, -214), pinnedTo: head };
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
      { fill: HAIR, ...onHead },
    );
    // Her arms, over her hair: a hand that is raised goes where her bunches are, and would
    // be lost behind them. Each is two strokes — the upper arm, from the shoulder, and the
    // forearm with its hand, from the elbow — as an arm cut at the elbow is.
    // Long enough that a hand raised or pointing ends past her bunch and not on it.
    const elbow: Record<MiaPose, Pt> = { stand: [44, -120], wave: [68, -160], cheer: [65, -176] };
    const hand: Record<MiaPose, Pt> = { stand: [41, -82], wave: [87, -193], cheer: [81, -210] };
    const arm = (side: 1 | -1, drawn: MiaPose, motion: Motion | null): Arm => {
      const shoulder = at(22 * side, -160);
      const bend = at(elbow[drawn][0] * side, elbow[drawn][1]);
      const upper = pen.line([shoulder, bend], { wobble: 0.5, joint: shoulder, pinnedTo: body });
      const fore = pen.limb([bend, at(hand[drawn][0] * side, hand[drawn][1])], 8, {
        fill: SKIN,
        wobble: 0.5,
        joint: bend,
        pinnedTo: upper,
        ...(motion ? { motion } : {}),
      });
      return { upper, fore, side };
    };
    const far = arm(-1, pose === "cheer" ? "cheer" : "stand", dancing ? FLING : null);
    const near = arm(1, pose, dancing ? FLING : waving ? WAVE : null);
    // Her face: all of it goes where her head goes.
    const cheek = (cx: number): Pt[] =>
      all([
        [cx - 7, -196],
        [cx, -202],
        [cx + 7, -196],
        [cx, -190],
      ]);
    pen.wash(cheek(-27), CHEEK, onHead);
    pen.wash(cheek(31), CHEEK, onHead);
    // An eye shuts towards its own middle, so that is where its joint is.
    const eyes = [-12, 18].map((ex) =>
      pen.dot(...at(ex, -212), 4.5, { motion: BLINK, joint: at(ex, -212), pinnedTo: head }),
    );
    // Her mouth, shut: a smile. And when she has something to say, a second one over it,
    // open, that talks — it shuts towards its top, as a jaw does. Which of the two is
    // there at a moment is `speaks`'s to say; with nobody saying, the open one covers
    // the other.
    const smile = pen.line(
      all([
        [-8, -189],
        [3.5, -183],
        [15, -189],
      ]),
      { width: 3, ...onHead },
    );
    const open = speaking
      ? pen.shape(
          all([
            [-10, -191],
            [3.5, -192],
            [17, -191],
            [13, -181],
            [3.5, -176],
            [-6, -181],
          ]),
          { fill: MOUTH, width: 3, motion: TALK, joint: at(3.5, -191), pinnedTo: head },
        )
      : null;
    her = {
      facing,
      skirt,
      legs,
      body,
      head,
      arms: { near, far },
      eyes,
      mouth: { shut: [smile], open: open ? [open] : [] },
    };
  };
  pen.together("mia", draw, undefined, dancing ? DANCE : undefined);
  return her!;
}

const FEATHER = "#ffd43b";
const WING = "#fab005";
const BEAK = "#ff922b";
const BELLY = "#fff3bf";

export interface Pip {
  facing: 1 | -1;
  body: StoryElement;
  /** Its head, with everything on it: turned about the neck. */
  head: StoryElement;
  wing: StoryElement;
  mouth: Mouth;
}

export type PipPose = "stand" | "flap";

/**
 * Pip: a small round yellow bird with a round head. About 120 tall.
 *
 * A bird is never quite still: the whole of it bobs, or dances when `dancing` — its legs
 * then stepping on opposite beats — and a wing that is up flaps, on the body that bobs.
 * Its head is its own round, pinned at the neck, with the eye, the beak and the tuft
 * pinned to it: what turns the head turns the lot.
 */
export function pip(
  pen: Pen,
  x: number,
  y: number,
  facing: 1 | -1,
  how: { pose?: PipPose; speaking?: boolean; dancing?: boolean } = {},
): Pip {
  const { pose = "stand", speaking = false, dancing = false } = how;
  const at = (lx: number, ly: number): Pt => [x + lx * facing, y + ly];
  const all = (points: readonly Pt[]): Pt[] => points.map(([lx, ly]) => at(lx, ly));
  let bird: Pip | null = null;
  const draw = () => {
    // Its legs and feet, from the hip.
    const hips = [-9, 9];
    const legs = hips.map((hx, index) =>
      pen.line(
        all([
          [hx, -20],
          [hx, -2],
          [hx * 2, 0],
        ]),
        {
          width: 3,
          stroke: BEAK,
          ...(dancing ? { motion: index === 0 ? STEP : STEP_OTHER } : {}),
        },
      ),
    );
    // Its tail: two feathers, a moment behind the body that carries them.
    const tail = [
      pen.line(
        all([
          [-36, -46],
          [-60, -62],
        ]),
      ),
      pen.line(
        all([
          [-38, -38],
          [-64, -42],
        ]),
      ),
    ];
    // Its body, and the pale front of it.
    const body = pen.round(...at(-2, -44), 38, 32, { fill: FEATHER });
    legs.forEach((leg, index) => pen.joint(leg, at(hips[index]!, -20), body));
    pen.joint(tail[0]!, at(-36, -46), body, TRAILS);
    pen.joint(tail[1]!, at(-38, -38), body, TRAILS);
    pen.wash(
      all([
        [-8, -36],
        [8, -50],
        [24, -40],
        [18, -22],
        [0, -20],
      ]),
      BELLY,
      { joint: at(8, -36), pinnedTo: body },
    );
    // Its wing: folded, or up in the air and flapping, from where it joins the body.
    const root = pose === "flap" ? at(-16, -56) : at(-20, -56);
    const wing = pen.shape(
      pose === "flap"
        ? [root, at(-40, -90), at(-26, -98), at(-2, -62)]
        : [root, at(-42, -40), at(-22, -26), at(-4, -40)],
      {
        fill: WING,
        joint: root,
        pinnedTo: body,
        ...(pose === "flap" ? { motion: FLAP } : {}),
      },
    );
    // Its head, on its neck.
    const head = pen.round(...at(16, -82), 25, 23, {
      fill: FEATHER,
      joint: at(8, -62),
      pinnedTo: body,
    });
    // The tuft on it.
    pen.line([at(10, -104), at(6, -120)], { joint: at(10, -104), pinnedTo: head, loose: TRAILS });
    pen.line([at(18, -104), at(24, -121)], { joint: at(18, -104), pinnedTo: head, loose: TRAILS });
    // Its beak, shut. And when it has something to say, an open one over it: the two
    // halves as one stroke, which shuts towards the hinge between them. One stroke, and
    // not a half and a half: strokes of one drawing arrive a moment apart and count their
    // acts each from its own arrival, so two halves would open one after the other.
    const hinge = at(39, -78);
    const beak = { fill: BEAK, width: 3, sharp: true, wobble: 0.4, joint: hinge, pinnedTo: head };
    const shut = pen.shape(
      all([
        [40, -84],
        [58, -78],
        [40, -72],
      ]),
      beak,
    );
    const open = speaking
      ? pen.shape(
          all([
            [39, -87],
            [61, -86],
            [46, -78],
            [58, -70],
            [39, -69],
          ]),
          { ...beak, motion: CHIRP },
        )
      : null;
    // Its eye.
    const eye = { motion: BLINK_LATER, joint: at(22, -86), pinnedTo: head };
    pen.round(...at(22, -86), 9, 9, { fill: "#ffffff", width: 3, ...eye });
    pen.dot(...at(25, -86), 4, eye);
    bird = { facing, body, head, wing, mouth: { shut: [shut], open: open ? [open] : [] } };
  };
  pen.together("pip", draw, undefined, dancing ? DANCE : BOB);
  return bird!;
}

// What they do. Each is acts — a time after the figure arrived, and where a part ends up
// from as it was drawn — on the one part that does it: what is pinned to that part goes
// with it, and is told nothing.

/**
 * How long a mouth that is shut again is there before the open one goes, and the open one
 * before the shut one goes: the two are strokes of one drawing and arrive a few
 * milliseconds apart, and each counts its acts from its own arrival. So they overlap by
 * this — the open one is over the other and covers it — and there is never a moment with
 * no mouth at all.
 */
const SWAP_OVERLAP = 60;

/**
 * `who` speaks from `from` to `until`, in milliseconds after they arrived: the open mouth
 * is there for that long, talking, and the shut one before and after. The two are a swap
 * set — one drawn over the other, each hidden in its turn.
 */
export function speaks(pen: Pen, who: { mouth: Mouth }, from: number, until: number): void {
  for (const open of who.mouth.open) {
    pen.acts(open, [
      { at: 0, over: 0, seen: false },
      { at: from, over: 0 },
      { at: until, over: 0, seen: false },
    ]);
  }
  for (const shut of who.mouth.shut) {
    pen.acts(shut, [
      { at: from + SWAP_OVERLAP, over: 0, seen: false },
      { at: until - SWAP_OVERLAP, over: 0 },
    ]);
  }
}

/** One arm, raised: how far the upper arm turns, and the forearm on it, for an arm on the right. */
const RAISED = { wave: [-61, -93], cheer: [-81, -78], wow: [-76, -68] } as const;

function raise(
  pen: Pen,
  her: Mia,
  arm: Arm,
  [upper, fore]: readonly [number, number],
  when: { at: number; over: number; ease?: "bounce" },
): void {
  // An arm on her other side is the mirror of this one, and so is one on a figure that
  // faces the other way: the turn goes the other way round each time.
  const way = arm.side * her.facing;
  pen.acts(arm.upper, [{ ...when, turn: upper * way }]);
  pen.acts(arm.fore, [{ ...when, turn: fore * way }]);
}

/** She raises the arm on the side she faces, `at` after she arrived, and it stays up. */
export function waves(pen: Pen, her: Mia, at: number): void {
  raise(pen, her, her.arms.near, RAISED.wave, { at, over: 500 });
}

/** She throws both arms up, and they stay up: `bounce` for arms flung past where they end. */
export function cheers(pen: Pen, her: Mia, at: number, bounce = false): void {
  const when = bounce ? ({ at, over: 600, ease: "bounce" } as const) : { at, over: 450 };
  raise(pen, her, her.arms.near, bounce ? RAISED.wow : RAISED.cheer, when);
  raise(pen, her, her.arms.far, bounce ? RAISED.wow : RAISED.cheer, when);
}

/**
 * She walks: `by` across the scene, from where she is drawn, setting off `at` after she
 * arrived and taking `over`. One act on her skirt, and the rest of her is pinned to it —
 * what "Move it to…" and a click on her mark write (`moveActTo`, `docs/reference/rig.md` ›
 * "Moved by pointing"). Her legs are told nothing here: a figure drawn `walking` steps
 * while this act is under way and stands when it is done.
 */
export function walks(pen: Pen, her: Mia, at: number, over: number, by: number): void {
  pen.acts(her.skirt, [{ at, over, dx: by }]);
}

/**
 * She points with the arm on the side she faces. `turns` are the upper arm's and the
 * forearm's, **as the engine's "Reach for…" gave them** for the place she points at
 * (`reachActAt`): the script does not work out an angle, and `worldTour.spec.ts` asks the
 * engine again and holds these to its answer.
 */
export function points(
  pen: Pen,
  her: Mia,
  at: number,
  turns: readonly [upper: number, fore: number],
): void {
  pen.acts(her.arms.near.upper, [{ at, over: 500, turn: turns[0] }]);
  pen.acts(her.arms.near.fore, [{ at, over: 500, turn: turns[1] }]);
}

/**
 * She bows, and comes back: her body turns forward from the waist, and her head a little
 * further on it. Her arms, her backpack and her face are told nothing — they are pinned.
 */
export function bows(pen: Pen, her: Mia, at: number): void {
  const [down, back] = [
    { at, over: 450 },
    { at: at + 1150, over: 450 },
  ];
  pen.acts(her.body, [{ ...down, turn: 28 * her.facing }, back]);
  pen.acts(her.head, [{ ...down, turn: 14 * her.facing }, back]);
}

/** A head lifted `up` degrees — down, when negative — as an act's turn for `who`. */
export const lifted = (who: { facing: 1 | -1 }, up: number): number => -up * who.facing;

/** Two quick nods of the head, the first `at` after it arrived: what a chirp looks like. */
export function nods(who: { facing: 1 | -1 }, at: number): Act[] {
  const down = lifted(who, -13);
  return [
    { at, over: 130, turn: down },
    { at: at + 170, over: 150 },
    { at: at + 400, over: 130, turn: down },
    { at: at + 570, over: 170 },
  ];
}
