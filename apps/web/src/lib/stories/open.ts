import type { BoardStore, BoardSummary } from "@drawnosaurus/contract";
import type { Story } from "./index.ts";

/**
 * Opens a story as **a new board of its own**, named after it, and says which.
 *
 * Never into a board that exists: a story is a few hundred elements with scenes and
 * timings, and dropping it into somebody's drawing would bury the drawing under it. Each
 * time it is opened it is a fresh copy, so playing with one costs nothing — the first
 * copy, and everything else in the gallery, are exactly as they were.
 */
export async function openStory(
  store: Pick<BoardStore, "create" | "replace">,
  story: Pick<Story, "name" | "load">,
): Promise<BoardSummary> {
  const file = await story.load();
  const summary = await store.create(story.name);
  await store.replace(summary.slug, file, summary.rev);
  return summary;
}
