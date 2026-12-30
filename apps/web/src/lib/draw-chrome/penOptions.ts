/**
 * The Draw tool's own choices and how its rows say them: the width as a number, whether the
 * line is even, how much the hand is steadied. Ours but for the second, fresh designs of
 * 2026-12-30 (`docs/reference/drawing.md` › The pen's rows).
 *
 * The engine owns all of it — what a width comes to in a scene, what each smoothing does to
 * a point, what the first real pen changes. Nothing here works any of that out: a choice is
 * handed to the engine, and what the engine kept is what is shown and stored. With nothing
 * stored it is not told anything, so its defaults are the defaults.
 */
import type {
  SelectionStyle,
  StrokeVariability,
  StylePatch,
  WidthUnit,
} from "@osionos/draw-engine/types";
import { DRAW_WORDS, type DrawWords } from "./drawWords.ts";
import { readWithin, type NumberRange } from "./lettering.ts";

const STORAGE_KEY = "drawnosaurus:pen";

/** What the slider offers, and what may be typed beside it. */
export const WIDTH_SLIDER: NumberRange = { min: 0.5, max: 24, step: 0.5 };
export const WIDTH_FIELD: NumberRange = { min: 0.5, max: 100, step: 0.5 };

/** The Smoothing slider, in hundredths. */
export const SMOOTHING_SLIDER: NumberRange = { min: 0, max: 100, step: 5 };

/** A width to the tenth, which is as fine as the row goes. */
function tenths(width: number): number {
  return Math.round(width * 10) / 10;
}

/** What was typed as a width, a comma as good as a point; `null` when it is no number. */
export function readWidth(typed: string): number | null {
  const width = readWithin(typed.replace(",", "."), WIDTH_FIELD);
  return width === null ? null : tenths(width);
}

/** What the field shows: nothing, for things of several widths. */
export function widthShown(width: number | null, words: DrawWords = DRAW_WORDS): string {
  return width === null ? "" : words.decimal(tenths(width));
}

/** The width an arrow key goes to from what is in the field: a half more or less. */
export function steppedWidth(width: number, up: boolean): number {
  const next = width + (up ? WIDTH_FIELD.step : -WIDTH_FIELD.step);
  return tenths(Math.min(WIDTH_FIELD.max, Math.max(WIDTH_FIELD.min, next)));
}

/** A width as it is said: the number, and always what it counts — unless they disagree. */
export function widthSays(
  width: number | null,
  unit: WidthUnit | null,
  words: DrawWords = DRAW_WORDS,
): string {
  if (width === null) return words.mixed;
  const number = words.decimal(tenths(width));
  return unit === null ? number : `${number} ${words.width.units[unit]}`;
}

/** A smoothing as it is said, in hundredths. */
export function smoothingSays(smoothing: number, words: DrawWords = DRAW_WORDS): string {
  return words.smoothing.percent(Math.round(smoothing * 100));
}

/** The Pressure row's two choices, each with what it means to a hand that holds a mouse. */
export function pressureOptions(
  words: DrawWords = DRAW_WORDS,
): Array<{ label: string; value: StrokeVariability; title: string }> {
  return (["constant", "variable"] as const).map((value) => ({
    label: words.pressure.names[value],
    value,
    title: words.pressure.titles[value],
  }));
}

/** The part of the engine these choices talk to. */
export interface PenEngine {
  setNextStyle(patch: StylePatch): void;
  setPenSmoothing(smoothing: number): number;
}

/** What was stored for this browser. `null` is "nothing chosen": the engine's own stands. */
export interface PenPrefs {
  pressure: SelectionStyle["variability"];
  smoothing: number | null;
}

const NOTHING_STORED: PenPrefs = { pressure: null, smoothing: null };

/** The stored choices, each on its own; one that is not usable is one not stored. */
export function readPenPrefs(storage?: Pick<Storage, "getItem">): PenPrefs {
  try {
    const parsed: unknown = JSON.parse(storage?.getItem(STORAGE_KEY) ?? "null");
    if (typeof parsed !== "object" || parsed === null) return NOTHING_STORED;
    const { pressure, smoothing } = parsed as { pressure?: unknown; smoothing?: unknown };
    return {
      pressure: pressure === "constant" || pressure === "variable" ? pressure : null,
      smoothing: typeof smoothing === "number" && Number.isFinite(smoothing) ? smoothing : null,
    };
  } catch {
    return NOTHING_STORED;
  }
}

export function persistPenPrefs(
  storage: Pick<Storage, "setItem"> | undefined,
  prefs: PenPrefs,
): void {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Not persisting is survivable; the current page still honours the choice.
  }
}

/** Hands a fresh engine what was stored, and only that. */
export function bootPen(engine: PenEngine, stored: PenPrefs): void {
  if (stored.pressure !== null) engine.setNextStyle({ variability: stored.pressure });
  if (stored.smoothing !== null) engine.setPenSmoothing(stored.smoothing);
}
