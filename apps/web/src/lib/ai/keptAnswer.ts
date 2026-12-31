/**
 * What is in the box of "Draw with your AI", kept in the tab while the dialog is open: over
 * the Reload it offers when the Mermaid converter could not load, and over the one of a tab
 * that is behind the site, which shuts the dialog. The answer may have been changed by hand
 * since it was pasted, and then it is nowhere else. Forgotten when she closes the dialog, and
 * given back once: opened any other time, it is empty.
 */
const KEY = "hydrawn:ai-answer";

export function keepAnswer(storage: Pick<Storage, "setItem"> | null, answer: string): void {
  try {
    storage?.setItem(KEY, answer);
  } catch {
    // Blocked or full: it is not kept, and a reload loses it.
  }
}

export function takeAnswer(storage: Pick<Storage, "getItem" | "removeItem"> | null): string {
  try {
    const answer = storage?.getItem(KEY) ?? "";
    storage?.removeItem(KEY);
    return answer;
  } catch {
    return "";
  }
}
