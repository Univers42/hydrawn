/**
 * What is in the box of "Draw with your AI", kept in the tab over the Reload that dialog
 * offers when the Mermaid converter could not load. The answer may have been changed by hand
 * since it was pasted, and then it is nowhere else. Given back once: opened any other time,
 * the dialog is empty.
 */
const KEY = "hydrawn:ai-answer";

export function keepAnswer(storage: Pick<Storage, "setItem"> | null, answer: string): void {
  try {
    storage?.setItem(KEY, answer);
  } catch {
    // Blocked or full: it is not kept, as it is not when she reloads the page herself.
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
