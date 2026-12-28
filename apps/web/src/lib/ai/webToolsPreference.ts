/**
 * Whether the board's tools are offered to this browser's own agent (`webTools.ts`): the
 * person's choice, kept per browser.
 *
 * On its own, apart from the tools, because the surface reads it at start-up: everything
 * else about an AI is loaded only when someone asks for it, and a board whose owner never
 * turned this on should not carry the tool list to find that out.
 */
const STORAGE_KEY = "hydrawn:web-tools";

/** Whether this browser's own agent was let at the board: off unless it was turned on. */
export function readWebToolsPreference(storage?: Pick<Storage, "getItem"> | null): boolean {
  try {
    return storage?.getItem(STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

export function persistWebToolsPreference(
  storage: Pick<Storage, "setItem"> | null | undefined,
  on: boolean,
): void {
  try {
    storage?.setItem(STORAGE_KEY, String(on));
  } catch {
    // Private browsing: the choice lasts as long as the page.
  }
}
