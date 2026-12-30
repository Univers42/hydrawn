/**
 * The rows that say how a text's letters are drawn (`LetteringRows.svelte`) and how far a
 * thing is turned (`AngleRow.svelte`): what each slider offers, what each field takes, and
 * how a value is said. The engine holds every value to what the board stores and says what
 * it kept (`engine/selection_style.rs`); nothing here works out a width or a place.
 */
import { FONT_WORDS, type FontWords } from "./fontWords.ts";

export interface NumberRange {
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

/**
 * What the sliders offer, and what may be typed beside them: a slider is for the values
 * that read well, and the field goes as far as the board stores. In hundredths, but for the
 * weight.
 */
export const WEIGHT_RANGE: NumberRange = { min: 100, max: 900, step: 100 };
export const SPACING_SLIDER: NumberRange = { min: -5, max: 50, step: 1 };
export const SPACING_RANGE: NumberRange = { min: -10, max: 100, step: 1 };
export const WIDTH_SLIDER: NumberRange = { min: 50, max: 150, step: 5 };
export const WIDTH_RANGE: NumberRange = { min: 40, max: 200, step: 5 };

/** A share as hundredths, to the tenth of one: what a field shows and a label says. */
export function hundredths(share: number): number {
  return Math.round(share * 1000) / 10;
}

/** A weight as it is said: its name where it has one, or its number. */
export function weightSays(weight: number | null, words: FontWords = FONT_WORDS): string {
  return weight === null ? words.mixed : (words.weight.names[weight] ?? String(weight));
}

/** A share as it is said, in hundredths. */
export function shareSays(share: number | null, words: FontWords = FONT_WORDS): string {
  return share === null ? words.mixed : words.percent(hundredths(share));
}

/** What was typed into one of the fields, brought into `range`; `null` when it is no number. */
export function readWithin(typed: string, range: NumberRange): number | null {
  const value = typed.trim() === "" ? Number.NaN : Number(typed);
  return Number.isFinite(value) ? Math.min(range.max, Math.max(range.min, value)) : null;
}

/** What was typed into the angle's field, in degrees; `null` when it is no number. */
export function readAngle(typed: string): number | null {
  const value = typed.trim() === "" ? Number.NaN : Number(typed);
  return Number.isFinite(value) ? value : null;
}

/** How far a turn goes with Shift held (`STEP_SIZE`, `Stats/Angle.tsx@1118751f:29`). */
export const ANGLE_STEP = 15;

/**
 * Where an arrow key with Shift takes the angle: the next whole step that way. Not
 * `degrees ± 15`: the oracle lands on the steps themselves (`getStepSizedValue`), so a
 * thing turned by hand comes back to a round angle.
 */
export function steppedAngle(degrees: number, up: boolean): number {
  const at = degrees / ANGLE_STEP;
  const next = up ? Math.floor(at) + 1 : Math.ceil(at) - 1;
  // `-0` would be written in the field as it is.
  return next * ANGLE_STEP || 0;
}
