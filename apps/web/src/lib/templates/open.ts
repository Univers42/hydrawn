import type { BoardStore, BoardSummary } from "@drawnosaurus/contract";
import { ApiClientError } from "../api/client.ts";
import { openStory } from "../stories/open.ts";
import type { Template } from "./index.ts";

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
