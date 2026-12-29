import { easeInOutCubic, flight, type CameraLike } from "../draw-chrome/camera.ts";
import type { PlayerScene } from "../draw-chrome/scenePlayer.ts";

/**
 * Exporting a board as a video, frame by frame.
 *
 * The live recorder films the board as it plays, so a slow computer makes a slow video
 * (`docs/reference/recording.md`). This does not film: it **steps**. The whole video is
 * planned as a list of pictures — a moment of a scene, or a point on the camera's flight
 * between two — and each is put on the board, painted, and taken, however long that takes.
 * The result is the same on every machine, and every frame is exactly `1/fps` apart.
 *
 * The show's clock — what a looping motion runs from, through every scene and every
 * flight — is the frame's own timestamp: `n / fps` for the nth picture.
 *
 * Nothing here knows what a scene looks like at a moment (`engine.setPlayback`), where the
 * camera is on its way (`camera.ts` › `flight`), or how frames become a file
 * (`sinks.ts`). It is the order of things, and that is a pure function and a loop.
 *
 * No oracle: Excalidraw exports no video.
 */

/** One picture of the video: what to put on the board before it is taken. */
export type Shot =
  /** The camera on its way to scene `index`, `at` of the way (0 to 1, eased). */
  | { kind: "fly"; index: number; at: number }
  /** Scene `index`, `tMs` after it began. */
  | { kind: "scene"; index: number; tMs: number };

/** How long the flight into each scene takes, in milliseconds; 0 for a cut. */
export type FlightMs = (from: number, to: number) => number;

/**
 * Every picture of the video, in order, `1/fps` apart.
 *
 * Each scene is its drawing and its hold. Between two, the camera flies when the scene
 * being left says so — `PlayerScene.transition` is how a scene **gives way** — and is
 * simply there otherwise. The video opens on the first scene: there is nowhere to fly from.
 */
export function planShots(scenes: readonly PlayerScene[], fps: number, flightMs: FlightMs): Shot[] {
  const step = 1000 / fps;
  const shots: Shot[] = [];
  scenes.forEach((scene, index) => {
    const previous = scenes[index - 1];
    if (previous?.transition === "fly") {
      const frames = Math.round(flightMs(index - 1, index) / step);
      // Neither end: the scene left is the last shot before, the scene reached the first after.
      for (let i = 1; i < frames; i++) shots.push({ kind: "fly", index, at: i / frames });
    }
    const frames = Math.max(1, Math.round((scene.drawMs + scene.holdMs) / step));
    for (let i = 0; i < frames; i++) shots.push({ kind: "scene", index, tMs: i * step });
  });
  return shots;
}

export interface RenderDeps {
  /** The camera that frames scene `index`: the presentation's fit. */
  cameraFor: (index: number) => CameraLike;
  viewport: () => { width: number; height: number };
  setCamera: (camera: CameraLike) => void;
  /**
   * The engine's `setPlayback`: scene `frameId`, `tMs` after it began, `showMs` after the
   * video began. The third is what every looping motion runs from
   * (`scenePlayer.ts` › `PlayerDeps.show`).
   */
  show: (frameId: string, tMs: number, showMs: number) => void;
  /** The engine's `clearPlayback`. */
  clear: () => void;
  /**
   * The engine's `sceneReady`: whether scene `frameId` can be shown whole, every picture
   * in it decoded. A poll: each asking gets a few more of its pictures, and of the scene
   * after it, under way (`scenePlayer.ts` › `PlayerDeps.ready`).
   */
  ready: (frameId: string) => boolean;
  /**
   * Resolves once the board has painted what it was last told to show. `moved`: the
   * camera changed for this shot. The engine paints a moving camera quickly and roughly
   * and comes back for the full picture once it is still (`docs/reference/rendering.md`),
   * so a shot after a move has to wait for that second paint.
   */
  painted: (moved: boolean) => Promise<void>;
  /** Takes the picture now on the board as the frame at `timestampMs`. */
  take: (timestampMs: number, durationMs: number) => Promise<void> | void;
  onProgress: (fraction: number) => void;
  cancelled: () => boolean;
}

export interface Rendered {
  /** Whether every shot was taken; false when it was cancelled part way. */
  complete: boolean;
  frames: number;
  durationMs: number;
}

/** The flight into each scene from the one before it, worked out once each. */
function flights(deps: Pick<RenderDeps, "cameraFor" | "viewport">) {
  const made = new Map<number, ReturnType<typeof flight>>();
  return (to: number) => {
    let way = made.get(to);
    if (!way) {
      way = flight(deps.cameraFor(to - 1), deps.cameraFor(to), deps.viewport());
      made.set(to, way);
    }
    return way;
  };
}

/**
 * Puts each shot on the board, waits for it to be painted, and takes it. The board is
 * left as it is — playback cleared — whether it finishes or is cancelled.
 */
export async function renderVideo(
  scenes: readonly PlayerScene[],
  fps: number,
  deps: RenderDeps,
): Promise<Rendered> {
  const step = 1000 / fps;
  const wayTo = flights(deps);
  const shots = planShots(scenes, fps, (_from, to) => wayTo(to).durationMs);
  let taken = 0;
  let last: CameraLike | null = null;
  try {
    for (const shot of shots) {
      const scene = scenes[shot.index]!;
      // A picture not decoded yet is a faint box on the board, and would be one in the
      // video. Nothing of a scene is shown, and no picture taken, until it is whole: a
      // frame goes by at each asking. The wait is nobody's time — the video's clock is
      // the count of pictures taken.
      while (!deps.cancelled() && !deps.ready(scene.frameId)) await deps.painted(false);
      if (deps.cancelled()) break;
      const camera =
        shot.kind === "fly"
          ? wayTo(shot.index).at(easeInOutCubic(shot.at))
          : deps.cameraFor(shot.index);
      const moved =
        last === null || last.x !== camera.x || last.y !== camera.y || last.scale !== camera.scale;
      if (moved) deps.setCamera(camera);
      last = camera;
      // The scene being flown to has nothing drawn in it yet, as when it is played. The
      // show's clock is this picture's place in the video and nothing else — no wall
      // clock, nothing carried from one call to the next — so the same shots are the same
      // pictures every time: a GIF is rendered twice and needs exactly that.
      deps.show(scene.frameId, shot.kind === "fly" ? 0 : shot.tMs, taken * step);
      await deps.painted(moved);
      await deps.take(taken * step, step);
      taken += 1;
      deps.onProgress(taken / shots.length);
    }
  } finally {
    deps.clear();
  }
  return { complete: taken === shots.length, frames: taken, durationMs: taken * step };
}
