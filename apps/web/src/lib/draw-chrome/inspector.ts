import {
  DEFAULT_STAY_MS,
  MAX_SCENE_STEP,
  MAX_STAY_MS,
  type ArrowType,
  type ColorDomain,
  type DrawOrder,
  type DrawsWith,
  type EnterFacts,
  type EnterKind,
  type EnterSpeed,
  type EraserMode,
  type FigureKind,
  type FillStyle,
  type MotionAmount,
  type MotionKind,
  type PictureDraws,
  type SceneTransition,
  type SelectionStyle,
  type StrokeStyle,
  type TextAlign,
  type VerticalAlign,
  type WipeFrom,
} from "@osionos/draw-engine/types";
import type { ColorKind } from "./colors.ts";
import { COLOR_PALETTE } from "./colors.ts";
import type { IconName } from "./icons.ts";

export type ThemeMode = "light" | "dark";

/**
 * Quick picks, five of them, as Excalidraw's `DEFAULT_ELEMENT_STROKE_PICKS` and
 * `DEFAULT_ELEMENT_BACKGROUND_PICKS` are.
 *
 * Five is not arbitrary: the row is five swatches, a divider and the current colour,
 * which is exactly what fits the panel on one line. We carried six plus a separate
 * transparent button plus the colour input — eight slots in a 188px row — so it wrapped
 * onto a second line and the current colour ended up orphaned below the presets.
 *
 * Order matters, because these are positional: black/none, red, green, blue, yellow.
 * The background row leads with transparent, which is where Excalidraw puts it rather
 * than hanging it off the side as an extra control.
 */
export const LIGHT_STROKE_SWATCHES = ["#1e1e1e", "#e03131", "#2f9e44", "#1971c2", "#f08c00"];

export const DARK_STROKE_SWATCHES = ["#f8f9fa", "#ff8787", "#69db7c", "#74c0fc", "#ffd43b"];

export const LIGHT_FILL_SWATCHES = ["transparent", "#ffc9c9", "#b2f2bb", "#a5d8ff", "#ffec99"];

export const DARK_FILL_SWATCHES = ["transparent", "#5c2b29", "#1b4729", "#183b5e", "#5e4514"];

export function getStrokeSwatches(themeMode: ThemeMode = "light"): string[] {
  return themeMode === "dark" ? DARK_STROKE_SWATCHES : LIGHT_STROKE_SWATCHES;
}

export function getFillSwatches(themeMode: ThemeMode = "light"): string[] {
  return themeMode === "dark" ? DARK_FILL_SWATCHES : LIGHT_FILL_SWATCHES;
}

/**
 * A note's background picks (`STICKY_NOTE_BACKGROUND_PICKS`,
 * `packages/common/src/colors.ts@1118751f:273-281`): classic note colours, the default
 * paper first, and never transparent. A note's stroke picks are the regular ones.
 */
export const STICKY_NOTE_BACKGROUND_PICKS: readonly string[] = [
  "#ffdf6b",
  COLOR_PALETTE.pink[1],
  COLOR_PALETTE.green[1],
  COLOR_PALETTE.blue[1],
  COLOR_PALETTE.orange[1],
];

export interface ColorRow {
  label: string;
  picks: readonly string[];
  /** A note is never transparent, so its picker hides the swatch rather than ignore it. */
  hideTransparent: boolean;
}

/**
 * A colour row as the domain its pick lands in has it (`resolveColorTarget`,
 * `actions/colorTargets.ts@1118751f:101-176`, and the row's label, `actionProperties.tsx
 * @1118751f:405-408`): a note has no stroke — its "stroke" is the ink of its text and
 * footer — so the row says so. A mixed selection keeps the regular row.
 */
export function colorRow(kind: ColorKind, domain: ColorDomain, themeMode: ThemeMode): ColorRow {
  const sticky = domain === "sticky";
  if (kind === "stroke") {
    return {
      label: sticky ? "Text color" : "Stroke",
      picks: getStrokeSwatches(themeMode),
      hideTransparent: sticky,
    };
  }
  return {
    label: "Background",
    picks: sticky ? STICKY_NOTE_BACKGROUND_PICKS : getFillSwatches(themeMode),
    hideTransparent: sticky,
  };
}

// Keep backward compatibility
export const STROKE_SWATCHES = LIGHT_STROKE_SWATCHES;
export const FILL_SWATCHES = LIGHT_FILL_SWATCHES;

export const WIDTHS: Array<{ label: string; value: number }> = [
  { label: "S", value: 1 },
  { label: "M", value: 2 },
  { label: "L", value: 4 },
];

/**
 * The eraser's sizes on offer: diameters in screen pixels, handed to the engine as they
 * are (`engine.setEraserSize`). M is the reach the eraser had before it had a size. What
 * each one reaches, and the clamp on it, are the engine's — these are only the choices.
 */
/**
 * What a sweep of the eraser does, as the panel offers it. `object` first: it is the
 * default, and Excalidraw's eraser. What each does is the engine's (`engine.setEraserMode`).
 */
export const ERASER_MODE_OPTIONS: Array<{ label: string; value: EraserMode }> = [
  { label: "Object", value: "object" },
  { label: "Cut", value: "cut" },
  { label: "Trim", value: "trim" },
];

export const ERASER_SIZES: Array<{ label: string; value: number }> = [
  { label: "S", value: 10 },
  { label: "M", value: 20 },
  { label: "L", value: 40 },
  { label: "XL", value: 80 },
];

export const STROKE_STYLES: Array<{ label: string; value: StrokeStyle }> = [
  { label: "──", value: "solid" },
  { label: "– –", value: "dashed" },
  { label: "···", value: "dotted" },
];

/**
 * The canvas paper colours, matching Excalidraw's top picks for the canvas background:
 * white, a near-white grey, a cool tint, a warm cream and a pink-ish neutral.
 */
export const CANVAS_BACKGROUNDS: string[] = ["#ffffff", "#f8f9fa", "#f5faff", "#fffce8", "#fdf8f6"];

export const SLOPPINESS: Array<{ label: string; value: number }> = [
  { label: "Fine", value: 0 },
  { label: "Rough", value: 1 },
  { label: "Extra", value: 2 },
];

/**
 * Excalidraw's "Edges", which is a mode and not a radius.
 *
 * Their elements carry `roundness: {type: 3}` with no value at all, and the engine gives
 * a rounded shape a size-adaptive radius — a small rectangle gets a proportional corner,
 * a large one a fixed 32. The panel used to offer a 0-40px slider, which was a promise
 * nothing kept: measured on the canvas, a radius of 1, 8, 32 and 64 all produced pixel-
 * identical corners, because only "is it rounded" was ever read.
 */
export const EDGES: Array<{ label: string; value: "sharp" | "round" }> = [
  { label: "Sharp", value: "sharp" },
  { label: "Round", value: "round" },
];

/**
 * The roundness a pick writes. Named values rather than `null` for sharp, because the
 * panel shows a mixed selection as `null` — and a `null` option would read as chosen.
 */
export function roundnessFor(edges: "sharp" | "round"): number | null {
  return edges === "round" ? 8 : null;
}

/**
 * Grid spacings offered in the menu, in world units.
 *
 * 20 is Excalidraw's default; the rest are halves and doubles of it, so a drawing made
 * on one spacing stays aligned on another.
 */
export const GRID_SIZES: Array<{ label: string; value: number }> = [
  { label: "10", value: 10 },
  { label: "20", value: 20 },
  { label: "40", value: 40 },
  { label: "80", value: 80 },
];

export const FILL_STYLES: Array<{ label: string; value: FillStyle }> = [
  { label: "Hachure", value: "hachure" },
  { label: "Cross", value: "cross-hatch" },
  { label: "Solid", value: "solid" },
];

export const FONT_SIZES: Array<{ label: string; value: number }> = [
  { label: "S", value: 16 },
  { label: "M", value: 20 },
  { label: "L", value: 28 },
  { label: "XL", value: 36 },
];

/**
 * The labels say "text" on purpose.
 *
 * The panel already has an Align row — the one that lines *elements* up with each other —
 * and its buttons are "Align left", "Align top". Naming these the same makes two
 * different operations indistinguishable to anyone reading the accessible names, which
 * includes every browser test that selects a control by name.
 */
export const TEXT_ALIGNS: Array<{ label: string; icon: IconName; value: TextAlign }> = [
  { label: "Align text left", icon: "textAlignLeft", value: "left" },
  { label: "Align text centre", icon: "textAlignCenter", value: "center" },
  { label: "Align text right", icon: "textAlignRight", value: "right" },
];

export const VERTICAL_ALIGNS: Array<{ label: string; icon: IconName; value: VerticalAlign }> = [
  { label: "Align text top", icon: "textAlignTop", value: "top" },
  { label: "Align text middle", icon: "textAlignMiddle", value: "middle" },
  { label: "Align text bottom", icon: "textAlignBottom", value: "bottom" },
];

/**
 * The arrow-type row: `actionChangeArrowType`'s options, in its order, with its labels and
 * icons (`packages/excalidraw/actions/actionProperties.tsx@1118751f:2255-2275`).
 */
export const ARROW_TYPES: Array<{ label: string; icon: IconName; value: ArrowType }> = [
  { label: "Sharp arrow", icon: "arrowSharp", value: "sharp" },
  { label: "Curved arrow", icon: "arrowRound", value: "round" },
  { label: "Elbow arrow", icon: "arrowElbow", value: "elbow" },
];

/** The Shapes picker's kind row, mirroring `ARROW_TYPES`. Mirrors the engine's
 *  `FIGURE_KINDS` (`scene/figure.rs`). */
export const FIGURE_KIND_OPTIONS: Array<{ label: string; icon: IconName; value: FigureKind }> = [
  { label: "Polygon", icon: "figurePolygon", value: "polygon" },
  { label: "Star", icon: "figureStar", value: "star" },
  { label: "Parallelogram", icon: "figureParallelogram", value: "parallelogram" },
  { label: "Trapezoid", icon: "figureTrapezoid", value: "trapezoid" },
  { label: "Cylinder", icon: "figureCylinder", value: "cylinder" },
  { label: "Document", icon: "figureDocument", value: "document" },
];

/** Mirrors the engine's `SIDES_RANGE`/`RATIO_RANGE` (`scene/figure.rs`), for the
 *  inspector's sides stepper and ratio slider. */
export const FIGURE_SIDES_RANGE = { min: 3, max: 12 } as const;
export const FIGURE_RATIO_RANGE = { min: 0.05, max: 0.95, step: 0.01 } as const;

/**
 * The wrap row, a divergence addition (`docs/reference/console.md`): a text wraps in a
 * width it keeps, or grows to hold its lines. For a free text that is `autoResize`
 * (`actionTextAutoResize.ts@1118751f`, which the oracle offers only in the context menu,
 * and only one way); for a label, the engine's `wrap` — the oracle's labels always wrap.
 */
export type TextWrap = "wrap" | "grow";

export const TEXT_WRAPS: Array<{ label: string; value: TextWrap }> = [
  { label: "Wrap", value: "wrap" },
  { label: "Grow", value: "grow" },
];

type WrapFacts = Pick<SelectionStyle, "hasFreeText" | "autoResize" | "hasLabel" | "labelWrap">;

/** What the selection's texts do, or `null` when they disagree or there are none. */
export function textWrap(style: WrapFacts): TextWrap | null {
  const values: Array<boolean | null> = [];
  if (style.hasFreeText) values.push(style.autoResize === null ? null : !style.autoResize);
  if (style.hasLabel) values.push(style.labelWrap);
  const [first] = values;
  if (first === undefined || first === null || values.some((value) => value !== first)) {
    return null;
  }
  return first ? "wrap" : "grow";
}

/**
 * Playback: how an element enters when its scene is played, and a scene's timing
 * (`engine/crates/draw-engine/src/scene/playback.rs`). No oracle. The values are the
 * engine's own words; only the labels are this file's.
 */
export const ENTER_KIND_OPTIONS: Array<{ label: string; value: EnterKind }> = [
  { label: "Draw", value: "draw" },
  { label: "Fade", value: "fade" },
  { label: "Pop", value: "pop" },
  { label: "None", value: "none" },
  { label: "Build", value: "build" },
  { label: "Drop", value: "drop" },
  { label: "Slide", value: "slide" },
  { label: "Grow", value: "grow" },
  { label: "Scratch", value: "scratch" },
  // The three a cut-out film is made of (`docs/reference/playback.md` › "Cut in, in
  // pieces, uncovered"): the engine's `cut`, `pieces` and `wipe`.
  { label: "Cut in", value: "cut" },
  { label: "In pieces", value: "pieces" },
  { label: "Uncover", value: "wipe" },
];

/** The French for the entrances named since the app was to speak it (2026-12-29). */
export const ENTER_KIND_FR: Pick<Record<EnterKind, string>, "cut" | "pieces" | "wipe"> = {
  cut: "D’un coup",
  pieces: "En morceaux",
  wipe: "Dévoiler",
};

/**
 * How many choices the Animate section puts on one line. Twelve entrances and thirteen
 * ways of moving do not fit one row of the panel, so they wrap, and they wrap on a grid so
 * the second line sits under the first. Four is what a five-letter word still fits in.
 */
export const ANIMATE_COLUMNS = 4;

/**
 * And for the entrances, three: "Scratch" is seven letters and "In pieces" nine, and
 * wider than a quarter of the panel. Twelve entrances are four full lines of three.
 */
export const ENTER_COLUMNS = 3;

export const ENTER_SPEED_OPTIONS: Array<{ label: string; value: EnterSpeed }> = [
  { label: "Slow", value: "slow" },
  { label: "Normal", value: "normal" },
  { label: "Fast", value: "fast" },
];

/** Whether an element waits for the one before it: the engine's `with`, as two words. */
export type EnterStart = "after" | "with";

export const ENTER_START_OPTIONS: Array<{ label: string; value: EnterStart }> = [
  { label: "After", value: "after" },
  { label: "With", value: "with" },
];

/** The Start row's value: `null` for a mixed selection, as every row's is. */
export function enterStart(withPrevious: boolean | null): EnterStart | null {
  return withPrevious === null ? null : withPrevious ? "with" : "after";
}

// --- A cut-out film: uncovered from a side, gone again, and a scene on a beat ------------
//
// The rows of `docs/reference/playback.md` › "Cut in, in pieces, uncovered", "The rhythm"
// and "Things that leave". A fresh design (2026-12-29): no oracle. Every word of them is
// here, in English and — beside it, since the app is to speak both — in French; the
// components read the English today and write no sentence of their own.

/** The words of those rows that are not a choice in a list. */
export interface CutOutWords {
  from: { label: string; aria: string };
  stays: { label: string; aria: string; seconds: string; unit: string; hint: string };
  /** Said under the Enter row of a thing that comes in pieces. */
  pieces: string;
  rhythm: { label: string; aria: string };
  step: { label: string; aria: string; says: (pictures: number, ms: number) => string };
  enters: { label: string; aria: string; hint: string };
}

export const CUT_OUT_WORDS: CutOutWords = {
  from: { label: "From", aria: "Where it is uncovered from" },
  stays: {
    label: "Stays",
    aria: "How long it stays",
    seconds: "How long it stays, in seconds",
    unit: "s",
    hint: "Then it is gone, at once. The time counts from when all of it has arrived.",
  },
  pieces:
    "A group comes in one part at a time, a group inside it as one part. A text on its own comes in line by line.",
  rhythm: { label: "Rhythm", aria: "The rhythm of the scene" },
  step: {
    label: "A step lasts (pictures)",
    aria: "How many pictures of the video a step lasts",
    says: (pictures, ms) =>
      `${pictures} ${pictures === 1 ? "picture" : "pictures"} of the video to a step: ${ms} ms. Everything here comes in a step at a time.`,
  },
  enters: {
    label: "Everything here enters as",
    aria: "How everything in the scene enters",
    hint: "Unless a thing says otherwise in its own Enter row.",
  },
};

export const CUT_OUT_WORDS_FR: CutOutWords = {
  from: { label: "Depuis", aria: "D’où il est dévoilé" },
  stays: {
    label: "Reste",
    aria: "Combien de temps il reste",
    seconds: "Combien de temps il reste, en secondes",
    unit: "sec.",
    hint: "Puis il disparaît d’un coup. Le temps compte à partir du moment où tout est arrivé.",
  },
  pieces:
    "Un groupe arrive une partie à la fois, un groupe à l’intérieur comme une seule partie. Un texte seul arrive ligne par ligne.",
  rhythm: { label: "Rythme", aria: "Le rythme de la scène" },
  step: {
    label: "Un pas dure (images)",
    aria: "Combien d’images de la vidéo dure un pas",
    says: (pictures, ms) =>
      `${pictures} ${pictures === 1 ? "image" : "images"} de la vidéo par pas : ${ms} ms. Tout ici arrive un pas à la fois.`,
  },
  enters: {
    label: "Tout ici entre en",
    aria: "Comment tout entre dans la scène",
    hint: "Sauf si une chose dit autrement dans sa propre ligne Entrée.",
  },
};

/** Where the edge of an Uncover sets off from: the engine's `from`. */
export const ENTER_FROM_OPTIONS: Array<{ label: string; value: WipeFrom }> = [
  { label: "Left", value: "left" },
  { label: "Right", value: "right" },
  { label: "Top", value: "top" },
  { label: "Bottom", value: "bottom" },
  { label: "Round", value: "round" },
];

export const ENTER_FROM_FR: Record<WipeFrom, string> = {
  left: "La gauche",
  right: "La droite",
  top: "Le haut",
  bottom: "Le bas",
  round: "En tournant",
};

/** Five sides do not fit one line of the panel: three and two. */
export const ENTER_FROM_COLUMNS = 3;

/**
 * Whether the From row shows: for a thing that is uncovered, and no other. `null` — a
 * selection that does not all enter alike — has no one side to show.
 */
export function entersFrom(kind: EnterKind | null): boolean {
  return kind === "wipe";
}

// --- A picture drawn in along its own lines ----------------------------------------------
//
// The rows of `docs/reference/playback.md` › "A picture is drawn in". A fresh design
// (2026-12-29): no oracle. English, and French beside it, as above.

/** The words of a drawn picture's rows that are not a choice in a list. */
export interface PictureWords {
  order: { label: string; aria: string };
  /** Said under Enter of a picture that is drawn along its own lines. */
  lines: string;
  /** Said under Enter of one that is scribbled in. */
  scribble: string;
}

export const PICTURE_WORDS: PictureWords = {
  order: { label: "Order", aria: "The order the picture is drawn in" },
  lines: "The picture is drawn along its own lines, each thing's colour after them.",
  scribble:
    "A marker scribbles across the picture and it shows through. A drawing is drawn along its own lines once they have been found.",
};

export const PICTURE_WORDS_FR: PictureWords = {
  order: { label: "Ordre", aria: "L’ordre dans lequel l’image est dessinée" },
  lines: "L’image est dessinée le long de ses propres traits, puis la couleur de chaque chose.",
  scribble:
    "Un feutre gribouille sur l’image et elle apparaît dessous. Un dessin est tracé le long de ses propres traits une fois qu’ils ont été trouvés.",
};

/** The order a picture is drawn in along its plan: the engine's `order`. */
export const DRAW_ORDER_OPTIONS: Array<{ label: string; value: DrawOrder }> = [
  { label: "As it comes", value: "plan" },
  { label: "Left to right", value: "across" },
  { label: "Top to bottom", value: "down" },
  { label: "Outside in", value: "inward" },
];

export const DRAW_ORDER_FR: Record<DrawOrder, string> = {
  plan: "Comme ça vient",
  across: "De gauche à droite",
  down: "De haut en bas",
  inward: "De l’extérieur vers l’intérieur",
};

/** Four choices of two or three words do not fit one line of the panel: two and two. */
export const DRAW_ORDER_COLUMNS = 2;

/**
 * Whether the Order row shows: for pictures that are drawn in along their own lines, and
 * nothing else — a picture scribbled in has no line to take in any order, and one that
 * fades is not drawn. Both are the engine's to say (`EnterFacts.kind`, `.picture`).
 */
export function drawsInOrder(kind: EnterKind | null, picture: PictureDraws | null): boolean {
  return kind === "draw" && picture === "lines";
}

/** What is said under Enter of a picture that is drawn in; `null` for anything else. */
export function pictureSays(
  kind: EnterKind | null,
  picture: PictureDraws | null,
  words: PictureWords = PICTURE_WORDS,
): string | null {
  if (kind !== "draw" || picture === null) return null;
  return picture === "lines" ? words.lines : words.scribble;
}

/** Whether a thing stays to the end or is gone after a while: the engine's `leave`. */
export type Stays = "end" | "for";

export const STAYS_OPTIONS: Array<{ label: string; value: Stays }> = [
  { label: "To the end", value: "end" },
  { label: "For a while", value: "for" },
];

export const STAYS_FR: Record<Stays, string> = {
  end: "Jusqu’à la fin",
  for: "Un moment",
};

/** The Stays row's value: `null` for a mixed selection, as every row's is. */
export function staysChoice(stays: EnterFacts["stays"]): Stays | null {
  if (stays === "mixed") return null;
  return stays === null ? "end" : "for";
}

/**
 * A stay, in the seconds its field shows: to the hundredth, because a card that flashes
 * by stays three pictures — 0.12 s at twenty-five a second — and a tenth would show 0.1.
 * No shorter than one picture of that film; no longer than the engine keeps.
 */
export const STAY_RANGE = { min: 0.04, max: MAX_STAY_MS / 1000, step: 0.01 } as const;

export function staySeconds(stays: EnterFacts["stays"]): number | null {
  return typeof stays === "number" ? Math.round(stays / 10) / 100 : null;
}

/** What was typed as a stay, in milliseconds — or null when it is not a time. */
export function readStay(typed: string): number | null {
  const seconds = Number(typed.replace(",", "."));
  if (typed.trim() === "" || !Number.isFinite(seconds)) return null;
  const clamped = Math.min(Math.max(seconds, STAY_RANGE.min), STAY_RANGE.max);
  return Math.round(clamped * 1000);
}

/** What "For a while" writes: the stay it has, or the engine's own for one that had none. */
export function staysFor(stays: EnterFacts["stays"]): number {
  return typeof stays === "number" ? stays : DEFAULT_STAY_MS;
}

/** A scene's rhythm: smooth, or everything in it a step at a time. The engine's `step`. */
export type SceneRhythm = "smooth" | "steps";

export const SCENE_RHYTHM_OPTIONS: Array<{ label: string; value: SceneRhythm }> = [
  { label: "Smooth", value: "smooth" },
  { label: "In steps", value: "steps" },
];

export const SCENE_RHYTHM_FR: Record<SceneRhythm, string> = {
  smooth: "Fluide",
  steps: "Par à-coups",
};

/** The Rhythm row's value: `step` is 0 for a smooth scene and `null` for a mixed selection. */
export function sceneRhythm(step: number | null): SceneRhythm | null {
  if (step === null) return null;
  return step > 0 ? "steps" : "smooth";
}

/** What "In steps" writes first: on twos, the beat a cut-out film moves on. */
export const SCENE_STEP_PICTURES = 2;

/** How many pictures of the video a step lasts, as its field takes it. */
export const SCENE_STEP_RANGE = { min: 1, max: MAX_SCENE_STEP, step: 1 } as const;

/** What a pick in the Rhythm row writes: no step for Smooth, and the step it has or two. */
export function rhythmStep(choice: SceneRhythm, step: number | null): number {
  if (choice === "smooth") return 0;
  return step !== null && step > 0 ? step : SCENE_STEP_PICTURES;
}

/** What was typed as a step, in whole pictures — or null when it is not a number. */
export function readStep(typed: string): number | null {
  const pictures = Number(typed.replace(",", "."));
  if (typed.trim() === "" || !Number.isFinite(pictures)) return null;
  return Math.min(Math.max(Math.round(pictures), SCENE_STEP_RANGE.min), SCENE_STEP_RANGE.max);
}

/**
 * The line under the step's field: what a step comes to, in the engine's own milliseconds
 * (`scene.stepMs` — nothing here knows how many pictures a second the video has). `null`
 * for a smooth scene, and for scenes that differ.
 */
export function stepSays(
  step: number | null,
  stepMs: number | null,
  words: CutOutWords = CUT_OUT_WORDS,
): string | null {
  if (step === null || step <= 0 || stepMs === null) return null;
  return words.step.says(step, Math.round(stepMs));
}

// --- What draws it (`docs/reference/hand.md`) -------------------------------------------
//
// A fresh design (2026-12-30): no oracle. One choice for the whole film, so the row shows
// the film's and not the selected scenes', and never reads as mixed.

/** What the film is seen drawn with, as its row offers it: the engine's word, or nothing. */
export type DrawsWithChoice = "nothing" | DrawsWith;

export const DRAWS_WITH_OPTIONS: Array<{ label: string; value: DrawsWithChoice }> = [
  { label: "Nothing", value: "nothing" },
  { label: "Pen", value: "pen" },
  { label: "Right hand", value: "right" },
  { label: "Left hand", value: "left" },
];

export const DRAWS_WITH_FR: Record<DrawsWithChoice, string> = {
  nothing: "Rien",
  pen: "Un feutre",
  right: "Main droite",
  left: "Main gauche",
};

/** Two words to a choice, so two choices to a line. */
export const DRAWS_WITH_COLUMNS = 2;

export interface DrawsWithWords {
  label: string;
  aria: string;
  hint: string;
}

export const DRAWS_WITH_WORDS: DrawsWithWords = {
  label: "Draws with",
  aria: "What the whole video is seen drawn with",
  hint: "For every scene of the video. It draws what is drawn in, and rubs clear what is scratched or uncovered.",
};

export const DRAWS_WITH_WORDS_FR: DrawsWithWords = {
  label: "Dessine avec",
  aria: "Avec quoi on voit toute la vidéo se dessiner",
  hint: "Pour toutes les scènes de la vidéo. Il dessine ce qui se dessine, et efface ce qui cache le reste.",
};

/** The row's value: the engine's `null` is the first choice, and is never mixed. */
export function drawsWithChoice(pen: DrawsWith | null): DrawsWithChoice {
  return pen ?? "nothing";
}

/** What a pick tells the engine: the hand, or `null` for nothing. */
export function drawsWithFor(choice: DrawsWithChoice): DrawsWith | null {
  return choice === "nothing" ? null : choice;
}

/**
 * Motion: what an element that has arrived keeps doing while its scene is played
 * (`engine/crates/draw-engine/src/scene/motion.rs`). No oracle. The row's first choice is
 * not a motion: the engine has no word for standing still, it has no motion at all.
 */
export type MotionChoice = "still" | MotionKind;

export const MOTION_KIND_OPTIONS: Array<{ label: string; value: MotionChoice }> = [
  { label: "Still", value: "still" },
  { label: "Sway", value: "sway" },
  { label: "Bob", value: "bob" },
  { label: "Drift", value: "drift" },
  { label: "Wave", value: "wave" },
  { label: "Swing", value: "swing" },
  { label: "Flap", value: "flap" },
  { label: "Dance", value: "dance" },
  { label: "Spin", value: "spin" },
  { label: "Pulse", value: "pulse" },
  { label: "Boil", value: "boil" },
  { label: "Talk", value: "talk" },
  { label: "Blink", value: "blink" },
];

/** A motion's pace is an entrance's speed: the same three words and the same factors. */
export const MOTION_PACE_OPTIONS: Array<{ label: string; value: EnterSpeed }> = [
  { label: "Slow", value: "slow" },
  { label: "Normal", value: "normal" },
  { label: "Fast", value: "fast" },
];

export const MOTION_AMOUNT_OPTIONS: Array<{ label: string; value: MotionAmount }> = [
  { label: "Small", value: "small" },
  { label: "Normal", value: "normal" },
  { label: "Big", value: "big" },
];

/**
 * The Moves row's value. The engine says `motion: null` both for a selection that is
 * still and for one that moves in more than one way; `motionMixed` tells them apart, and
 * a mixed one presses nothing, as every row's mixed value does.
 */
export function motionChoice(
  facts: Pick<EnterFacts, "motion" | "motionMixed">,
): MotionChoice | null {
  if (facts.motionMixed) return null;
  return facts.motion ?? "still";
}

/** What a pick tells the engine: the motion, or `null` to take the motion away. */
export function motionKind(choice: MotionChoice): MotionKind | null {
  return choice === "still" ? null : choice;
}

/**
 * How a scene gives way to the next. The engine also stores `fade`; it is not offered
 * until something blends two scenes, since until then it plays as a cut.
 */
export const SCENE_TRANSITION_OPTIONS: Array<{ label: string; value: SceneTransition }> = [
  { label: "Fly", value: "fly" },
  { label: "Cut", value: "cut" },
];

/** A scene's hold, in the seconds the panel shows: the engine keeps milliseconds. */
export const SCENE_HOLD_RANGE = { min: 0, max: 600, step: 0.5 } as const;

/**
 * A hold as the field shows it: seconds, to the millisecond the engine keeps. What was
 * typed is what is read back — 0.12 is 0.12, where it used to come back as 0.1.
 */
export function holdSeconds(ms: number | null): number | null {
  return ms === null ? null : Math.round(ms) / 1000;
}

/** What was typed as a hold, in milliseconds — or null when it is not a time. */
export function readHold(typed: string): number | null {
  const seconds = Number(typed.replace(",", "."));
  if (typed.trim() === "" || !Number.isFinite(seconds)) return null;
  const clamped = Math.min(Math.max(seconds, SCENE_HOLD_RANGE.min), SCENE_HOLD_RANGE.max);
  return Math.round(clamped * 1000);
}

/**
 * Whether a scene's children are drawn in, or are all there at once: a flipbook's cel is
 * a picture, not a scene being drawn (`engine/…/engine/flipbook.rs`). The engine's
 * `instant`, as two words.
 */
export type SceneShows = "drawn" | "instant";

export const SCENE_SHOWS_OPTIONS: Array<{ label: string; value: SceneShows }> = [
  { label: "Drawn in", value: "drawn" },
  { label: "At once", value: "instant" },
];

/** The Shows row's value: `null` for a mixed selection. */
export function sceneShows(instant: boolean | null): SceneShows | null {
  return instant === null ? null : instant ? "instant" : "drawn";
}
