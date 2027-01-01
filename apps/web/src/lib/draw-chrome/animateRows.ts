/**
 * The Animate section's rows for a joint, every motion and the acts
 * (`docs/reference/rig.md` › "The panel", `docs/reference/motion.md` › "The panel").
 *
 * What a row shows and what was typed into it, as functions of the engine's facts
 * (`selectionStyle().enter`) and nothing else: no DOM and no engine, so each is a line of
 * `animateRows.test.ts`. The values are the engine's own — milliseconds, degrees, a scale,
 * a share of a cycle — and only the units a person reads are this file's: seconds, per
 * cent. The words are `animateWords.ts`'s. Nothing here places, turns or times anything; the engine
 * holds every value in range again when it is written (`engine/rig.rs`).
 *
 * No oracle: Excalidraw animates nothing.
 */
import {
  MAX_ACTS,
  MAX_MOTIONS,
  type Act,
  type ActPatch,
  type EnterFacts,
  type EnterSpeed,
  type JointFacts,
  type Motion,
  type MotionAmount,
  type MotionKind,
} from "@osionos/draw-engine/types";
import type { DrawEngine } from "@osionos/draw-engine/engine";
import {
  ANIMATE_WORDS,
  type AnimateWords,
  type MotionRowNames,
  type Press,
} from "./animateWords.ts";
import type { SceneVoiceHost } from "../sound/voiceHost.ts";
import type { PickRequest, Picking } from "./canvasPick.ts";
import type { PreviewHost } from "./previewHost.ts";
import { MOTION_KIND_OPTIONS } from "./inspector.ts";
import { readWithin, type NumberRange } from "./numberField.ts";

/**
 * What the Animate rows need of whoever holds the board, wherever they are mounted: whose
 * the next click on the board is, and which act's pose it shows. Both live in
 * `DrawSurface.svelte` and nowhere nearer — a phone's sheet shuts for the very tap it
 * asked for, and a state kept in the sheet would shut with it.
 */
export interface AnimateHost {
  /** What the next click on the board is for, while a button has asked for one. */
  picking: Picking | null;
  /** A button asks for a click on the board — or, pressed again, lets it go. */
  onPick: (request: PickRequest) => void;
  /** The act whose pose the board is showing. */
  shownAct: number | null;
  /** Shows the selection as it is when act `index` is done; `null` puts the picture back. */
  onPreviewAct: (index: number | null, draft?: ActPatch) => void;
  /** What a choice looks like on the drawing (`previewHost.ts`); unset where none can be. */
  preview?: PreviewHost | undefined;
  /** The Animate or the Scene rows have just opened over the board: what they speak of is
   *  brought to where it can be seen. */
  onOpened?: (() => void) | undefined;
  /** Play, and the slider, at the top of a scene's rows; unset where nothing plays. */
  play?: ScenePlayHost | undefined;
  /** The scene's voice row (`SceneVoiceRow.svelte`); unset where no voice can be given. */
  voice?: SceneVoiceHost | undefined;
}

/**
 * What `ScenePlayRow.svelte` shows and forwards: the scene the selection is — a frame —
 * or is in, whether it is being played where it stands, and the moment of it on the
 * board. The board's holder has all of it (`DrawSurface.svelte`), as it has the picking.
 */
export interface ScenePlayHost {
  /** That scene and how long it lasts by the engine's plan; `null` when there is none. */
  scene: { frameId: string; lengthMs: number } | null;
  playing: boolean;
  /** The moment of that scene on the board, in milliseconds; `null` at rest. */
  at: number | null;
  /** Plays the scene from its start, or stops it. */
  onPlay: (frameId: string) => void;
  /** Looks at a moment of it; `null` lets the moment go. */
  onScrub: (frameId: string, tMs: number | null) => void;
  /** Whether that scene is turned over to what is said, and what turns it (`flip.md`). */
  turned: boolean;
  onTurn: (frameId: string) => void;
}

// --- Motions ----------------------------------------------------------------------------

/** A share of a cycle: what "On the other beat" writes. Two legs so set, step. */
export const OTHER_BEAT = 0.5;

/** One motion as its rows show it: what is not said is the default it plays with. */
export interface MotionRow {
  index: number;
  kind: MotionKind;
  speed: EnterSpeed;
  amount: MotionAmount;
  together: boolean;
  /** On the other beat; `null` for an offset a script wrote that is neither beat. */
  otherBeat: boolean | null;
  /** It moves only while the thing is going somewhere (`Motion.going`). */
  going: boolean;
}

/**
 * The selection's motions, one row each — or `null` when what is selected does not all
 * move alike, and there is no one list to show.
 *
 * `null` in, as well: nothing selected can move any more. The rows can be told of it before
 * they are taken away, when the selection goes while they are being drawn.
 */
export function motionRows(enter: Pick<EnterFacts, "motions"> | null): MotionRow[] | null {
  if (enter === null || enter.motions === "mixed") return null;
  return enter.motions.map((motion: Motion, index) => {
    const offset = motion.offset ?? 0;
    return {
      index,
      kind: motion.kind,
      speed: motion.speed ?? "normal",
      amount: motion.amount ?? "normal",
      together: motion.together ?? false,
      otherBeat: offset === 0 ? false : offset === OTHER_BEAT ? true : null,
      going: motion.going ?? false,
    };
  });
}

/** Whether "+ It also…" is offered: it moves, and in fewer ways than a thing may. */
export function canAddMotion(rows: MotionRow[] | null): boolean {
  return rows !== null && rows.length >= 1 && rows.length < MAX_MOTIONS;
}

/**
 * A second and a third motion are picked from the kinds alone: standing still is the
 * absence of every motion, which is the first row's to say, and theirs is Remove.
 */
export const ALSO_KIND_OPTIONS = MOTION_KIND_OPTIONS.filter(
  (option): option is { label: string; value: MotionKind } => option.value !== "still",
);

/** A blink is one size whatever the amount (`scene/motion.rs`): it has no Amount row. */
export function motionHasAmount(kind: MotionKind): boolean {
  return kind !== "blink";
}

/**
 * What the Bends row says: a swing or a flap bends a drawn line along its length, as a
 * tail does, or turns it as one stiff piece, as a thigh does (`Motion.stiff`).
 */
export type Bends = "along" | "stiff";

export const BENDS_OPTIONS: Array<{ label: string; value: Bends }> = [
  { label: ANIMATE_WORDS.motion.bend.along, value: "along" },
  { label: ANIMATE_WORDS.motion.bend.stiff, value: "stiff" },
];

/**
 * The Bends row of motion `index`: `null` when there is none to show, and otherwise what
 * is pressed in it — nothing (`value: null`) when the lines selected differ, as every
 * row's mixed value presses nothing.
 *
 * Whether a motion bends anything selected is the engine's answer (`enter.bends`,
 * `scene/motion.rs` › `bending`): it knows which things are lines of three points or
 * more and which motions are their own. Nothing here counts a point or reads a kind — a
 * bob, a swing on a box, a swing on a line of two points have no row because the engine
 * said `null`.
 */
export function bendsRow(
  bends: EnterFacts["bends"],
  index: number,
): { value: Bends | null } | null {
  const answer = bends[index];
  if (answer === undefined || answer === null) return null;
  if (answer === "mixed") return { value: null };
  return { value: answer ? "along" : "stiff" };
}

/** What a pick in the Bends row writes: `setMotionAt`'s `stiff`. */
export function bendsStiff(choice: Bends): boolean {
  return choice === "stiff";
}

/** What the rows of motion `index` are called: the first, the one it also does, a third. */
export function motionRowNames(index: number): MotionRowNames {
  const { names } = ANIMATE_WORDS.motion;
  return names[Math.min(Math.max(index, 0), names.length - 1)]!;
}

/**
 * Whether to say, under a motion's boxes when "Only while it is going somewhere" is
 * ticked, that nothing ever takes the thing anywhere (`motion.goingNowhere`): the engine's
 * answer (`enter.goingNowhere`, `scene/rig.rs` › `going_nowhere`) — no gesture of its own,
 * of what it is attached to or of its group moves it. It then stands still for as long as
 * its scene is played, which looked like a preset that did nothing: a leg given Walks
 * beside a body it was never attached to, or on a body with no gesture yet.
 *
 * `going` is that motion's: whether it waits to go, `null` for a selection that differs
 * on it, where some of it does.
 */
export function saysGoingNowhere(going: boolean | null, nowhere: boolean): boolean {
  return going !== false && nowhere;
}

/**
 * What is said under the presets when the motion of a leg — a swing told to be stiff,
 * which is what Steps and Walks write — is on several things at once: each of them then
 * swings by itself, about its own joint, on the same beat. A whole figure given Walks
 * rocked from head to foot, body and all, and nothing said the preset is one leg's.
 * `null` when there is nothing to say: one thing, things that do not move alike, or no
 * such motion.
 *
 * `several` is the selection's own count, more than one. The motions are the engine's.
 */
export function limbNote(motions: EnterFacts["motions"], several: boolean): string | null {
  if (!several || motions === "mixed") return null;
  const limb = motions.some(
    (motion) =>
      (motion.kind === "swing" || motion.kind === "flap") &&
      motion.stiff === true &&
      motion.together !== true,
  );
  return limb ? ANIMATE_WORDS.presets.limbs : null;
}

/**
 * What a phone's sheet and a tablet's popover say under the one motion they show, of the
 * `others` they do not: that they are there, and that nothing here touches them.
 */
export function alsoMoves(others: number): string {
  return others <= 0 ? "" : ANIMATE_WORDS.motion.others(others);
}

// --- The joint ---------------------------------------------------------------------------

/** How far a pinned thing trails behind, in the milliseconds `joint.loose` stores. */
export const TRAIL_OPTIONS: Array<{ label: string; value: number }> = [
  { label: ANIMATE_WORDS.trails.choices.none, value: 0 },
  { label: ANIMATE_WORDS.trails.choices.little, value: 120 },
  { label: ANIMATE_WORDS.trails.choices.lot, value: 260 },
];

/** The Trails behind row's value: `null` for a lag a script wrote that is none of them. */
export function trailChoice(loose: number): number | null {
  return TRAIL_OPTIONS.some((option) => option.value === loose) ? loose : null;
}

/**
 * The line under "Where it turns": what a click on the board will do. Only one open
 * stroke or line is cut (`enter.canCut`, the engine's to say), so only then is a cut
 * spoken of — and still spoken of once it has a joint, when "Add another along it…" is how.
 */
export function jointHint(hasJoint: boolean, canCut: boolean, by: Press = "click"): string {
  const words = ANIMATE_WORDS.joint;
  if (hasJoint) return words.hintAnother;
  return canCut ? words.hintOnLine(by) : words.hint(by);
}

/** What "Where it turns" says of a thing that has a joint. */
export function jointSays(joint: JointFacts): string {
  const words = ANIMATE_WORDS.joint;
  return joint.to === null ? words.says : words.attachedTo(joint.toKind);
}

// --- Numbers a person types ---------------------------------------------------------------

export type { NumberRange };

/** When an act begins, and how long it takes, in the seconds the panel shows. */
export const ACT_AFTER_RANGE: NumberRange = { min: 0, max: 600, step: 0.1 };
export const ACT_OVER_RANGE: NumberRange = { min: 0, max: 60, step: 0.1 };
/** Degrees, as typed: 720 is two turns. The slider is one half turn either way. */
export const ACT_TURN_RANGE: NumberRange = { min: -1440, max: 1440, step: 1 };
export const ACT_TURN_SLIDER: NumberRange = { min: -180, max: 180, step: 1 };
/** Per cent of as drawn. */
export const ACT_SIZE_RANGE: NumberRange = { min: 5, max: 2000, step: 5 };
/** How often the acts start over, in seconds. */
export const ACTS_EVERY_RANGE: NumberRange = { min: 0.2, max: 660, step: 0.1 };

/** Milliseconds as the seconds a field shows: to the hundredth, and no further. */
export function seconds(ms: number): number {
  return Math.round(ms / 10) / 100;
}

/** What was typed, held to `range` — or `null` when it is not a number. */
export { readWithin as readNumber };

/** What was typed as seconds, in the milliseconds the engine keeps. */
export function readSeconds(typed: string, range: NumberRange): number | null {
  const value = readWithin(typed, range);
  return value === null ? null : Math.round(value * 1000);
}

/** A typed distance: any number, as the engine takes any. */
export function readMove(typed: string): number | null {
  return readWithin(typed, { min: -Infinity, max: Infinity, step: 1 });
}

/**
 * A distance as its field shows it: to the hundredth of a unit. A click on a zoomed board
 * ("Move it to…") lands between whole units, and fifteen places do not fit a field.
 */
export function shownMove(distance: number): number {
  return Math.round(distance * 100) / 100;
}

/** A scale as the per cent the Size field shows, and back. */
export function sizePercent(scale: number): number {
  return Math.round(scale * 100);
}

export function readSize(typed: string): number | null {
  const percent = readWithin(typed, ACT_SIZE_RANGE);
  return percent === null ? null : percent / 100;
}

/** A turn as its field shows it: to the hundredth of a degree, which a pointing is not. */
export function shownTurn(turn: number): number {
  return Math.round(turn * 100) / 100;
}

/** Where the Turn slider's thumb sits for a turn that may be past either of its ends. */
export function sliderTurn(turn: number): number {
  return Math.min(Math.max(Math.round(turn), ACT_TURN_SLIDER.min), ACT_TURN_SLIDER.max);
}

// --- Acts ----------------------------------------------------------------------------------

/** How long an act takes when it does not say (`scene/rig.rs` › `ACT_OVER_MS`). */
export const ACT_OVER_MS = 400;

/** One act as its rows show it: every field, with what is not said filled in. */
export interface ActRow {
  at: number;
  over: number;
  turn: number;
  dx: number;
  dy: number;
  scale: number;
  seen: boolean;
  bounce: boolean;
}

export function actRow(act: Act): ActRow {
  return {
    at: act.at,
    over: act.over ?? ACT_OVER_MS,
    turn: act.turn ?? 0,
    dx: act.dx ?? 0,
    dy: act.dy ?? 0,
    scale: act.scale ?? 1,
    seen: act.seen ?? true,
    bounce: act.ease === "bounce",
  };
}

/** Whether an act hides the thing: the engine's `seen`, as two words. */
export type ActSeen = "shown" | "hidden";

export const ACT_SEEN_OPTIONS: Array<{ label: string; value: ActSeen }> = [
  { label: ANIMATE_WORDS.acts.seens.shown, value: "shown" },
  { label: ANIMATE_WORDS.acts.seens.hidden, value: "hidden" },
];

export function actSeen(seen: boolean): ActSeen {
  return seen ? "shown" : "hidden";
}

/** A number as a person writes it: no trailing noughts, a minus that is a minus. */
const plain = (value: number): string =>
  String(Math.round(value * 100) / 100).replace("-", "\u2212");

/**
 * One line for an act folded away: when, and what it does. An act with nothing set is
 * the way back to how the thing was drawn, and says so.
 */
export function actSummary(
  act: Act,
  words: AnimateWords["acts"]["summary"] = ANIMATE_WORDS.acts.summary,
): string {
  const row = actRow(act);
  const does: string[] = [];
  if (row.turn !== 0) does.push(words.turns(plain(row.turn)));
  if (row.dx !== 0 || row.dy !== 0) does.push(words.moves);
  if (row.scale !== 1) does.push(words.size(String(sizePercent(row.scale))));
  if (!row.seen) does.push(words.hides);
  return words.at(plain(seconds(row.at)), does.length > 0 ? does.join(", ") : words.asDrawn);
}

/**
 * The act whose pose stays on the board once the panel has been read again: the one that
 * was shown, while the selection still has an act there. Every edit ends a pose in the
 * engine, so the surface asks this after each and shows it again — or lets it go.
 */
export function keptPose(
  shown: number | null,
  acts: EnterFacts["acts"] | undefined,
): number | null {
  if (shown === null || acts === undefined || acts === "mixed") return null;
  return shown >= 0 && shown < acts.length ? shown : null;
}

/** Whether another act fits: `false` at eight, and for a selection whose acts differ. */
export function canAddAct(acts: EnterFacts["acts"]): boolean {
  return acts === "mixed" || acts.length < MAX_ACTS;
}

/**
 * How often the acts start over when "Again and again" is first ticked: a breath after
 * the last one is done, and no sooner than two seconds, to the tenth of a second — and
 * no later than the row's own longest (`ACTS_EVERY_RANGE`), which is the longest the
 * engine stores: the breath after the latest act there can be would be past it.
 */
export function everyDefault(acts: readonly Act[]): number {
  const done = acts.reduce((end, act) => Math.max(end, act.at + (act.over ?? ACT_OVER_MS)), 0);
  const longest = ACTS_EVERY_RANGE.max * 1000;
  return Math.min(longest, Math.max(2000, Math.ceil((done + 600) / 100) * 100));
}

// --- The scene ----------------------------------------------------------------------------

/**
 * What the section says of a selection that is not all in one scene, or `null` when it
 * is. A thing in no frame is never played: it keeps what it is given, and shows none of
 * it until it is in one.
 */
export function sceneNote(scene: EnterFacts["scene"]): string | null {
  if (scene === null) return ANIMATE_WORDS.noScene;
  if (scene === "mixed") return ANIMATE_WORDS.scenes;
  return null;
}

/**
 * Puts what is selected in a scene of its own — a frame round it, holding it — and leaves
 * it selected, so the rows it was pressed in are the rows it goes on being set in. The
 * frame's size is the engine's (`wrapSelectionInFrame`), and it is one step.
 */
export function putInScene(
  engine: Pick<DrawEngine, "getSelection" | "wrapSelectionInFrame" | "select">,
): void {
  const selected = engine.getSelection();
  if (engine.wrapSelectionInFrame() !== null) engine.select(selected);
}

/** The scene "Play this scene" plays: the one frame all of the selection is in. */
export function sceneToPlay(scene: EnterFacts["scene"]): string | null {
  return scene === "mixed" ? null : scene;
}
