/**
 * What follows a sentence corrected in the Script section: the scene's name, and the line
 * that says what became of the words in the picture. The words in the picture themselves
 * are the engine's (`engine.setSceneNote`, which answers what it did with them).
 */

import type { CaptionAfter } from "@osionos/draw-engine/types";
import { sceneName } from "./script.ts";
import type { VideoWords } from "./words.ts";

/** A scene as the board holds it, as far as this needs it. */
export interface Reworded {
  name?: string | null;
  scene?: { note?: string; voice?: unknown };
}

/**
 * The name `frame` takes with the sentence `note`, or `undefined` to leave the one it has:
 * a name follows only while it is still the one its sentence gave it, so one she typed
 * stays. A sentence taken away leaves the name too: a scene is called something.
 */
export function followingName(frame: Reworded, note: string): string | undefined {
  const was = sceneName(frame.scene?.note ?? "");
  const next = sceneName(note);
  return was !== "" && next !== "" && frame.name === was ? next : undefined;
}

/**
 * What she is told once `frame` — as it was before — says its new sentence; `null` for
 * nothing. The voice is spoken of only when it had a sentence to say.
 */
export function rewordedNotice(
  frame: Reworded,
  after: CaptionAfter | null,
  words: VideoWords["kept"],
): string | null {
  if (after === null) return null;
  const said: string[] = [];
  if (after !== "untold") said.push(words[after]);
  if (frame.scene?.voice && frame.scene.note) said.push(words.voice);
  return said.length > 0 ? said.join(" ") : null;
}
