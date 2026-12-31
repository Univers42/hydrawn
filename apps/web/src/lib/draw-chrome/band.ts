/**
 * The timeline along the bottom of the board (`DrawBand.svelte`, `docs/reference/band.md`):
 * the film's scenes as blocks as wide as they last, and what a place, a key or a drag on
 * them means.
 *
 * **Two units, and one multiplication between them.** Every time here is the engine's — a
 * scene's length from `scenePlan()`, the glide into it from `filmPlaces` — and the page
 * only turns milliseconds into pixels ({@link xOf}) and back ({@link msAt}). How much is
 * shown is view state and nothing else: it is stored nowhere and nobody is sent it.
 *
 * Pure: no DOM, no engine. No oracle: Excalidraw makes no film, so every choice is ours.
 */

import type { VoiceFacts } from "@osionos/draw-engine/types";
import type { ScenePlace } from "../export/videoExport.ts";
import { ENV_STEP_MS, bars, decodeEnv } from "../sound/envelope.ts";
import { voiceFor } from "../sound/voiceHost.ts";
import type { Moment } from "../video/scrub.ts";
import { SCENE_HOLD_RANGE } from "./inspector.ts";
import type { PlayerScene } from "./scenePlayer.ts";

/** A scene's voice, as it is heard: the take between its trimmed ends. */
export interface BandVoice {
  /** The stored loudness curve of the whole take (`sound/envelope.ts`), as its text. */
  env: string;
  from: number;
  to: number;
  playedMs: number;
  /** Whether the sound itself is here; its curve is before it is. */
  here: boolean;
}

/** One scene of the film, as the timeline draws it. */
export interface BandBlock {
  frameId: string;
  /** Its place in the film, from 1. */
  number: number;
  name: string;
  startMs: number;
  lengthMs: number;
  /** How much of its length is its drawing, which no dragged end can cut. Not always how
   *  short it can be: something in it may still be moving. */
  drawMs: number;
  /** The glide into it: 0 for a cut. */
  flyMs: number;
  /** Whether the camera glides from it to the next. */
  glides: boolean;
  voice: BandVoice | null;
}

/** The film's blocks: `scenes` in the order they are played, and where each is. */
export function bandBlocks(
  scenes: readonly PlayerScene[],
  places: readonly ScenePlace[],
  names: ReadonlyMap<string, string>,
  voices: readonly VoiceFacts[],
): BandBlock[] {
  return scenes.flatMap((scene, index) => {
    const place = places[index];
    if (!place) return [];
    const voice = voiceFor(voices, scene.frameId);
    return [
      {
        ...place,
        number: index + 1,
        name: names.get(scene.frameId) ?? "",
        drawMs: scene.drawMs,
        // A stored "fade" is played as a cut, so it is shown as one.
        glides: scene.transition === "fly",
        voice: voice && {
          env: voice.env ?? "",
          from: voice.from ?? 0,
          to: voice.to ?? voice.ms,
          playedMs: voice.playedMs,
          here: voice.hasSound,
        },
      },
    ];
  });
}

/** How much of the film is shown: view state, one number. Where it is scrolled to is the
 *  scrolling element's own. */
export interface BandView {
  pxPerMs: number;
}

/** 4 and 400 pixels a second: ten minutes on a laptop, and a tenth of a second in reach. */
export const MIN_SCALE = 0.004;
export const MAX_SCALE = 0.4;
/** What it opens between: 24 and 80 pixels a second. */
const OPENS_FROM = 0.024;
const OPENS_TO = 0.08;
/** One press of a zoom button. */
export const ZOOM_STEP = 1.5;

const held = (value: number, least: number, most: number): number =>
  Math.min(Math.max(value, least), most);

/** Where a time is, in pixels from the film's start. */
export const xOf = (ms: number, view: BandView): number => ms * view.pxPerMs;

/** What time a place is: {@link xOf} back. */
export const msAt = (x: number, view: BandView): number => x / view.pxPerMs;

/** The whole film in `width` pixels, as far as it can be zoomed. */
export function fitScale(totalMs: number, width: number): number {
  return totalMs > 0 ? held(width / totalMs, MIN_SCALE, MAX_SCALE) : MAX_SCALE;
}

/** How it opens: the whole film, unless its blocks would be slivers or slabs. */
export function openingScale(totalMs: number, width: number): number {
  return held(fitScale(totalMs, width), OPENS_FROM, OPENS_TO);
}

/** Zooms by `factor`, the moment `anchorX` pixels into what is shown staying where it is. */
export function zoomAbout(
  view: BandView,
  scrollLeft: number,
  anchorX: number,
  factor: number,
): { view: BandView; scrollLeft: number } {
  const ms = msAt(scrollLeft + anchorX, view);
  const next = { pxPerMs: held(view.pxPerMs * factor, MIN_SCALE, MAX_SCALE) };
  return { view: next, scrollLeft: Math.max(0, xOf(ms, next) - anchorX) };
}

/** The least a block is drawn: its edges, and what is clear inside them. */
const LEAST_BLOCK_PX = 14;

/**
 * What there is room for in a block of `px`: its words, and its end and seam to take hold
 * of. For a finger an end is 40 px wide, and it must leave the block something to be tapped
 * by. The scene in hand has them however narrow it is. A number is there whole or not at
 * all: the first figure of 13 is another scene's.
 *
 * A `sliver` is a scene too short to be drawn as wide as it lasts — one of no length at all
 * is one. It lies over the start of the next, and its end stands after it: inside it, the
 * end would lie on the end of the scene before.
 */
export function blockRoom(
  px: number,
  number = 1,
  finger = false,
): { number: boolean; words: boolean; handles: boolean; sliver: boolean } {
  // Its edges and what is clear inside them, then the figures of an 11 px bold.
  const digits = 13 + 7 * String(number).length;
  return {
    number: px >= digits,
    words: px >= 72,
    handles: px >= (finger ? 100 : 40),
    sliver: px < LEAST_BLOCK_PX,
  };
}

const TICKS_MS = [200, 500, 1000, 2000, 5000, 10_000, 30_000, 60_000, 300_000, 600_000];
/** The least a written time needs beside the next. */
const TICK_PX = 64;
/** The most of them there are, whatever the film and the zoom: each is an element. */
const MOST_TICKS = 300;

/** How far apart the ruler's times are, in milliseconds. */
export function tickStep(pxPerMs: number, totalMs: number): number {
  const fits = (step: number): boolean => step * pxPerMs >= TICK_PX && totalMs / step <= MOST_TICKS;
  return TICKS_MS.find(fits) ?? TICKS_MS.at(-1)!;
}

/**
 * The moment of a scene that `ms` of the film is, to the whole millisecond. In a glide it
 * is the start of the scene being flown to, which is what is on the board when the camera
 * lands; past the film's end it is the last scene's last moment.
 */
export function momentAt(blocks: readonly BandBlock[], ms: number): Moment | null {
  const under = blocks.find((block) => ms < block.startMs + block.lengthMs) ?? blocks.at(-1);
  if (!under) return null;
  const tMs = Math.round(held(ms - under.startMs, 0, under.lengthMs));
  return { frameId: under.frameId, tMs };
}

/** Where a moment is in the film; the film's start for a scene that is gone. */
export function filmMs(blocks: readonly BandBlock[], moment: Moment | null): number {
  const block = blocks.find((each) => each.frameId === moment?.frameId);
  return block && moment ? block.startMs + Math.min(moment.tMs, block.lengthMs) : 0;
}

/**
 * The moment `byMs` along the film from `moment`. Back from a scene's first moment, a glide
 * is stepped over to the end of the scene before: every moment of a glide is that same
 * first moment, so the key would never leave it.
 */
export function nudged(
  blocks: readonly BandBlock[],
  moment: Moment | null,
  byMs: number,
): Moment | null {
  const at = blocks.findIndex((block) => block.frameId === moment?.frameId);
  const before = blocks[at - 1];
  if (byMs < 0 && before && moment?.tMs === 0 && blocks[at]!.flyMs > 0) {
    return { frameId: before.frameId, tMs: before.lengthMs };
  }
  return momentAt(blocks, filmMs(blocks, moment) + byMs);
}

/** The place the block at `from` takes when it is let go at `ms`: after every other block
 *  whose middle is before it. */
export function dropIndex(blocks: readonly BandBlock[], from: number, ms: number): number {
  return blocks.filter((block, at) => at !== from && block.startMs + block.lengthMs / 2 < ms)
    .length;
}

/** Where the line that shows it goes; `null` for a block that stays where it is. */
export function dropLineMs(blocks: readonly BandBlock[], from: number, to: number): number | null {
  const there = blocks[to];
  if (!there || from === to) return null;
  return to > from ? there.startMs + there.lengthMs : there.startMs;
}

/**
 * The hold that would make a scene last `askedMs`, its drawing taken off. Never under 0:
 * that is the field's own range, a negative makes the whole patch malformed. How short the
 * scene may be is the engine's to say (`bandWrites.ts`).
 */
export function holdAsked(drawMs: number, askedMs: number): number {
  return Math.max(0, Math.round(askedMs - drawMs));
}

/** How many decoded curves are kept: a film's worth, and no more after many edits. */
const MOST_CURVES = 400;
const curves = new Map<string, Uint8Array>();

function curveOf(env: string): Uint8Array {
  let curve = curves.get(env);
  if (!curve) {
    if (curves.size >= MOST_CURVES) curves.clear();
    curve = decodeEnv(env);
    curves.set(env, curve);
  }
  return curve;
}

/** Pixels from one bar of a wave to the next, and the most bars one voice is drawn with. */
const BAR_PX = 3;
const MOST_BARS = 400;

/**
 * A voice's loudness as one SVG path of upright strokes, `width` by `height`: what is heard
 * of it and nothing that was trimmed. No sound is decoded: it is the stored curve.
 */
export function wavePath(
  voice: Pick<BandVoice, "env" | "from" | "to">,
  width: number,
  height: number,
): string {
  const heard = curveOf(voice.env).subarray(
    Math.floor(voice.from / ENV_STEP_MS),
    Math.ceil(voice.to / ENV_STEP_MS),
  );
  const shape = bars(heard, Math.min(width / BAR_PX, MOST_BARS));
  const apart = width / shape.length;
  return shape
    .map((loud, at) => {
      const half = Math.max(1, loud * (height - 4)) / 2;
      const x = ((at + 0.5) * apart).toFixed(1);
      return `M${x} ${(height / 2 - half).toFixed(1)}V${(height / 2 + half).toFixed(1)}`;
    })
    .join("");
}

const EDGE_PX = 32;
const MOST_PULL = 16;

/** How far to scroll this frame for a drag at `x` of `width` pixels shown. */
export function edgePull(x: number, width: number): number {
  const into = (depth: number): number => Math.min(1, depth / EDGE_PX) * MOST_PULL;
  if (x < EDGE_PX) return -into(EDGE_PX - x);
  if (x > width - EDGE_PX) return into(x - (width - EDGE_PX));
  return 0;
}

/**
 * How far the film may be pulled while the end of `block` is dragged, as a scroll: back to
 * the scene's start, on until the end it had is about to leave on the left. So the scene is
 * in sight all along, and one drag makes it no longer than a view more. Without a bound a
 * pointer held still at the edge asked for a longer scene at every frame, for ever.
 */
export function endRoom(
  block: Pick<BandBlock, "startMs" | "lengthMs">,
  view: BandView,
): { least: number; most: number } {
  const least = xOf(block.startMs, view);
  return { least, most: Math.max(least, xOf(block.startMs + block.lengthMs, view) - EDGE_PX) };
}

/** `scrollLeft` pulled by `by`, held to `room` — and never moved the other way by it. */
export function pulled(
  scrollLeft: number,
  by: number,
  room: { least: number; most: number },
): number {
  return by > 0
    ? Math.min(scrollLeft + by, Math.max(scrollLeft, room.most))
    : Math.max(scrollLeft + by, Math.min(scrollLeft, room.least));
}

/** How far over or under the timeline a hand is still on it. */
const AWAY_PX = 48;

/** Whether a pointer at `y` has left the timeline, from `top` to `bottom`, behind. */
export const isAway = (y: number, { top, bottom }: { top: number; bottom: number }): boolean =>
  y < top - AWAY_PX || y > bottom + AWAY_PX;

/** A line of a wheel that counts in lines, in pixels. */
const LINE_PX = 16;

/**
 * How far along the film a turn of a wheel goes, `width` pixels of it being shown: a plain
 * mouse's has only up and down. 0 for one that goes sideways already — a trackpad's, or
 * with Shift — which the browser scrolls by itself.
 */
export function wheelAlong(
  {
    deltaX,
    deltaY,
    deltaMode,
    shiftKey,
  }: Pick<WheelEvent, "deltaX" | "deltaY" | "deltaMode" | "shiftKey">,
  width: number,
): number {
  if (shiftKey || Math.abs(deltaX) >= Math.abs(deltaY)) return 0;
  return deltaY * ([1, LINE_PX, width][deltaMode] ?? 1);
}

/** The film as far as the timeline writes it: which scenes, in what order, how long, and
 *  how each gives way. What was said of it holds for as long as this is the same. */
export const filmAsIs = (blocks: readonly BandBlock[]): string =>
  JSON.stringify(blocks.map(({ frameId, lengthMs, glides }) => [frameId, lengthMs, glides]));

/**
 * Whether a look into scene `frameId` takes the view to it. Not again while it is the scene
 * `shown`; and the one `selected` is left as she has it, for she may be close by on a corner
 * of it — unless the view has been `brought` to another scene since: by a look, by the scene
 * keys, or by a press on one in the board tab.
 */
export function takesView(
  frameId: string,
  now: { shown: string | undefined; selected: string | null; brought: string | null },
): boolean {
  const elsewhere = now.brought !== null && now.brought !== frameId;
  return elsewhere || (frameId !== now.shown && frameId !== now.selected);
}

/** A moment of the film as it is written: `0:07.4`. The words say what the point is. */
export function bandClock(ms: number): string {
  const tenths = Math.round(ms / 100);
  const seconds = Math.floor(tenths / 10) % 60;
  return `${Math.floor(tenths / 600)}:${String(seconds).padStart(2, "0")}.${tenths % 10}`;
}

/** What a key does in the timeline. */
export type BandKeyAct =
  /** The mark, along the film. */
  | { act: "nudge"; byMs: number }
  | { act: "look"; to: "start" | "end" | "before" | "after" }
  /** The focus, to another block. */
  | { act: "go"; to: "before" | "after" | "first" | "last" }
  | { act: "pick" }
  /** The scene, one place along the film. */
  | { act: "move"; by: -1 | 1 }
  | { act: "length"; byMs: number }
  /** The keys go back to the board. */
  | { act: "leave" }
  /** A key held down that writes once a press: taken, and nothing more. */
  | { act: "nothing" };

const ON_MARK: Readonly<Record<string, BandKeyAct>> = {
  Home: { act: "look", to: "start" },
  End: { act: "look", to: "end" },
  PageUp: { act: "look", to: "before" },
  PageDown: { act: "look", to: "after" },
};
const ON_BLOCK: Readonly<Record<string, BandKeyAct>> = {
  ArrowLeft: { act: "go", to: "before" },
  ArrowRight: { act: "go", to: "after" },
  Home: { act: "go", to: "first" },
  End: { act: "go", to: "last" },
  Enter: { act: "pick" },
  " ": { act: "pick" },
};

/**
 * What a key pressed inside the timeline does, by what has the focus there; `null` for a
 * key it has no use for, which goes on its way. Never Tab, nor a chord of Ctrl or Cmd: undo
 * and the palette are answered from anywhere.
 */
export function bandKey(
  event: Pick<KeyboardEvent, "key" | "altKey" | "ctrlKey" | "metaKey" | "shiftKey" | "repeat">,
  on: "mark" | "block" | "other",
): BandKeyAct | null {
  const { key, altKey, shiftKey } = event;
  if (event.ctrlKey || event.metaKey) return null;
  if (key === "Escape") return { act: "leave" };
  const way = key === "ArrowLeft" ? -1 : key === "ArrowRight" ? 1 : null;
  if (on === "mark" && !altKey) {
    if (way !== null) return { act: "nudge", byMs: way * (shiftKey ? 1000 : 100) };
    return shiftKey ? null : (ON_MARK[key] ?? null);
  }
  if (on !== "block") return null;
  if (!altKey && !shiftKey) return ON_BLOCK[key] ?? null;
  if (way === null || (altKey && shiftKey)) return null;
  if (event.repeat) return { act: "nothing" };
  return altKey
    ? { act: "move", by: way }
    : { act: "length", byMs: way * SCENE_HOLD_RANGE.step * 1000 };
}
