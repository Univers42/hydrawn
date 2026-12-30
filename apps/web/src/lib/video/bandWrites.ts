/**
 * What the timeline writes on the board (`draw-chrome/DrawBand.svelte`): a scene's length,
 * how it gives way to the next, and the order they are played in. Each is one call of the
 * engine, and so one step of undo.
 *
 * **What is touched on the timeline is what is selected on the board.** The engine's length
 * and transition are written on the selection, so the scene is selected first — and left
 * selected: its rows are then in the panel beside what she changed, and putting an older
 * selection back would close the point editor and claim its elements in a shared room all
 * over again. An order is written by name and touches no selection.
 *
 * Injected, so the order of the calls is a unit test.
 */

import type { DrawEngine } from "@osionos/draw-engine/engine";
import { holdAsked } from "../draw-chrome/band.ts";
import { moveStop } from "../draw-chrome/presentation.ts";

export type BandBoard = Pick<
  DrawEngine,
  "getSelection" | "select" | "setSceneTiming" | "setPresentationPath" | "scenePlan"
>;

export interface BandDeps {
  /** Runs an engine action and reads the chrome back (`DrawSurface.svelte` › `runOnEngine`). */
  run: (action: (board: BandBoard) => void) => void;
  /** Whether somebody else holds the scene, saying whose it is when they do. */
  held: (frameId: string) => boolean;
  /** Sets a moment being looked at aside for a write (`scrub.ts` › `aside`). */
  aside: (write: () => void) => void;
}

/** What the engine made of a length: how long the scene now is, and whether that is longer
 *  than was asked. */
export interface LengthAnswer {
  lengthMs: number;
  longer: boolean;
}

/** Under this a scene is as long as was asked: a hold is a whole millisecond. */
const SAME_MS = 1;

export class BandWrites {
  constructor(private readonly deps: BandDeps) {}

  /**
   * Asks for a scene of `askedMs` and says what the engine answered; `null` when nothing
   * was written. How short a scene can be — its drawing, what still moves in it — is the
   * engine's rule and nobody else's, so it is asked and then read back.
   */
  length(frameId: string, askedMs: number): LengthAnswer | null {
    let answer: LengthAnswer | null = null;
    this.write(frameId, (board) => {
      const scene = planned(board, frameId);
      if (!scene || !only(board, frameId)) return;
      board.setSceneTiming({ hold: holdAsked(scene.drawMs, askedMs) });
      const now = planned(board, frameId) ?? scene;
      const lengthMs = now.drawMs + now.holdMs;
      answer = { lengthMs, longer: lengthMs - askedMs > SAME_MS };
    });
    return answer;
  }

  /** Has the camera glide from scene `frameId` to the next, or cut. Whether it was written. */
  seam(frameId: string, glide: boolean): boolean {
    let written = false;
    this.write(frameId, (board) => {
      if (!only(board, frameId)) return;
      board.setSceneTiming({ transition: glide ? "fly" : "cut" });
      written = true;
    });
    return written;
  }

  /**
   * Moves the scene at `from` of `ids`, the film's order, to `to`. Whether it was written.
   *
   * The engine's path takes a frame somebody else holds, unlike its other writers
   * (`present_path.rs`), so it is asked about here.
   */
  order(ids: readonly string[], from: number, to: number): boolean {
    const next = moveStop(ids, from, to);
    if (next.every((id, at) => id === ids[at])) return false;
    return this.write(ids[from]!, (board) => board.setPresentationPath(next));
  }

  private write(frameId: string, action: (board: BandBoard) => void): boolean {
    if (this.deps.held(frameId)) return false;
    this.deps.aside(() => this.deps.run(action));
    return true;
  }
}

const planned = (board: BandBoard, frameId: string) =>
  board.scenePlan().find((scene) => scene.frameId === frameId);

/**
 * Selects scene `frameId` alone, and says whether it is. The engine drops a frame somebody
 * else holds from any selection, and with two frames selected it would change both: so it
 * is looked at after, and nothing is written on any other answer.
 */
function only(board: BandBoard, frameId: string): boolean {
  const itself = (): boolean => {
    const ids = board.getSelection();
    return ids.length === 1 && ids[0] === frameId;
  };
  if (!itself()) board.select([frameId]);
  return itself();
}
