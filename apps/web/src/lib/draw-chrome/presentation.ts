import { digitByPlace } from "@osionos/draw-engine/host/keys";
import { elementBounds, sceneBounds, type WorldBounds } from "@drawnosaurus/contract";

/**
 * Presentation mode: the board's frames as slides, and the pure logic for stepping
 * between them, keyed by `prompt/shortkey.md`'s "Presentations" workflow (frames as
 * slides/sections, zoomed to, laser pointer while showing them). Everything here is
 * plain data in, plain data out — no engine, no DOM — so the sequencing is tested
 * without a browser. The camera math itself (`fitCamera`, the easing, the rAF driver)
 * lives in `camera.ts`, which this does not depend on.
 */

/**
 * The margin a scene is looked at with from outside a show — gone to from the panel, or
 * followed on someone else's screen: the board's chrome is over it there. Small, unlike the
 * 96px the engine's own whole-scene `fit`/`zoomToSelection` default to.
 */
export const PRESENT_MARGIN = 24;

/** As much of an element as picking out slides needs. */
export interface SlideElement {
  id: string;
  type: string;
  isDeleted: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  /** A frame's name; absent or blank reads as "Frame", as the engine paints it. */
  name?: string | null;
  /** A frame's place on the presentation path (`engine.setPresentationPath`). */
  pathStep?: number;
  film?: string | null;
  /** A frame's: what its scene shows, written on the back of its card. */
  text?: string;
  /** A scene's sentence, read as the speaker's notes. */
  scene?: { note?: string };
}

export interface Slide {
  /** The frame's id, or `null` for the whole-board slide of a frame-less scene. */
  frameId: string | null;
  /** What the path editor calls it: the frame's name, or "Frame". */
  name: string;
  /** What the camera fits to — `null` only when there is nothing on the board to fit. */
  bounds: WorldBounds | null;
}

/**
 * The margin the show itself fits a slide with. None for a scene: a film made at 16:9 fills
 * a 16:9 screen, as the video of it does. The whole board of a drawing with no scenes keeps
 * one: its box ends at its shapes, whose lines are half outside it.
 */
export const slideMargin = (slide: Slide): number => (slide.frameId === null ? PRESENT_MARGIN : 0);

/**
 * The board's slides: its frames, in path order — by the step the path editor gave each
 * (`pathStep`), then, for frames it never placed, in the order they were made. Z-order is
 * array position (see `CLAUDE.md` › Server), which is also creation order, and the sort is
 * stable, so a board nobody ordered presents as it always did. A board with no frames is
 * one slide, fit to everything on it.
 */
export function slidesFromScene(elements: readonly SlideElement[]): Slide[] {
  const frames = elements
    .filter((el) => el.type === "frame" && !el.isDeleted)
    .sort((a, b) => (a.pathStep ?? Infinity) - (b.pathStep ?? Infinity));
  if (frames.length > 0) {
    return frames.map((frame) => ({
      frameId: frame.id,
      name: frame.name?.trim() || "Frame",
      bounds: elementBounds(frame),
    }));
  }
  return [{ frameId: null, name: "Board", bounds: sceneBounds(elements) }];
}

/** What each slide's scene says, in the slides' order: the notes on the presenter's phone. */
export function slideNotes(elements: readonly SlideElement[], slides: readonly Slide[]): string[] {
  const said = new Map(elements.map((element) => [element.id, element.scene?.note ?? ""]));
  return slides.map(({ frameId }) => (frameId === null ? "" : (said.get(frameId) ?? "")));
}

/** `ids` with the one at `from` moved to `to`, both clamped — the path editor's reorder. */
export function moveStop(ids: readonly string[], from: number, to: number): string[] {
  const next = [...ids];
  if (from < 0 || from >= next.length) return next;
  const [moved] = next.splice(from, 1);
  next.splice(Math.min(Math.max(to, 0), next.length), 0, moved!);
  return next;
}

export type SlideStep = "next" | "prev" | "home" | "end";

/** The next slide index for `step`, clamped to `[0, count - 1]` — stepping past either
 *  end holds there rather than wrapping, so Next past the last slide is a no-op. */
export function stepSlideIndex(step: SlideStep, current: number, count: number): number {
  if (count <= 0) return 0;
  const at = Math.min(Math.max(current, 0), count - 1);
  switch (step) {
    case "next":
      return Math.min(at + 1, count - 1);
    case "prev":
      return Math.max(at - 1, 0);
    case "home":
      return 0;
    case "end":
      return count - 1;
  }
}

const NEXT_KEYS: ReadonlySet<string> = new Set([
  "ArrowRight",
  "ArrowDown",
  " ",
  "PageDown",
  "Enter",
]);
const PREV_KEYS: ReadonlySet<string> = new Set(["ArrowLeft", "ArrowUp", "PageUp", "Backspace"]);

/** A blanked screen, as a presentation clicker's blank key and PowerPoint's B / W give. */
export type Blank = "black" | "white";

/** Whether the scenes are being played as a film (`scenePlayer.ts` › `PlayerState`). */
export type FilmStatus = "idle" | "playing" | "paused" | "ended";

export type PresentAction = SlideStep | "exit" | "pause" | Blank | { goto: number };

/**
 * The scene a step goes to while a film is on, or null for none. As `stepSlideIndex`, but
 * for its end: after the last scene there is nothing to go to, and the film plays on to
 * its own end — where the first scene asked for again starts again, as on any player.
 */
export function filmStep(step: SlideStep, current: number, count: number): number | null {
  if (count <= 0 || (step === "next" && current >= count - 1)) return null;
  return stepSlideIndex(step, current, count);
}

/**
 * What a keydown does while presenting: a slide step, leaving Present, blanking the
 * screen, or `null` for a key presenting has no use for. Every key that is not `Tab` is
 * blocked from reaching the engine while presenting (see `DrawSurface.svelte`), so `Tab`
 * is the one `null` that still has to do something: keep the presenter bar's own
 * controls reachable.
 *
 * `B` and `.` blank the screen black and `W` and `,` white, PowerPoint's keys — and what a
 * clicker's blank button sends, beside Page Up / Page Down.
 *
 * While a **film** is on, Space is what it is on every player: it pauses, and goes on.
 * Presented by hand there is nothing to pause, and Space is Next.
 */
export function presentKeyAction(
  key: string,
  film: FilmStatus = "idle",
): SlideStep | "exit" | "pause" | Blank | null {
  if (key === " " && film !== "idle") return "pause";
  if (key === "Escape") return "exit";
  if (key === "Home") return "home";
  if (key === "End") return "end";
  if (key === "b" || key === "B" || key === ".") return "black";
  if (key === "w" || key === "W" || key === ",") return "white";
  if (NEXT_KEYS.has(key)) return "next";
  if (PREV_KEYS.has(key)) return "prev";
  return null;
}

/**
 * A keydown while presenting, with the digits typed before it: what it does, and the
 * digits after it. A number then Enter goes to that slide, as in PowerPoint; Enter alone
 * is Next, and any other key forgets the digits.
 *
 * A digit is one by its place too, as a tool's is: the row above the letters types
 * `& é " ' (` on a French keyboard.
 */
export function presentKey(
  event: Pick<KeyboardEvent, "key" | "code" | "shiftKey" | "altKey">,
  typed: string,
  film: FilmStatus = "idle",
): { action: PresentAction | null; typed: string } {
  const { key } = event;
  const digit = /^[0-9]$/.test(key) ? key : digitByPlace(event);
  if (digit !== null) return { action: null, typed: (typed + digit).slice(-4) };
  if (key === "Enter" && typed !== "") return { action: { goto: Number(typed) - 1 }, typed: "" };
  return { action: presentKeyAction(key, film), typed: "" };
}

/** "3 / 7" — `index` is 0-based, the text is 1-based. */
export function slideCounterText(index: number, count: number): string {
  return `${index + 1} / ${count}`;
}

/** What the Follow notice says — the same shape as `notices.ts`'s `heldNotice`. */
export function presentingNotice(name: string | undefined): string {
  return `${name?.trim() || "Someone"} is presenting — Follow`;
}

export function slidesOfFilm(elements: readonly SlideElement[], film: string | null): Slide[] {
  const frames = elements.filter((el) => el.type === "frame" && !el.isDeleted);
  if (!frames.length && film === null) return slidesFromScene(elements);
  const own = frames.filter((el) => (el.film ?? null) === film);
  return own.length ? slidesFromScene(own) : [];
}
