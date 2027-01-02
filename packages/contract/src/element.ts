import { z } from "zod";
import {
  FONT_WEIGHT_STEP,
  MAX_COLOR_LENGTH,
  MAX_ELEMENTS_PER_BOARD,
  MAX_FONT_FAMILY,
  MAX_FONT_WEIGHT,
  MAX_GROUP_DEPTH,
  MAX_ID_LENGTH,
  MAX_DRAW_PLAN_LENGTH,
  MAX_FILM_NAME_LENGTH,
  MAX_IMAGE_DATA_URL_LENGTH,
  MAX_LETTER_SPACING,
  MAX_LINE_HEIGHT,
  MAX_POINTS_PER_ELEMENT,
  MAX_SOUND_DATA_URL_LENGTH,
  MAX_SQUEEZE,
  MAX_TEXT_LENGTH,
  MAX_URL_LENGTH,
  MIN_FONT_WEIGHT,
  MIN_LETTER_SPACING,
  MIN_LINE_HEIGHT,
  MIN_SQUEEZE,
} from "./limits.ts";

/**
 * Wire schema for a draw element, mirroring `engine/src/types.ts`.
 *
 * The engine is the source of truth for the shape; this is the validating gate in
 * front of it. A new element type or style has to land here before the API will
 * store it, which is deliberate: unknown geometry should fail loudly at the
 * boundary, not surface as a blank shape three sessions later.
 *
 * Unknown keys are stripped rather than rejected (zod's default), so an engine
 * that starts emitting an extra field keeps working against an older API.
 */

export const DRAW_ELEMENT_TYPES = [
  "rectangle",
  "diamond",
  "ellipse",
  "line",
  "arrow",
  "freedraw",
  "text",
  "image",
  "frame",
  "embed",
  "stickynote",
  "figure",
] as const;

export const FILL_STYLES = ["hachure", "cross-hatch", "solid", "zigzag"] as const;
export const STROKE_STYLES = ["solid", "dashed", "dotted"] as const;
/** The oracle's modern `Arrowhead | CardinalityArrowhead` union, in
 *  `packages/excalidraw/actions/actionProperties.tsx`'s own picker order — mirrors
 *  `engine/src/types.ts`'s `ARROWHEADS` exactly. What anything on this side ever writes. */
export const ARROWHEADS = [
  "none",
  "arrow",
  "triangle",
  "triangle_outline",
  "circle",
  "circle_outline",
  "diamond",
  "diamond_outline",
  "bar",
  "cardinality_one",
  "cardinality_many",
  "cardinality_one_or_many",
  "cardinality_exactly_one",
  "cardinality_zero_or_one",
  "cardinality_zero_or_many",
] as const;

/** Wire spellings a board saved before this change may still carry
 *  (`packages/element/src/types.ts`'s `ArrowheadLegacy`) — accepted here so an old board
 *  keeps loading unchanged; the engine's own deserializer normalizes them to their modern
 *  value (`dot` -> `circle`, `crowfoot_one` -> `cardinality_one`, `crowfoot_many` ->
 *  `cardinality_many`, `crowfoot_one_or_many` -> `cardinality_one_or_many`) on the way in,
 *  and nothing on this side ever emits one back out. */
export const LEGACY_ARROWHEADS = [
  "dot",
  "crowfoot_one",
  "crowfoot_many",
  "crowfoot_one_or_many",
] as const;

/** What the wire schema accepts for `startArrowhead` / `endArrowhead` — modern values plus
 *  the legacy spellings above. Kept apart from {@link ARROWHEADS} so a picker or any other
 *  caller wanting only what a client may *write* does not have to filter legacy names back
 *  out. */
export const WIRE_ARROWHEADS = [...ARROWHEADS, ...LEGACY_ARROWHEADS] as const;
export const TEXT_ALIGNS = ["left", "center", "right"] as const;
export const VERTICAL_ALIGNS = ["top", "middle", "bottom"] as const;
/** How an arrow end sits on its shape: exactly on its anchor, or a gap clear of the outline. */
export const BIND_MODES = ["inside", "orbit"] as const;
/** A figure's shape. Mirrors the engine's `FigureKind` (`scene/figure.rs`). */
export const FIGURE_KINDS = [
  "polygon",
  "star",
  "parallelogram",
  "trapezoid",
  "cylinder",
  "document",
] as const;

/**
 * Rejects NaN and both infinities. Written as a refine rather than `.finite()`
 * because that helper's status differs across zod majors, and a NaN coordinate
 * reaching the renderer blanks the whole canvas.
 */
const finite = z.number().refine((value) => Number.isFinite(value), {
  message: "must be a finite number",
});

// A length that may be nothing, and one that may not. No ceiling on either: an element is
// stored at the scale it was made at (`sizeScale` below), the camera goes ten decades each
// way of 100%, and the engine multiplies a width, a font and a corner by that scale before
// they get here (`docs/reference/depth.md`). A ceiling here is an element refused, and one
// refused element is a whole save refused. `x`, `y`, `width` and `height` never had one.
const length = finite.min(0);
const size = finite.refine((value) => value > 0, { message: "must be more than 0" });

const finiteInt = finite.refine((value) => Number.isInteger(value), {
  message: "must be an integer",
});

/**
 * Colors are drawn into a canvas, never interpolated into HTML or CSS text, so
 * there is no injection sink to defend — only length, to keep a 4MB string out of
 * the database.
 */
const color = z.string().min(1).max(MAX_COLOR_LENGTH);

const point = z.tuple([finite, finite]);

/**
 * How hard a pen pressed at one point of a stroke: from 0, barely touching, to 1, as hard
 * as it goes. All a pointer reports (`PointerEvent.pressure`), and all the engine writes.
 */
const pressure = finite.min(0).max(1);

/**
 * Where on a shape an arrow end is anchored: a ratio of the shape's unrotated width and
 * height, `[0.5, 0.5]` its centre. Bounded as the engine clamps it
 * (`FIXED_POINT_BOUND`), so a document cannot put an arrow end unboundedly far away.
 */
const anchorRatio = finite.min(-10).max(10);
const fixedPoint = z.tuple([anchorRatio, anchorRatio]);

/**
 * A segment of an elbow arrow the person moved, which its route keeps (Excalidraw's
 * `FixedSegment`): the one ending at point `index`, so the first is 1, with its two ends
 * relative to the arrow's `x`/`y` like its points.
 */
const fixedSegment = z.object({
  index: finiteInt.min(1).max(MAX_POINTS_PER_ELEMENT),
  start: point,
  end: point,
});

/**
 * An image's picture: a base64 `data:image/…` URL and nothing else.
 *
 * Only ever decoded by an `<img>` and drawn into a canvas, where an SVG's scripts do not
 * run; the pattern still refuses anything that is not a picture, so a crafted document
 * cannot use the field to carry a `javascript:` or remote URL into the page.
 */
const imageDataUrl = z
  .string()
  .max(MAX_IMAGE_DATA_URL_LENGTH)
  .regex(/^data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/]*={0,2}$/, {
    message: "must be a base64 data:image URL",
  });

/**
 * A figure's own two controls — the inspector's sides stepper and ratio slider.
 * Mirrors the engine's `SIDES_RANGE`/`RATIO_RANGE` (`scene/figure.rs`); both are
 * optional here exactly as there, so an absent value keeps falling back to the
 * kind's own default rather than this schema stamping one on.
 */
const figureSchema = z.object({
  kind: z.enum(FIGURE_KINDS),
  sides: finiteInt.min(3).max(12).optional(),
  ratio: finite.min(0.05).max(0.95).optional(),
});

/**
 * Playback (`engine/crates/draw-engine/src/scene/playback.rs`): how an element comes in
 * when its scene is played, and a frame's timing as a scene. No oracle — Excalidraw has no
 * animation. The lists mirror the engine's `ENTER_KINDS`, `ENTER_SPEEDS` and
 * `SCENE_TRANSITIONS` (`engine/src/types.ts`).
 *
 * Four entrances move a thing into its place rather than drawing it: it is built up from
 * below, dropped from above, slid in from the side, or grown from its base. And `scratch`
 * neither draws nor moves it: it is whole from the first moment and covered, and a scribble
 * uncovers it.
 *
 * Three more are what a cut-out film is made of (a fresh design, 2026-12-29): `cut`, there
 * whole at its turn; `pieces`, a group's parts one at a beat; `wipe`, uncovered by one hard
 * edge from a side or going round (`WIPE_FROMS`) — "At once", "Bit by bit" and "Uncovered" to a
 * person.
 */
export const ENTER_KINDS = [
  "draw",
  "fade",
  "pop",
  "none",
  "build",
  "drop",
  "slide",
  "grow",
  "scratch",
  "cut",
  "pieces",
  "wipe",
] as const;
export const ENTER_SPEEDS = ["slow", "normal", "fast"] as const;
/** Where the edge of a `wipe` sets off from. Mirrors the engine's `WipeFrom`. */
export const WIPE_FROMS = ["left", "right", "top", "bottom", "round"] as const;
/**
 * The order a picture is drawn in along its plan (`drawPlan`): as the plan has it, from
 * the left, from the top, or from its edges in — the engine's `DrawOrder`
 * (`scene/draw_plan.rs`). Read only of a picture that is drawn in.
 */
export const DRAW_ORDERS = ["plan", "across", "down", "inward"] as const;
export const SCENE_TRANSITIONS = ["fly", "cut", "fade"] as const;
/**
 * What a film is seen drawn with: a pen by itself, or a right or a left hand holding one.
 * Mirrors the engine's `DrawsWith` (`scene/hand.rs`, `docs/reference/hand.md`). A fresh
 * design, 2026-12-30.
 */
export const DRAWS_WITH = ["pen", "right", "left"] as const;
/** The longest a scene can be told to stay: ten minutes, the engine's `MAX_HOLD_MS`. */
export const MAX_SCENE_HOLD_MS = 600_000;
/**
 * The most pictures of the video one step of a stepped scene lasts: the engine's
 * `MAX_SCENE_STEP`. A step is a count of pictures and not of milliseconds, so that it is
 * the same in every picture of an export (`docs/reference/playback.md` › "The rhythm").
 */
export const MAX_SCENE_STEP = 12;
/** The rates a film can be made at, in pictures a second. Mirrors the engine's `FILM_RATES`. */
export const FILM_RATES = [24, 25, 30, 60] as const;
/** How a thing told to leave goes. Mirrors the engine's `LeaveKind`. */
export const LEAVE_KINDS = ["cut"] as const;
/** The longest a thing can be told to stay before it leaves: the engine's `MAX_STAY_MS`. */
export const MAX_STAY_MS = 600_000;
/** The longest pause there is before a piece: the engine's `MAX_WAIT_MS`. */
export const MAX_WAIT_MS = 600_000;

/**
 * Motion (`engine/crates/draw-engine/src/scene/motion.rs`): how an element that has
 * arrived keeps moving while its scene is played. No oracle — Excalidraw has no
 * animation. The lists mirror the engine's `MOTION_KINDS` and `MOTION_AMOUNTS`
 * (`engine/src/types.ts`); a motion's speed is an entrance's, `ENTER_SPEEDS`.
 *
 * Only the words are checked here. What each one does — the pivot, the period, how far —
 * is the engine's, and a kind that cannot apply to an element (a `wave` on a rectangle) is
 * the engine's to fall back from, not this schema's to refuse.
 */
export const MOTION_KINDS = [
  "sway",
  "bob",
  "drift",
  "wave",
  "swing",
  "flap",
  "dance",
  "spin",
  "pulse",
  "boil",
  "talk",
  "blink",
] as const;
export const MOTION_AMOUNTS = ["small", "normal", "big"] as const;
/** The most motions one element carries: the panel has a row for each. */
export const MAX_MOTIONS = 3;

/**
 * `kind` absent is not "draw": it is "as its scene says everything in it enters"
 * (`sceneTimingSchema.enter`), which is drawn when the scene says nothing. `from` is the
 * side a `wipe` comes from, absent being the left; no other entrance reads it, and it
 * may stand by itself on a thing that enters as its scene says.
 */
const entranceSchema = z.object({
  kind: z.enum(ENTER_KINDS).optional(),
  speed: z.enum(ENTER_SPEEDS).optional(),
  with: z.boolean().optional(),
  from: z.enum(WIPE_FROMS).optional(),
  // The order a picture is drawn in along its plan; absent is the plan's own.
  order: z.enum(DRAW_ORDERS).optional(),
  // The key of the piece it is in (`docs/reference/pieces.md`): what shares one arrives
  // together, the pieces in the order of their keys, whatever is in front of what. Any
  // number: the bit after the point tells two pieces begun at one moment apart.
  at: finite.optional(),
  // How long after the entrance before it has arrived this one begins, in milliseconds.
  wait: finiteInt.min(0).max(MAX_WAIT_MS).optional(),
});

/**
 * An element that does not stay to the end: it is gone `stay` milliseconds after it has
 * arrived. `kind` is required — it is how it goes, and more ways are to come — and an
 * absent `stay` is the engine's `DEFAULT_STAY_MS`, 1,200. Absent altogether on everything
 * that stays. Declared, or the schema would strip it and a card that flashes by would sit
 * on the page for good after a reload.
 */
const leaveSchema = z.object({
  kind: z.enum(LEAVE_KINDS),
  stay: finiteInt.min(0).max(MAX_STAY_MS).optional(),
});

/**
 * One motion. `kind` is required — a motion with none says nothing — and the rest are
 * optional and undefaulted, as the engine stores them: an absent speed or amount is
 * `normal`, an absent `together` is `false` (the element moves by itself, not its group as
 * one body), an absent `offset` is 0, and none of them is written for an element that left
 * it at that.
 *
 * `offset` is how far into its cycle the motion already is when the clock starts, as a
 * share of one cycle: two legs with the same swing, one of them at 0.5, step. Declared, or
 * the schema would strip it and they would swing together after a reload.
 *
 * `stiff` and `going` are each a yes or a no, absent being no: a swing or a flap that
 * turns its line as one piece and does not bend it, and a motion that moves only while
 * the thing is going somewhere (`docs/reference/motion.md`). The engine writes each only
 * when it is `true`. A `false` is taken all the same, as `together`'s is: the engine
 * hands a document's motion back as it read it, and a board that could not be saved for
 * saying "no" would be worse than one that says it. Declared, or the schema would strip
 * them and a walk would be a bend that never stops after a reload.
 */
const motionSchema = z.object({
  kind: z.enum(MOTION_KINDS),
  speed: z.enum(ENTER_SPEEDS).optional(),
  amount: z.enum(MOTION_AMOUNTS).optional(),
  together: z.boolean().optional(),
  offset: finite.min(0).max(1).optional(),
  stiff: z.boolean().optional(),
  going: z.boolean().optional(),
});

/**
 * Rig (`engine/crates/draw-engine/src/scene/rig.rs`, `docs/reference/rig.md`): the point
 * an element turns about, what it is pinned to, and what it does once. No oracle. The
 * limits mirror the engine's, which reads a value outside them as the nearest inside and
 * never writes one.
 */
export const ACT_EASES = ["bounce"] as const;
/** The most acts one element has. */
export const MAX_ACTS = 8;
/** The latest an act begins after its element arrived, and the longest it takes, in ms. */
export const MAX_ACT_AT_MS = 600_000;
export const MAX_ACT_OVER_MS = 60_000;
/** The furthest an act turns a thing either way, in degrees: four times round. */
export const MAX_ACT_TURN = 1440;
export const MIN_ACT_SCALE = 0.05;
export const MAX_ACT_SCALE = 20;
/** The longest a thing trails behind what it is pinned to, in ms. */
export const MAX_LOOSE_MS = 1000;
/** How often acts may start over: from a fifth of a second to the longest list there is. */
export const MIN_ACTS_EVERY_MS = 200;
export const MAX_ACTS_EVERY_MS = MAX_ACT_AT_MS + MAX_ACT_OVER_MS;

/**
 * A joint: `x`, `y` in the element's own unrotated coordinates, as its points are; `to`
 * the id of the element it is pinned to; `loose` how many milliseconds it trails behind
 * that. Only the place is required. `to` is an id and nothing more is asked of it here:
 * one that names nothing is read as pinned to nothing, which is how a pinned thing
 * outlives what it was pinned to.
 */
const jointSchema = z.object({
  x: finite,
  y: finite,
  to: z.string().min(1).max(MAX_ID_LENGTH).optional(),
  loose: finite.min(0).max(MAX_LOOSE_MS).optional(),
});

/** The most samples a cut stroke keeps from past one of its cut ends. */
export const MAX_CUT_SAMPLES = 2;

const cutSamples = z.array(point).min(1).max(MAX_CUT_SAMPLES).optional();
const cutPressures = z.array(pressure).min(1).max(MAX_CUT_SAMPLES).optional();

/**
 * What a freehand stroke cut in two at a joint keeps of the stroke it was: the samples
 * that were past each cut end — `before` its first point, `after` its last — in its own
 * coordinates, as its points are. The engine makes the ink at the cut from them, so the
 * two pieces at rest are drawn as the one stroke was. An end that was not cut has none,
 * and neither list is ever empty.
 *
 * A stroke that carries its own width (`pressures`, below) keeps with those samples how
 * hard the pen pressed at each — `beforePressures`, `afterPressures`, one for each sample
 * of that end — because the line is as wide at the cut as the samples either side of it
 * were pressed, and one of those is past the cut.
 */
const cutSchema = z.object({
  before: cutSamples,
  after: cutSamples,
  beforePressures: cutPressures,
  afterPressures: cutPressures,
});

/**
 * One act: `at` is required — an act with no time happens never — and the rest are
 * optional and undefaulted, as the engine stores them: an absent `over` is 400 ms, an
 * absent `turn`, `dx` or `dy` is 0, an absent `scale` is 1, an absent `seen` is true, and
 * an absent `ease` is the smooth step. `dx` and `dy` are lengths like `x` and `y`: any
 * finite number.
 */
const actSchema = z.object({
  at: finite.min(0).max(MAX_ACT_AT_MS),
  over: finite.min(0).max(MAX_ACT_OVER_MS).optional(),
  turn: finite.min(-MAX_ACT_TURN).max(MAX_ACT_TURN).optional(),
  dx: finite.optional(),
  dy: finite.optional(),
  scale: finite.min(MIN_ACT_SCALE).max(MAX_ACT_SCALE).optional(),
  seen: z.boolean().optional(),
  ease: z.enum(ACT_EASES).optional(),
});

/**
 * A scene's voice, the bytes: a base64 `data:audio/…` URL and nothing else.
 *
 * Only ever handed to the browser's audio decoder; the pattern still refuses anything
 * that is not a sound, so a crafted document cannot use the field to carry a
 * `javascript:` or remote URL into the page. The engine's `is_sound`.
 */
const soundDataUrl = z
  .string()
  .max(MAX_SOUND_DATA_URL_LENGTH)
  .regex(/^data:audio\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/]*={0,2}$/, {
    message: "must be a base64 data:audio URL",
  });

/** The longest a take's id may be, and its loudness: a byte every 20 ms of ten minutes, in base64. */
export const MAX_VOICE_ID_LENGTH = 64;
export const MAX_VOICE_ENV_LENGTH = 40_000;
/** What a take may be turned down or up to, in percent of how it was recorded. */
export const MIN_VOICE_GAIN = 10;
export const MAX_VOICE_GAIN = 800;

/**
 * A scene's voice, the small part (`engine/…/scene/voice.rs` › `SceneVoice`): which take
 * it is, how long, how loud every 20 ms, and the two ends it is trimmed to. The bytes are
 * the frame's `sound`, which is big bytes (`blobs.ts`) and travels apart.
 */
const sceneVoiceSchema = z.object({
  id: z.string().min(1).max(MAX_VOICE_ID_LENGTH),
  ms: finiteInt.min(1).max(MAX_SCENE_HOLD_MS),
  env: z
    .string()
    .max(MAX_VOICE_ENV_LENGTH)
    .regex(/^[A-Za-z0-9+/]*={0,2}$/, { message: "must be base64" })
    .optional(),
  gain: finiteInt.min(MIN_VOICE_GAIN).max(MAX_VOICE_GAIN).optional(),
  from: finiteInt.min(0).max(MAX_SCENE_HOLD_MS).optional(),
  to: finiteInt.min(0).max(MAX_SCENE_HOLD_MS).optional(),
});

const sceneTimingSchema = z.object({
  hold: finiteInt.min(0).max(MAX_SCENE_HOLD_MS).optional(),
  transition: z.enum(SCENE_TRANSITIONS).optional(),
  // A flipbook's cel (`engine/…/engine/flipbook.rs`): what it holds is there at once, and
  // the frame it follows, whose content is ghosted under it while it is drawn on.
  instant: z.boolean().optional(),
  after: z.string().min(1).max(MAX_ID_LENGTH).optional(),
  // Its rhythm — how many pictures of the video a step lasts; absent is smooth — and how
  // everything in it enters that does not say how itself; absent is drawn.
  step: finiteInt.min(1).max(MAX_SCENE_STEP).optional(),
  enter: z.enum(ENTER_KINDS).optional(),
  // A scene made from a script (`engine/…/engine/script.rs`): the sentence said over it,
  // and how long it is meant to last, drawing included, as estimated from that sentence's
  // words. Both optional and undefaulted — a frame nobody scripted carries neither — and
  // both have to be here, or they would be stripped on the way in and a video's scenes
  // would lose their sentences and fall back to the default length after a reload.
  note: z.string().min(1).max(MAX_TEXT_LENGTH).optional(),
  target: finiteInt.min(0).max(MAX_SCENE_HOLD_MS).optional(),
  // What is said over the scene, the small part. Optional and undefaulted like the rest:
  // a frame nobody narrated carries none. Declared, or a narrated scene would come back
  // from the server silent and as long as its words.
  voice: sceneVoiceSchema.optional(),
  // What the whole film is made with — pictures a second, and its paper — the same on
  // every frame, since a board has no record of its own to keep them in. Absent: 30, and
  // whatever paper each screen has.
  rate: z.literal(FILM_RATES).optional(),
  paper: z
    .string()
    .regex(/^#[0-9a-f]{6}$/, { message: "must be a colour, #rrggbb" })
    .optional(),
  // What the whole film is seen drawn with; absent is nothing. One choice, written on every
  // frame by one call, because a film's settings live on its frames.
  pen: z.enum(DRAWS_WITH).optional(),
});

export const drawElementSchema = z.object({
  id: z.string().min(1).max(MAX_ID_LENGTH),
  type: z.enum(DRAW_ELEMENT_TYPES),

  x: finite,
  y: finite,
  width: finite,
  height: finite,
  angle: finite,

  strokeColor: color,
  backgroundColor: color,
  fillStyle: z.enum(FILL_STYLES),
  strokeWidth: length,
  strokeStyle: z.enum(STROKE_STYLES),
  roughness: finite.min(0).max(10),
  opacity: finite.min(0).max(100),
  roundness: finite.nullable(),
  // An explicit corner radius from the in-place handle. Optional and undefaulted for the
  // same reason as the text fields below: every rounded shape saved before this existed
  // uses the adaptive corner, and stamping a value onto them on the way through the server
  // would change how every one of them looks.
  cornerRadius: length.optional(),

  seed: finite,
  points: z.array(point).max(MAX_POINTS_PER_ELEMENT).optional(),
  // Only a freehand stroke's: how hard the pen pressed at each of its points (Excalidraw's
  // `pressures` and `simulatePressure`, `packages/element/src/types.ts@1118751f:434-435`).
  // With one for every point the stroke carries its own width — as wide at each point as it
  // was pressed, with round ends, and one width from end to end when they are all one number
  // (`docs/reference/drawing.md` › "A stroke carries its own width"). Optional and
  // undefaulted like everything beside them: a stroke a mouse drew, and every stroke saved
  // before this existed, carries neither and is drawn exactly as it was. Declared, or the
  // schema would strip them and a pen's line would come back from the server as a mouse's.
  //
  // The oracle's empty list is taken (it is what Excalidraw writes for a stroke that has
  // none), and how many there are is not judged against the points: the engine reads a
  // list of any other length as none, and a board refused for one could never be saved.
  // `simulatePressure: true` says the pressures are not read; absent is `false`.
  pressures: z.array(pressure).max(MAX_POINTS_PER_ELEMENT).optional(),
  simulatePressure: z.boolean().optional(),
  // How a freehand stroke is drawn: one width from end to end, or varying with the hand —
  // Excalidraw's `strokeOptions` (`packages/element/src/types.ts@1118751f:425-436`), less
  // its `streamline`, which nothing here reads. Undefaulted: absent is every stroke drawn
  // before 2026-12-30, which is drawn exactly as it was.
  strokeOptions: z.object({ variability: z.enum(["constant", "variable"]) }).optional(),
  // A line closed on its first point, filled like a shape (Excalidraw's `polygon`,
  // `packages/element/src/types.ts@1118751f:382`). Optional and undefaulted: a line
  // saved before this existed carries none, and absent must read as `false` — the open
  // polyline it always was.
  polygon: z.boolean().optional(),

  startBinding: z.string().max(MAX_ID_LENGTH).nullable().optional(),
  endBinding: z.string().max(MAX_ID_LENGTH).nullable().optional(),
  // Where each bound end sits on its shape, and how. Optional and undefaulted: an arrow
  // saved before anchors existed carries neither, which the engine reads as the centre in
  // orbit — exactly how every such arrow was always drawn.
  startFixedPoint: fixedPoint.optional(),
  endFixedPoint: fixedPoint.optional(),
  startBindMode: z.enum(BIND_MODES).optional(),
  endBindMode: z.enum(BIND_MODES).optional(),
  startArrowhead: z.enum(WIRE_ARROWHEADS).optional(),
  endArrowhead: z.enum(WIRE_ARROWHEADS).optional(),
  // An elbow arrow, routed round its shapes in horizontal and vertical runs (Excalidraw's
  // `elbowed`, `packages/element/src/types.ts@1118751f:394-408`). Optional and
  // undefaulted: an arrow saved before these existed is a sharp or curved one, and stays
  // one. `fixedSegments` are the segments its route keeps, `null` the oracle's none;
  // `startIsSpecial`/`endIsSpecial` mark the extra corner a kept route puts beside an end.
  elbowed: z.boolean().optional(),
  fixedSegments: z.array(fixedSegment).max(MAX_POINTS_PER_ELEMENT).nullable().optional(),
  startIsSpecial: z.boolean().nullable().optional(),
  endIsSpecial: z.boolean().nullable().optional(),

  text: z.string().max(MAX_TEXT_LENGTH).optional(),
  // The text model, all optional and undefaulted like the alignments below: a text saved
  // before them carries none, and the engine reads absent as what it always drew — `text`
  // is the source, the system font, a line height of 1.25, a label wrapped in its shape.
  // `originalText` is the source before wrapping (`text` stays what is drawn); `fontFamily`
  // is Excalidraw's numeric id; `lineHeight` a multiple of the font size; `wrap: false`
  // keeps a label's hard lines and widens its shape instead.
  originalText: z.string().max(MAX_TEXT_LENGTH).optional(),
  fontFamily: finiteInt.min(1).max(MAX_FONT_FAMILY).optional(),
  lineHeight: finite.min(MIN_LINE_HEIGHT).max(MAX_LINE_HEIGHT).optional(),
  wrap: z.boolean().optional(),
  // How a text's letters are drawn, ours and not the oracle's (2026-12-29): how heavy, the
  // space after each in em, and how wide. Undefaulted for the same reason as the rest:
  // absent is the face's own weight, no space and the letters as they are, which is what
  // every text saved before these drew.
  fontWeight: finiteInt
    .min(MIN_FONT_WEIGHT)
    .max(MAX_FONT_WEIGHT)
    .multipleOf(FONT_WEIGHT_STEP)
    .optional(),
  letterSpacing: finite.min(MIN_LETTER_SPACING).max(MAX_LETTER_SPACING).optional(),
  squeeze: finite.min(MIN_SQUEEZE).max(MAX_SQUEEZE).optional(),
  fontSize: size.optional(),
  // Optional rather than defaulted, and the distinction is load-bearing: absent means
  // nobody chose, which the engine resolves through the element's role — free text reads
  // from the left, a label centres in its shape. Giving either a `.default()` here would
  // stamp a value onto every element that passes through the server and silently
  // re-align every label saved before these fields existed.
  textAlign: z.enum(TEXT_ALIGNS).optional(),
  verticalAlign: z.enum(VERTICAL_ALIGNS).optional(),
  // `false` for a column dragged out with the text tool, which keeps its width and wraps
  // inside it. Optional and undefaulted for the same reason as the alignments: every text
  // saved before this field existed sized itself to its glyphs, and stamping `true` onto
  // them on the way through the server would write a choice nobody made.
  autoResize: z.boolean().optional(),
  // Only a label's: how far along its arrow's drawn path it sits, as a **fraction of that
  // path's length** (Excalidraw's `labelPosition`,
  // `packages/element/src/types.ts@1118751f:290`). A fraction and not a world-unit offset,
  // so a label stays where it was put when the arrow is lengthened.
  //
  // Any finite number, **not** bounded to [0, 1], because the engine reads it clamped
  // (`isFiniteNumber(x) ? clamp(x, 0, 1) : null`, `restore.ts@1118751f:573-575`) and so
  // should the boundary. Refusing one here would throw a whole board away over a float
  // overshoot — and a drag genuinely produces `0.2500000018`, so an overshoot is a value
  // this schema has to carry, not a value to reject. `finite` still turns away the NaN and
  // the infinities, which are the ones that cannot be read as a position at all. Absent —
  // every label saved before this existed — is the middle, where it was always drawn.
  labelPosition: finite.optional(),
  containerId: z.string().max(MAX_ID_LENGTH).nullable().optional(),
  boundTextId: z.string().max(MAX_ID_LENGTH).nullable().optional(),
  // The groups this element is in, **innermost first**. The array *is* the nesting:
  // there is no group entity and no parent pointer, just ids that several elements
  // share. Mirrors the engine's `group_ids`; see `docs/reference/groups.md`.
  groupIds: z.array(z.string().max(MAX_ID_LENGTH)).max(MAX_GROUP_DEPTH).optional(),
  // The pre-array spelling, still accepted so boards saved before groups could nest keep
  // loading. The engine folds it into `groupIds` on the way in and writes only the array
  // back, so a document is in the old shape at most once.
  groupId: z.string().max(MAX_ID_LENGTH).nullable().optional(),
  locked: z.boolean().optional(),
  // Only an image's: a picture to draw over (`docs/reference/tracing.md`). It is on the
  // board and in nothing the board makes: never played, never exported. Optional and
  // undefaulted. Undeclared, it was stripped here, and what comes back from a save is an
  // ordinary picture: it plays, and it is in her video.
  underlay: z.boolean().optional(),
  // The frame an element belongs to, and a frame's label. Missing here, both were
  // stripped on the way in: after a reload nothing was inside any frame, so moving a
  // frame left its contents behind, and every frame had lost its name.
  frameId: z.string().max(MAX_ID_LENGTH).nullable().optional(),
  name: z.string().max(MAX_TEXT_LENGTH).nullable().optional(),
  // A frame's place on the presentation path (`docs/reference/presentation.md`). Optional
  // and undefaulted: a frame nobody placed carries none, and is presented after the placed
  // ones in the order it was made — how every frame was presented before the path existed.
  pathStep: finiteInt.min(0).max(MAX_ELEMENTS_PER_BOARD).optional(),
  // A frame outside a named presentation carries no name.
  // Measured as the engine measures it, in UTF-16 units: `max` counts an emoji as one.
  film: z
    .string()
    .min(1)
    .refine((name) => name.length <= MAX_FILM_NAME_LENGTH, { message: "is too long" })
    .optional(),
  // How an element comes in when its scene is played, and a frame's timing as a scene.
  // Optional and undefaulted like every field beside them: an element nobody animated
  // carries neither. Absent from this schema they would be stripped on the way in, as
  // `dataUrl` once was, and every animation would be gone after a reload.
  enter: entranceSchema.optional(),
  leave: leaveSchema.optional(),
  scene: sceneTimingSchema.optional(),
  // How an element keeps moving once it has arrived, applied in the order listed. The same
  // story again: optional and undefaulted, so a board saved before motion existed reads
  // exactly as it did, and declared, or the schema would strip it and everything set
  // moving would be still after a reload.
  motion: z.array(motionSchema).max(MAX_MOTIONS).optional(),
  // Where an element turns about and what it is pinned to, what it does once, and how
  // often that starts over. Once more: optional and undefaulted, so a board saved before
  // a rig existed reads exactly as it did, and declared, or the schema would strip them
  // and every arm would hang still from the middle of its box after a reload.
  joint: jointSchema.optional(),
  acts: z.array(actSchema).max(MAX_ACTS).optional(),
  actsEvery: finite.min(MIN_ACTS_EVERY_MS).max(MAX_ACTS_EVERY_MS).optional(),
  // What a stroke cut at a joint keeps of the stroke it was. Stripped, each piece would
  // be inked as a stroke of its own after a reload and the cut would show.
  cut: cutSchema.optional(),
  // The picture an image element shows. Without it here zod stripped it on the way in,
  // so every image saved as an empty frame and came back after a reload as the grey
  // placeholder.
  dataUrl: imageDataUrl.optional(),
  // The strokes a picture is drawn in along, read off its pixels and packed by the
  // engine (`scene/draw_plan.rs`). Opaque here: a generation, a colon, base64. Stripped,
  // every machine would read the plan again for itself and draw the picture in an order
  // of its own.
  drawPlan: z
    .string()
    .min(4)
    .max(MAX_DRAW_PLAN_LENGTH)
    .regex(/^p1:[A-Za-z0-9+/]+={0,2}$/, { message: "must be a packed draw plan" })
    .optional(),
  // A frame's voice as a scene, the bytes (`blobs.ts`). The same story: undeclared, zod
  // would strip it, and every narration would be gone after a reload.
  sound: soundDataUrl.optional(),
  // The page an embed shows — a video, a document. The same story as `dataUrl`: absent
  // from this schema, it was stripped, and every embed came back from the server as an
  // empty box, for whoever opened the board next. Bounded and nothing more: the engine
  // re-checks it against its list of providers before anything is framed
  // (`scene/embed.rs`), so this is not where a page is let in.
  embedUrl: z.string().max(MAX_URL_LENGTH).nullable().optional(),

  // The sticky note's model, all optional and undefaulted like the text fields above: every
  // element saved before the note was native carries none, and must come back byte for byte.
  // `baseHeight` is the height the user set, which a note grows above to fit its label and
  // never shrinks below; `created` is when a note was drawn (its footer's date), `null` when
  // unknown as the oracle writes it; `baseFontSize` is the size a note's label was given, the
  // ceiling the auto-fit shrinks below.
  baseHeight: length.optional(),
  created: finite.nullable().optional(),
  baseFontSize: size.nullable().optional(),

  // A figure's parameters — its kind, and the sides/ratio that shape it. Optional and
  // undefaulted like the type-specific models above: absent on every element that is not
  // a figure, and the engine's own resolved_sides/resolved_ratio give a kind-specific
  // default to a figure whose sides/ratio is absent too.
  figure: figureSchema.optional(),
  // The scale an element was made at (`docs/reference/dynamic-size.md`,
  // `docs/reference/depth.md`): 1/zoom with Dynamic size on, and past the oracle's zoom
  // range with it off as well. Any size above nothing. Declared, or the schema would strip
  // it and a saved drawing would come back drawn at the wrong scale.
  sizeScale: size.optional(),

  // The reconciliation stamp. `version` counts edits, `versionNonce` is random
  // per edit and breaks ties between concurrent writers.
  version: finiteInt.min(1),
  versionNonce: finiteInt,
  updated: finite,
  isDeleted: z.boolean(),
});

export type DrawElementDto = z.infer<typeof drawElementSchema>;
export type DrawElementType = (typeof DRAW_ELEMENT_TYPES)[number];
