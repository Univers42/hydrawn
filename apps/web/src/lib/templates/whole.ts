import type { DrawEngine } from "@osionos/draw-engine/engine";
import { setCameraExact } from "../draw-chrome/camera.ts";

/**
 * A drawing just made from a template is seen whole when it opens. Any other opens on its top
 * left corner at 100%, which for a template's board is its title under the bars.
 *
 * Said by the window that made it and heard by the board that opens next: the page is another
 * one by then, and a word in the address would still be there at the next visit.
 */
let next: string | null = null;

export function openWhole(slug: string): void {
  next = slug;
}

/**
 * For a board that has its scene and its bars: all of it in the room they leave, at once and
 * not eased, since nothing has been seen of it yet. Once, and only for the one that was said.
 */
export function wholeIfNew(
  slug: string,
  engine: Pick<DrawEngine, "zoomToFit" | "camera" | "cameraTarget" | "panBy" | "zoomAt">,
  measureRoom: () => void,
): void {
  if (next !== slug) return;
  next = null;
  measureRoom();
  engine.zoomToFit();
  setCameraExact(engine, engine.cameraTarget);
}
