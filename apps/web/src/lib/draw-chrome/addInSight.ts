import type { DrawEngine } from "@osionos/draw-engine/engine";

/**
 * A whole scene into the open drawing — a template, a diagram — about the middle of the view,
 * then all of it in sight: zoomed out to hold one that is larger, never in past 100%. One step
 * of undo. `insertJson` and not `pasteJson`, which would put it in place of what the person had
 * copied. False when the engine does not take it.
 *
 * The oracle's `position: "center", fit: "scale-down"` (`TTDDialog/common.ts@1118751f:159-164`).
 * What is added is selected, and the style panel opens for it: `measureRoom` is to wait until
 * it is there, or the fit puts the board under it. The oracle keeps that room for a panel not
 * drawn yet by its last width (`reserve.stylesPanel`, `App.viewport.ts@1118751f:558-583`).
 *
 * `insert` is for what comes in another way than `insertJson`: an answer of the AI, whose scenes
 * play where they say (`DrawEngine.insertScenes`). Where it lands and what is seen are the same.
 */
export function addInSight(
  engine: Pick<DrawEngine, "insertJson" | "screenToWorld" | "zoomToFitSelectionInViewport">,
  scene: string,
  middle: { x: number; y: number },
  measureRoom: () => Promise<void>,
  insert: (json: string, at: { x: number; y: number }) => boolean = (json, at) =>
    engine.insertJson(json, at),
): boolean {
  if (!insert(scene, engine.screenToWorld(middle.x, middle.y))) return false;
  void measureRoom().then(() => engine.zoomToFitSelectionInViewport());
  return true;
}
