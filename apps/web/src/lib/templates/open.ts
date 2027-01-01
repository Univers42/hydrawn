import type { DrawEngine } from "@osionos/draw-engine/engine";
import type { BoardStore, BoardSummary, OsidrawFile } from "@drawnosaurus/contract";
import { ApiClientError } from "../api/client.ts";
import { openStory } from "../stories/open.ts";
import type { Template } from "./index.ts";

/** The two things a person may do with a template: a drawing of its own, or into this one. */

/**
 * A new drawing named after the template and filled with it, as a story is: the file is read
 * before anything is made, so one that does not come leaves no empty drawing behind.
 *
 * Null when this person may not make a drawing here. Who may is the gateway's to say
 * (`docker/gateway/Caddyfile`), and the 403 is how it says it: asked, and not worked out.
 */
export async function openAsNew(
  store: Pick<BoardStore, "create" | "replace">,
  template: Pick<Template, "name" | "load">,
): Promise<BoardSummary | null> {
  try {
    return await openStory(store, template);
  } catch (cause) {
    if (cause instanceof ApiClientError && cause.status === 403) return null;
    throw cause;
  }
}

/**
 * Into the open drawing, about the middle of the view, then all of it in sight: zoomed out to
 * hold one that is larger, never in past 100%. One step of undo. `insertJson` and not
 * `pasteJson`, which would put the template in place of what the person had copied.
 * False when the engine does not take it.
 *
 * What is added is selected, and the style panel opens for it: `measureRoom` is to wait until
 * it is there, or the fit puts the board under it. The oracle keeps that room for a panel not
 * drawn yet by its last width (`reserve.stylesPanel`, `App.viewport.ts@1118751f:558-583`).
 */
export function addTo(
  engine: Pick<DrawEngine, "insertJson" | "screenToWorld" | "zoomToFitSelectionInViewport">,
  file: OsidrawFile,
  middle: { x: number; y: number },
  measureRoom: () => Promise<void>,
): boolean {
  if (!engine.insertJson(JSON.stringify(file), engine.screenToWorld(middle.x, middle.y))) {
    return false;
  }
  void measureRoom().then(() => engine.zoomToFitSelectionInViewport());
  return true;
}
