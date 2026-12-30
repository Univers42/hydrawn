/**
 * The Vectorize dialog's arithmetic: presets, what its sliders mean, and what can be
 * inserted. Everything here is plain data so it is tested without a browser; the tracing
 * is `TraceWorker` (`@osionos/draw-engine/vectorize`), the insert `engine.vectorizeImage`.
 * See `docs/reference/vectorize.md`.
 */
import {
  MAX_ELEMENTS_PER_BOARD,
  MAX_IMAGE_DATA_URL_LENGTH,
  MAX_POINTS_PER_ELEMENT,
} from "@drawnosaurus/contract";
import type {
  OwnShapes,
  PlanStats,
  TraceConfig,
  TracePreset,
  TraceProgress,
  TraceStats,
  VectorizeLimits,
  VectorizeRefusal,
} from "@osionos/draw-engine/vectorize";
import type { Unread } from "./svgShapes.ts";

/**
 * The longest side a picture is traced at, in pixels.
 *
 * Tracing time grows at least as fast as the pixel count. Measured in a Chromium worker
 * on a photo (`docs/reference/vectorize.md`): the Photo preset takes 2.6 s at 1440 × 960,
 * the largest a board keeps a picture, and 1.1 s at 1024 × 683. The result is vectors
 * either way, so what is lost is detail finer than a thousandth of the picture.
 */
export const TRACE_MAX_SIDE = 1024;

/**
 * The most elements one editable insert may add.
 *
 * Measured with the engine (`docs/reference/vectorize.md`): 4,530 shapes cost a 79 ms
 * frame when they first appear and 8.5 ms a frame redrawn at 4× zoom; 6,983 cost 129 ms
 * and 11.9 ms, and 9,724 cost 182 ms and 17 ms — past a frame's budget. Five thousand
 * keeps a redraw under 10 ms.
 */
export const MAX_TRACE_SHAPES = 5_000;

/**
 * How deeply groups may nest — the contract's `MAX_GROUP_DEPTH`, which it does not export.
 * `vectorize.test.ts` pins the two together through the element schema.
 */
export const MAX_GROUP_DEPTH = 32;

export const VECTORIZE_LIMITS: VectorizeLimits = {
  maxElements: MAX_ELEMENTS_PER_BOARD,
  maxPointsPerElement: MAX_POINTS_PER_ELEMENT,
  maxTraceShapes: MAX_TRACE_SHAPES,
  maxDataUrlLength: MAX_IMAGE_DATA_URL_LENGTH,
  maxGroupDepth: MAX_GROUP_DEPTH,
};

/** The three sliders, each a whole-number position. */
export interface Dials {
  /** 1–16: more is more colour layers. */
  colours: number;
  /** 1–16: more keeps smaller patches. */
  detail: number;
  /** 0–12: more rounds off more corners. */
  smoothness: number;
}

export const DIAL_RANGE: Record<keyof Dials, { min: number; max: number }> = {
  colours: { min: 1, max: 16 },
  detail: { min: 1, max: 16 },
  smoothness: { min: 0, max: 12 },
};

export interface PresetChoice {
  preset: TracePreset;
  label: string;
  /** Where the sliders start. */
  dials: Dials;
  /**
   * Significant bits per colour channel. Six rather than the tracer's eight for both
   * colour presets: measured three times faster on a photo for 1–4% more shapes.
   */
  colorPrecision?: number;
}

/**
 * The dialog's presets, tuned from the tracer's own (`crates/draw-trace`). Measured at
 * 1024 px on a photo: Poster 4,530 shapes, Photo 735, Line art 297.
 */
export const PRESETS: readonly PresetChoice[] = [
  // vtracer's Poster is 16 apart and 8 bits; 32 apart halves the shapes on a photo.
  {
    preset: "poster",
    label: "Poster",
    dials: { colours: 13, detail: 13, smoothness: 4 },
    colorPrecision: 6,
  },
  {
    preset: "photo",
    label: "Photo",
    dials: { colours: 11, detail: 7, smoothness: 12 },
    colorPrecision: 6,
  },
  { preset: "bw", label: "Line art", dials: { colours: 13, detail: 13, smoothness: 4 } },
];

export function presetChoice(preset: TracePreset): PresetChoice {
  return PRESETS.find((choice) => choice.preset === preset) ?? PRESETS[0]!;
}

/** Colour distance between stacked layers: 8 at the most colours, 128 at the fewest. */
export function layerDifference(colours: number): number {
  return 8 * (17 - clampDial("colours", colours));
}

/** Patches smaller than this many pixels square are dropped. */
export function filterSpeckle(detail: number): number {
  return 17 - clampDial("detail", detail);
}

/** Degrees past which a turn stays a corner: 0 keeps every one, 180 rounds them all. */
export function cornerThreshold(smoothness: number): number {
  return 15 * clampDial("smoothness", smoothness);
}

function clampDial(dial: keyof Dials, value: number): number {
  const { min, max } = DIAL_RANGE[dial];
  return Math.min(max, Math.max(min, Math.round(value)));
}

/** Whether a dial means anything for a preset: line art has two colours, not layers. */
export function dialApplies(preset: TracePreset, dial: keyof Dials): boolean {
  return !(preset === "bw" && dial === "colours");
}

/** What the worker is asked to trace. */
export function traceConfig(preset: TracePreset, dials: Dials): TraceConfig {
  const choice = presetChoice(preset);
  return {
    preset,
    ...(choice.colorPrecision === undefined ? {} : { colorPrecision: choice.colorPrecision }),
    ...(dialApplies(preset, "colours") ? { layerDifference: layerDifference(dials.colours) } : {}),
    filterSpeckle: filterSpeckle(dials.detail),
    cornerThreshold: cornerThreshold(dials.smoothness),
  };
}

/** How long the picture's `data:` URL is for an SVG of `svgBytes` bytes. */
export function pictureUrlLength(svgBytes: number): number {
  return "data:image/svg+xml;base64,".length + 4 * Math.ceil(svgBytes / 3);
}

export type InsertAs = "own" | "shapes" | "picture" | "lines";

/**
 * The three ways a picture is put back on the board, in the order the dialog offers
 * them. Drawn lines is the picture read as a drawing — each mark a stroke of the board's
 * own, each colour area a filled shape — where the other two are its traced regions.
 */
export const INSERT_AS_OPTIONS: ReadonlyArray<{ label: string; value: InsertAs }> = [
  { label: "Editable shapes", value: "shapes" },
  { label: "One vector picture", value: "picture" },
  { label: "Drawn lines", value: "lines" },
];

/**
 * The ways offered for this picture. An SVG need not be traced at all: its own shapes come
 * first, and are what the dialog opens on, when they could be read.
 */
export function insertAsOptions(own: boolean): ReadonlyArray<{ label: string; value: InsertAs }> {
  return own
    ? [{ label: "Use its own shapes", value: "own" }, ...INSERT_AS_OPTIONS]
    : INSERT_AS_OPTIONS;
}

export const INSERT_AS_FR: Record<InsertAs, string> = {
  own: "Utiliser ses propres formes",
  shapes: "Formes modifiables",
  picture: "Une image vectorielle",
  lines: "Traits dessinés",
};

// --- Drawn lines ---------------------------------------------------------------------
//
// What the dialog says of a picture read as a drawing (`docs/reference/vectorize.md` ›
// "Drawn lines"). A fresh design (2026-12-29): no oracle. Every word of it is here, in
// English and — beside it, since the app is to speak both — in French; the dialog reads
// the English today and writes no sentence of its own.

export interface LinesWords {
  lines: (n: number) => string;
  areas: (n: number) => string;
  points: string;
  /** Marks too small to draw, left out. */
  specks: (n: number) => string;
  /** A colour area is one flat colour. */
  flat: string;
  /** The picture has no paper and no line. */
  photograph: string;
  /** Nothing was found to draw. */
  none: string;
  /** More lines and areas than the board takes at once. */
  many: (n: number) => string;
  /** What the bar says while the lines are read. */
  reading: string;
  /** A black line on a dark board. */
  dark: string;
  /** Why the sliders are greyed. */
  noDials: string;
}

export const LINES_WORDS: LinesWords = {
  lines: (n) => `${count(n)} ${n === 1 ? "line" : "lines"}`,
  areas: (n) => `${count(n)} ${n === 1 ? "colour area" : "colour areas"}`,
  points: "points",
  specks: (n) =>
    `${count(n)} ${n === 1 ? "mark too small to draw is" : "marks too small to draw are"} left out.`,
  flat: "A colour area is one flat colour: shading and see-through washes are not kept.",
  photograph:
    "This looks like a photograph: it has no paper and no lines. What you get is a rough stencil of its darks, not a drawing.",
  none: "No lines were found in this picture. Try editable shapes.",
  many: (n) =>
    `${count(n)} lines and areas is too many to edit — at most ${count(MAX_TRACE_SHAPES)} at once. Try editable shapes, or a smaller picture.`,
  reading: "Finding lines",
  dark: "This board is dark: black lines keep their colour, and do not show on it.",
  noDials: "Drawn lines have nothing to set: the lines are read off the picture as they are.",
};

export const LINES_WORDS_FR: LinesWords = {
  lines: (n) => `${count(n)} ${n === 1 ? "trait" : "traits"}`,
  areas: (n) => `${count(n)} ${n === 1 ? "zone de couleur" : "zones de couleur"}`,
  points: "points",
  specks: (n) =>
    `${count(n)} ${n === 1 ? "marque trop petite pour être dessinée est laissée" : "marques trop petites pour être dessinées sont laissées"} de côté.`,
  flat: "Une zone de couleur est un aplat : les ombres et les lavis transparents ne sont pas gardés.",
  photograph:
    "Cela ressemble à une photographie : ni papier ni traits. Vous obtenez un pochoir grossier de ses zones sombres, pas un dessin.",
  none: "Aucun trait n’a été trouvé dans cette image. Essayez les formes modifiables.",
  many: (n) =>
    `${count(n)} traits et zones, c’est trop pour être modifié — ${count(MAX_TRACE_SHAPES)} au plus à la fois. Essayez les formes modifiables, ou une image plus petite.`,
  reading: "Recherche des traits",
  dark: "Ce tableau est sombre : les traits noirs gardent leur couleur, et ne s’y voient pas.",
  noDials: "Les traits dessinés n’ont rien à régler : ils sont lus sur l’image tels qu’ils sont.",
};

/** The stats line under the preview, for a picture read as a drawing. */
export function linesLine(stats: PlanStats, words: LinesWords = LINES_WORDS): string {
  return [
    words.lines(stats.lines),
    ...(stats.areas > 0 ? [words.areas(stats.areas)] : []),
    `${count(stats.points)} ${words.points}`,
  ].join(" · ");
}

/**
 * What the plan could not turn into lines, said to the person before they insert it: in
 * the order that matters most first. Nothing when there is nothing to say. `onDark` is a
 * board whose sheet is dark; light marks on a dark ground bring their ground with them.
 */
export function linesNotes(
  stats: PlanStats,
  words: LinesWords = LINES_WORDS,
  onDark = false,
): string[] {
  return [
    ...(stats.kind === "photograph" ? [words.photograph] : []),
    ...(onDark && !stats.inverted ? [words.dark] : []),
    ...(stats.specks > 0 ? [words.specks(stats.specks)] : []),
    ...(stats.areas > 0 ? [words.flat] : []),
  ];
}

/** Why these lines cannot be inserted, or `null` if they can. The engine checks again. */
export function linesBlocker(stats: PlanStats, words: LinesWords = LINES_WORDS): string | null {
  const things = stats.lines + stats.areas;
  if (things === 0) return words.none;
  if (things > MAX_TRACE_SHAPES) return words.many(things);
  return null;
}

// --- Its own shapes --------------------------------------------------------------------
//
// What the dialog says of an SVG taken as the shapes it is made of (`docs/reference/
// vectorize.md` › "Its own shapes"). A fresh design (2026-12-29): no oracle.

export interface OwnWords {
  lines: (n: number) => string;
  areas: (n: number) => string;
  points: string;
  /** What was not read as it is: how many of each, and what became of them. */
  unread: Record<keyof Unread, (n: number) => string>;
  /** There is nothing in it that is a shape. */
  none: string;
  many: (n: number) => string;
  /** Why the sliders are greyed. */
  noDials: string;
}

export const OWN_WORDS: OwnWords = {
  lines: LINES_WORDS.lines,
  areas: (n) => `${count(n)} ${n === 1 ? "filled shape" : "filled shapes"}`,
  points: LINES_WORDS.points,
  unread: {
    gradients: (n) =>
      `${count(n)} ${n === 1 ? "blend of colours becomes" : "blends of colours become"} one flat colour.`,
    patterns: (n) => `${count(n)} ${n === 1 ? "pattern is" : "patterns are"} left out.`,
    clips: (n) => `${count(n)} ${n === 1 ? "cut-out is" : "cut-outs are"} taken whole, not cut.`,
    filters: (n) =>
      `${count(n)} ${n === 1 ? "effect" : "effects"} (a blur, a shadow) ${n === 1 ? "is" : "are"} left out.`,
    texts: (n) =>
      `${count(n)} ${n === 1 ? "line of writing is" : "lines of writing are"} left out.`,
    pictures: (n) =>
      `${count(n)} ${n === 1 ? "picture inside it is" : "pictures inside it are"} left out.`,
    markers: (n) =>
      `${count(n)} ${n === 1 ? "arrowhead or dot on a line’s end is" : "arrowheads or dots on lines’ ends are"} left out.`,
  },
  none: "There are no shapes in this picture. Try editable shapes.",
  many: (n) =>
    `${count(n)} shapes is too many to edit — at most ${count(MAX_TRACE_SHAPES)} at once. Try one vector picture.`,
  noDials: "Its own shapes have nothing to set: they are taken as they were drawn.",
};

export const OWN_WORDS_FR: OwnWords = {
  lines: LINES_WORDS_FR.lines,
  areas: (n) => `${count(n)} ${n === 1 ? "forme remplie" : "formes remplies"}`,
  points: LINES_WORDS_FR.points,
  unread: {
    gradients: (n) =>
      `${count(n)} ${n === 1 ? "dégradé devient" : "dégradés deviennent"} un aplat de couleur.`,
    patterns: (n) => `${count(n)} ${n === 1 ? "motif est laissé" : "motifs sont laissés"} de côté.`,
    clips: (n) =>
      `${count(n)} ${n === 1 ? "découpe est prise entière" : "découpes sont prises entières"}, sans être coupée${n === 1 ? "" : "s"}.`,
    filters: (n) =>
      `${count(n)} ${n === 1 ? "effet (un flou, une ombre) est laissé" : "effets (un flou, une ombre) sont laissés"} de côté.`,
    texts: (n) =>
      `${count(n)} ${n === 1 ? "ligne de texte est laissée" : "lignes de texte sont laissées"} de côté.`,
    pictures: (n) =>
      `${count(n)} ${n === 1 ? "image qu’elle contient est laissée" : "images qu’elle contient sont laissées"} de côté.`,
    markers: (n) =>
      `${count(n)} ${n === 1 ? "pointe ou point en bout de trait est laissé" : "pointes ou points en bout de trait sont laissés"} de côté.`,
  },
  none: "Il n’y a aucune forme dans cette image. Essayez les formes modifiables.",
  many: (n) =>
    `${count(n)} formes, c’est trop pour être modifié — ${count(MAX_TRACE_SHAPES)} au plus à la fois. Essayez une image vectorielle.`,
  noDials:
    "Ses propres formes n’ont rien à régler : elles sont prises telles qu’elles ont été dessinées.",
};

/** The stats line under the preview, for an SVG's own shapes. */
export function ownLine(stats: OwnShapes, words: OwnWords = OWN_WORDS): string {
  return [
    ...(stats.lines > 0 ? [words.lines(stats.lines)] : []),
    ...(stats.areas > 0 ? [words.areas(stats.areas)] : []),
    `${count(stats.points)} ${words.points}`,
  ].join(" · ");
}

/** What of an SVG was not read as it is, said before it is put on the board: a sentence
 *  for each kind there is any of. */
export function ownNotes(unread: Unread, words: OwnWords = OWN_WORDS): string[] {
  return (Object.keys(words.unread) as Array<keyof Unread>)
    .filter((kind) => unread[kind] > 0)
    .map((kind) => words.unread[kind](unread[kind]));
}

/** Why its own shapes cannot be inserted, or `null` if they can. The engine checks again. */
export function ownBlocker(stats: OwnShapes, words: OwnWords = OWN_WORDS): string | null {
  const things = stats.lines + stats.areas;
  if (things === 0) return words.none;
  if (things > MAX_TRACE_SHAPES) return words.many(things);
  return null;
}

/** What would bring a trace under the caps, from where the dialog is now. */
function advice(preset: TracePreset): string {
  if (preset === "poster") return "Try the Photo preset, or fewer colours.";
  if (preset === "photo") return "Try fewer colours or less detail.";
  return "Try less detail.";
}

/**
 * Why this trace cannot be inserted this way, or `null` if it can — known from the stats
 * alone, before the engine is asked. The engine checks again, and has the last word on
 * what only it knows (how full the board is).
 */
export function insertBlocker(stats: TraceStats, as: InsertAs, preset: TracePreset): string | null {
  if (stats.shapes === 0) return "Nothing was traced. Try more detail.";
  if (as === "shapes" && stats.shapes > MAX_TRACE_SHAPES) {
    return `${count(stats.shapes)} shapes is too many to edit — at most ${count(MAX_TRACE_SHAPES)} at once. ${advice(preset)}`;
  }
  if (as === "picture" && pictureUrlLength(stats.svgBytes) > MAX_IMAGE_DATA_URL_LENGTH) {
    return `The picture would be ${megabytes(pictureUrlLength(stats.svgBytes))} — at most ${megabytes(MAX_IMAGE_DATA_URL_LENGTH)}. ${advice(preset)}`;
  }
  return null;
}

/** The engine's refusal, said to the person who asked. */
export function refusalMessage(refusal: VectorizeRefusal): string {
  switch (refusal) {
    case "not-an-image":
      return "The image is no longer on the board.";
    case "locked":
      return "The image is locked. Unlock it to vectorize it.";
    case "held":
      return "Someone else has the image selected.";
    case "empty":
      return "Nothing was traced. Try more detail.";
    case "malformed":
      return "The trace could not be read. Try again.";
    case "too-many-shapes":
      return `Too many shapes to edit — at most ${count(MAX_TRACE_SHAPES)} at once.`;
    case "board-full":
      return `The board would hold more than ${count(MAX_ELEMENTS_PER_BOARD)} elements. Insert it as one picture instead.`;
    case "not-a-picture":
      return "The picture could not be made. Try again.";
    case "too-large":
      return `The picture is over ${megabytes(MAX_IMAGE_DATA_URL_LENGTH)}. Try fewer colours.`;
  }
}

/** The stats line under the preview, for the way it would be inserted. */
export function statsLine(stats: TraceStats, as: InsertAs): string {
  if (as === "picture") {
    return `One picture · ${megabytes(pictureUrlLength(stats.svgBytes))} · ${count(stats.regions)} regions`;
  }
  return `${count(stats.shapes)} shapes · ${count(stats.points)} points`;
}

const PHASES: Record<TraceProgress["phase"], { label: string; from: number; to: number }> = {
  // Measured: finding the colours is 80–95% of a trace; see `TRACE_MAX_SIDE`.
  segment: { label: "Finding colours", from: 0, to: 0.8 },
  compose: { label: "Tracing outlines", from: 0.8, to: 0.9 },
  optimize: { label: "Smoothing curves", from: 0.9, to: 1 },
};

/** The whole trace's progress, 0–1, and what it is doing. */
export function overallProgress(progress: TraceProgress): { label: string; value: number } {
  const phase = PHASES[progress.phase];
  const fraction = Math.min(1, Math.max(0, progress.fraction));
  return { label: phase.label, value: phase.from + (phase.to - phase.from) * fraction };
}

function count(n: number): string {
  return n.toLocaleString("en-US");
}

function megabytes(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
