import type { AutosaveStatus } from "../autosave/autosaver.ts";
import type { ReloadWords } from "../draw-chrome/notices.ts";

/**
 * What a tab that has stopped editing says of the last things done in it, under its one
 * sentence (`ReloadNotice.svelte`); null when all of them are kept and there is nothing to
 * say. What she can still do something about comes first: a recording to download.
 */
export function reloadLine({
  status,
  keeping,
  unkeptRecording,
  lost = false,
}: {
  status: AutosaveStatus;
  keeping: boolean;
  unkeptRecording: boolean;
  /** Something she did never got as far as the save. */
  lost?: boolean;
}): keyof ReloadWords | null {
  if (unkeptRecording) return "recordingNotKept";
  if (lost || status === "refused" || status === "too-large") return "notSaved";
  // A retry's own request is not news: it reads as the same trying.
  if (status === "error" || (!keeping && status !== "idle")) return "retrying";
  return keeping ? "saving" : null;
}
