import type { DrawEngine } from "@osionos/draw-engine/engine";
import { setCameraExact } from "../draw-chrome/camera.ts";
import type { Template } from "./index.ts";

/**
 * A drawing just made from a template is seen whole when it opens. Any other opens on its top
 * left corner at 100%, which for a template's board is its title under the bars.
 *
 * Said by the window that made it and heard by the board that opens next: the page is another
 * one by then, and a word in the address would still be there at the next visit.
 */
let next: { slug: string; template: Template } | null = null;

export function openWhole(slug: string, template: Template): void {
  next = { slug, template };
}

/**
 * For a board that has its scene and its bars: all of it in the room they leave, at once and
 * not eased, since nothing has been seen of it yet. Once, and only for the one that was said.
 * The template it was made from, or null for any other board.
 */
export function wholeIfNew(
  slug: string,
  engine: Pick<DrawEngine, "zoomToFit" | "camera" | "cameraTarget" | "panBy" | "zoomAt">,
  measureRoom: () => void,
): Template | null {
  if (next?.slug !== slug) return null;
  const { template } = next;
  next = null;
  measureRoom();
  engine.zoomToFit();
  setCameraExact(engine, engine.cameraTarget);
  return template;
}
