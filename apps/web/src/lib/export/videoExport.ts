import { easeInOutCubic, flight, type CameraLike, type Flight } from "../draw-chrome/camera.ts";
import type { PlayerScene } from "../draw-chrome/scenePlayer.ts";

/**
 * Exporting a board as a video, frame by frame.
 *
 * The live recorder films the board as it plays, so a slow computer makes a slow video
 * (`docs/reference/recording.md`). This does not film: it **steps**. The whole video is
 * planned as a list of pictures — a moment of a scene, or a point on the camera's flight
 * between two — and each is put on the board, painted, and taken, however long that takes.
 * The result is the same on every machine, and every picture is exactly `1/fps` apart.
 *
 * **One clock.** Picture `n` is the film at `n / fps`. Where a scene begins is asked of the
 * film's running time and rounded to the nearest picture there: never of the scene's own
 * length, which rounded scene by scene put the last cut of a two-minute film a fifth of a
 * second late. So every cut is within half a picture of where it was set, the first as the
 * last, and the film is as long as its plan to within half of one.
 *
 * The show's clock — what a looping motion runs from, through every scene and every
 * flight — is the same clock.
 *
 * Nothing here knows what a scene looks like at a moment (`engine.filmScene`), where the
 * camera is on its way (`camera.ts` › `flight`), or how pictures become a file
 * (`boardExport.ts`). It is the order of things, and that is a pure function and a loop.
 *
 * No oracle: Excalidraw exports no video.
 */

/** One picture of the video: what to put on the board before it is taken. */
export type Shot =
  /** The camera on its way to scene `index`, `at` of the way (0 to 1, not eased yet). */
  | { kind: "fly"; index: number; at: number }
  /** Scene `index`, `tMs` after it began. */
  | { kind: "scene"; index: number; tMs: number };

/** How long the flight into scene `to` from the one before it takes, in milliseconds. */
export type FlightMs = (from: number, to: number) => number;

export interface FilmPlan {
  /** Every picture of the video, in order, `1/fps` apart. */
  shots: Shot[];
  /**
   * The pictures each scene is on, from its first to the one after its last: what its
   * voice is laid under, and where it is cut. Without the flight into it.
   */
  spans: { from: number; to: number }[];
}

/** The picture nearest a moment of the film. */
const nearest = (ms: number, fps: number): number => Math.round((ms * fps) / 1000);

/** The flight into scene `index`, in milliseconds: 0 where the one before it cuts. */
const flownMs = (scenes: readonly PlayerScene[], index: number, flightMs: FlightMs): number =>
  scenes[index - 1]?.transition === "fly" ? flightMs(index - 1, index) : 0;

/** A scene's place in the film, in milliseconds of the film. */
export interface ScenePlace {
  frameId: string;
  /** The camera's glide into it from the scene before: 0 for a cut, and for the first. */
  flyMs: number;
  /** When it begins: once that glide is over. */
  startMs: number;
  /** How long it is on screen: its drawing, then its hold. */
  lengthMs: number;
}

/**
 * Where each scene is in the film: the glide into it, then the scene. The one sum of the
 * film's time, which its length, its pictures and the timeline (`draw-chrome/band.ts`) are
 * all read from.
 */
export function filmPlaces(scenes: readonly PlayerScene[], flightMs: FlightMs): ScenePlace[] {
  let at = 0;
  return scenes.map((scene, index) => {
    const flyMs = flownMs(scenes, index, flightMs);
    const startMs = at + flyMs;
    const lengthMs = scene.drawMs + scene.holdMs;
    at = startMs + lengthMs;
    return { frameId: scene.frameId, flyMs, startMs, lengthMs };
  });
}

/**
 * How long a film of these places is, in milliseconds: every picture of {@link planFilm}
 * and its time, without making the list — for the panel, which says it each time the
 * drawing changes.
 */
export function placesLengthMs(places: readonly ScenePlace[], fps: number): number {
  const last = places.at(-1);
  if (!last) return 0;
  return (Math.max(1, nearest(last.startMs + last.lengthMs, fps)) * 1000) / fps;
}

/** How long the video of `scenes` is ({@link placesLengthMs}). */
export function filmLengthMs(
  scenes: readonly PlayerScene[],
  fps: number,
  flightMs: FlightMs,
): number {
  return placesLengthMs(filmPlaces(scenes, flightMs), fps);
}

/**
 * Every picture of the video.
 *
 * Each scene is its drawing and its hold. Between two, the camera flies when the scene
 * being left says so — `PlayerScene.transition` is how a scene **gives way** — and is
 * simply there otherwise. The video opens on the first scene: there is nowhere to fly from.
 *
 * Inside a scene the clock is counted from its first picture, so a scene that moves a step
 * at a time has the same number of pictures in every step, wherever its cut fell.
 *
 * A scene shorter than half a picture may have none; a video always has at least one.
 */
export function planFilm(
  scenes: readonly PlayerScene[],
  fps: number,
  flightMs: FlightMs,
): FilmPlan {
  const shots: Shot[] = [];
  const spans: { from: number; to: number }[] = [];
  filmPlaces(scenes, flightMs).forEach(({ flyMs, startMs, lengthMs }, index) => {
    while (shots.length < nearest(startMs, fps)) {
      const way = ((shots.length * 1000) / fps - (startMs - flyMs)) / flyMs;
      shots.push({ kind: "fly", index, at: Math.min(1, Math.max(0, way)) });
    }
    const from = shots.length;
    while (shots.length < nearest(startMs + lengthMs, fps)) {
      shots.push({ kind: "scene", index, tMs: ((shots.length - from) * 1000) / fps });
    }
    spans.push({ from, to: shots.length });
  });
  if (shots.length === 0 && scenes.length > 0) {
    shots.push({ kind: "scene", index: 0, tMs: 0 });
    spans[0] = { from: 0, to: 1 };
  }
  return { shots, spans };
}

/** The engine's camera on a scene in a picture of so many pixels (`engine.filmFit`). */
export interface FilmFits {
  filmFit(frameId: string, width: number, height: number): CameraLike | null;
}

/** The camera on a scene in a picture of `size`; the board's corner for a frame that is gone. */
export function filmFitOf(
  engine: FilmFits,
  frameId: string,
  size: { width: number; height: number },
): CameraLike {
  return engine.filmFit(frameId, size.width, size.height) ?? { x: 0, y: 0, scale: 1 };
}

/** The flight into each scene from the one before it, worked out once each. */
export function filmFlights(
  fit: (index: number) => CameraLike,
  size: { width: number; height: number },
): (to: number) => Flight {
  const made = new Map<number, Flight>();
  return (to) => {
    let way = made.get(to);
    if (!way) {
      way = flight(fit(to - 1), fit(to), size);
      made.set(to, way);
    }
    return way;
  };
}

/** A picture as it is taken: which one it is, and whether the film cuts there. */
export interface Taken {
  /** Its place in the video, from 0: it is shown at `index / fps`. */
  index: number;
  /** The first picture of a scene: unlike the one before it, so worth a key frame. */
  cut: boolean;
}

export interface RenderDeps {
  /** The flight into scene `to` (`filmFlights`): the one its shots were planned with. */
  wayTo: (to: number) => Flight;
  /**
   * Puts scene `index` on the board, `tMs` after it began and `showMs` after the video
   * did, and paints it: it is there when this returns (`engine.filmScene`, `paintFilm`).
   */
  showScene: (index: number, tMs: number, showMs: number) => void;
  /** The same for a moment of the flight into scene `index`, `at` of the way there. */
  showFlight: (index: number, at: number, camera: CameraLike, showMs: number) => void;
  /**
   * The engine's `sceneReady`: whether a scene can be shown whole, every picture in it
   * decoded. A poll: each asking gets a few more of its pictures, and of the scene after
   * it, under way (`scenePlayer.ts` › `PlayerDeps.ready`).
   */
  ready: (index: number) => boolean;
  /** Takes the picture now on the board. */
  take: (picture: Taken) => Promise<void> | void;
  /**
   * Lets the page do what else it has to — paint how far this is, hear Cancel. `waiting`
   * is for something of the browser's own, which a moment's rest gives it time for.
   */
  rest: (waiting: boolean) => Promise<void>;
  onProgress: (fraction: number) => void;
  cancelled: () => boolean;
}

/**
 * Puts each picture of `plan` on the board and takes it. Whether every one was taken:
 * false when it was cancelled part way.
 */
export async function renderFilm(plan: FilmPlan, fps: number, deps: RenderDeps): Promise<boolean> {
  const { shots } = plan;
  for (let index = 0; index < shots.length; index++) {
    const shot = shots[index]!;
    // A picture not decoded yet is a faint box on the board, and would be one in the
    // video. Nothing of a scene is shown, and no picture taken, until it is whole. The
    // wait is nobody's time — the video's clock is the count of pictures taken.
    while (!deps.cancelled() && !deps.ready(shot.index)) await deps.rest(true);
    if (deps.cancelled()) return false;
    // The show's clock is this picture's place in the video and nothing else — no wall
    // clock, nothing carried from one call to the next — so the same shots are the same
    // pictures every time: a GIF is rendered twice and needs exactly that.
    const showMs = (index * 1000) / fps;
    if (shot.kind === "fly") {
      const at = easeInOutCubic(shot.at);
      // Nothing of the scene being flown to is drawn yet, as when it is played.
      deps.showFlight(shot.index, at, deps.wayTo(shot.index).at(at), showMs);
    } else {
      deps.showScene(shot.index, shot.tMs, showMs);
    }
    // Before anything is waited for: the board holds this picture now.
    await deps.take({ index, cut: plan.spans[shot.index]?.from === index });
    deps.onProgress((index + 1) / shots.length);
    await deps.rest(false);
  }
  return true;
}
