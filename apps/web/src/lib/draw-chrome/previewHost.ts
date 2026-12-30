/**
 * The preview of the Animate rows on a real board: `animatePreview.ts` given the
 * browser's clock and the board's engine, and what the rows are handed of it.
 * `DrawSurface.svelte` makes one and holds it, beside the pose of an act.
 */
import type { DrawEngine } from "@osionos/draw-engine/engine";
import { AnimatePreview, type Choice, type PreviewState } from "./animatePreview.ts";

/** What the rows show and forward: the state, and what a hand or a key does to it. */
export interface PreviewHost {
  state: PreviewState;
  lessMotion: () => boolean;
  /** A choice is pointed at, or reached with an arrow key. */
  onTry: (choice: Choice, by: "mouse" | "keys") => void;
  onLeave: () => void;
  /** A choice is taken. `playOn` as `run` has it: a scene being played plays on. */
  onKeep: (choice: Choice, write: (engine: DrawEngine) => void, playOn: boolean) => void;
  onShowIt: () => void;
  /** Undoes the last pick: the line offers it only while that is what an undo undoes. */
  onUndo: () => void;
}

export interface BoardPreviewDeps {
  engine: () => DrawEngine | null;
  /** The scene of what is selected, when it is in one. */
  frameId: () => string | null;
  /** Tells the engine what the chrome leaves free of the board. */
  measureRoom: () => void;
  lessMotion: () => boolean;
  onChange: (state: PreviewState) => void;
}

export function boardPreview(deps: BoardPreviewDeps): AnimatePreview {
  return new AnimatePreview({
    now: () => performance.now(),
    raf: (run) => requestAnimationFrame(run),
    caf: (handle) => cancelAnimationFrame(handle),
    after: (run, ms) => window.setTimeout(run, ms),
    cancel: (timer) => window.clearTimeout(timer),
    show: (draft, tMs) => deps.engine()?.previewAnimation(draft, tMs) ?? 0,
    clear: () => void deps.engine()?.previewAnimation(null),
    ready: () => {
      const frameId = deps.frameId();
      return frameId === null || (deps.engine()?.sceneReady(frameId) ?? true);
    },
    bring: () => {
      deps.measureRoom();
      return deps.engine()?.showInRoom(null) ?? 0;
    },
    lessMotion: deps.lessMotion,
    revision: () => deps.engine()?.styleRevision() ?? 0,
    onChange: deps.onChange,
  });
}
