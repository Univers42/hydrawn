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
import type { LengthFrom, ScenePlan } from "@osionos/draw-engine/types";
import { holdAsked } from "../draw-chrome/band.ts";
import { moveStop } from "../draw-chrome/presentation.ts";

export type BandBoard = Pick<
  DrawEngine,
  | "getSelection"
  | "select"
  | "setSceneTiming"
  | "setPresentationPath"
  | "scenePlan"
  | "selectionStyle"
>;

export interface BandDeps {
  /** Runs an engine action and reads the chrome back (`DrawSurface.svelte` › `runOnEngine`). */
  run: (action: (board: BandBoard) => void) => void;
  /** Whether somebody else holds the scene, saying whose it is when they do. */
  held: (frameId: string) => boolean;
  /** Sets a moment being looked at aside for a write (`scrub.ts` › `aside`). */
  aside: (write: () => void) => void;
}

/** What the engine made of a length: how long the scene now is, and what kept it longer
 *  than was asked, if anything did. */
export interface LengthAnswer {
  lengthMs: number;
  /** Its drawing, or what it waits for past that ({@link WAITS}). */
  kept: Kept | "drawing" | null;
}

type Kept = "moving" | "pen";

/**
 * What the engine holds a scene for whatever it is told, by the word it says so with
 * (`SceneFacts.from`): something in it that still moves, the pen that draws it leaving. A
 * hold typed under either changes nothing that is seen.
 */
const WAITS: Partial<Record<LengthFrom, Kept>> = { acts: "moving", pen: "pen" };

/** Under this a scene is as long as was asked: a hold is a whole millisecond. */
const SAME_MS = 1;

export class BandWrites {
  constructor(private readonly deps: BandDeps) {}

  /**
   * Asks for a scene of `askedMs` and says what the engine answered; `null` when nothing
   * was to be written to. How short a scene can be — its drawing, what it waits for —
   * is the engine's rule and nobody else's, so it is asked and then read back.
   *
   * A scene already as short as it can be is not written to when a shorter one is asked for:
   * a hold typed there would be a step of undo with nothing to see, and would outrank a
   * voice recorded later.
   */
  length(frameId: string, askedMs: number): LengthAnswer | null {
    let answer: LengthAnswer | null = null;
    this.write(frameId, (board) => {
      const scene = planned(board, frameId);
      if (!scene || !only(board, frameId)) return;
      const least = Math.max(0, askedMs);
      const waits = (): Kept | undefined => WAITS[board.selectionStyle().scene?.from ?? "hold"];
      const longer = (each: ScenePlan): boolean => lasts(each) - least > SAME_MS;
      const atFloor = longer(scene) && (scene.holdMs < SAME_MS || waits() !== undefined);
      if (!atFloor) board.setSceneTiming({ hold: holdAsked(scene.drawMs, least) });
      const now = planned(board, frameId) ?? scene;
      answer = { lengthMs: lasts(now), kept: longer(now) ? (waits() ?? "drawing") : null };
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

const lasts = (scene: ScenePlan): number => scene.drawMs + scene.holdMs;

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
