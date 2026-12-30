/** What a change to the drawing names: the ids it writes, the ids it takes away. */
export interface Change {
  updated: readonly { id: string }[];
  removed: readonly string[];
  /** The order of everything on the board, when it changed. */
  order?: unknown;
}

/**
 * What is still taken from a tab that has stopped editing while a voice is on its way to its
 * scene (`Board.svelte` › `stopEditing`).
 *
 * Behind the site, what comes from anyone else is shown and not kept: a newer build's work,
 * read from the stored copy, is without what this build does not know. So only what the tab itself writes is taken — the
 * voice — and not on a scene somebody has changed since the stop, which would be written
 * back without what was dropped.
 */
export class LastVoice {
  private readonly theirs = new Set<string>();
  private lost = false;

  /** Whether `change` goes in the save. `null` is a whole drawing: nobody's part is told apart. */
  takes(change: Change | null, origin: "local" | "remote"): boolean {
    if (change === null) {
      if (origin === "remote") this.lost = true;
      return false;
    }
    const ids = [...change.updated.map((element) => element.id), ...change.removed];
    if (origin === "local") {
      return !this.lost && !change.order && !ids.some((id) => this.theirs.has(id));
    }
    for (const id of ids) this.theirs.add(id);
    return false;
  }
}
