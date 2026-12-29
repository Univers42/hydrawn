import { SCENE_SHAPES, type SceneShape } from "@osionos/draw-engine/types";
import type { SplitBy } from "./script.ts";

/**
 * What "New video" asks besides the script: a list of questions, each a few answers and
 * the one proposed. The dialog draws whatever is in the list, in order
 * (`draw-chrome/DrawVideoModal.svelte`), remembers the last answer to each in this
 * browser, and hands all of them to whoever makes the scenes.
 *
 * **A new question is one entry here**, its words in `words.ts` (`newVideo`), and one line
 * where the answers are used (`DrawSurface.svelte` › `makeVideo`). The look — Drawn by
 * hand, Cut-out, Plain — is the one still to come: it goes after `shape`, and its answer
 * is what `engine.setLook` will be called with once the entrances and the pen it sets
 * exist.
 */
export interface VideoAnswers {
  shape: SceneShape;
  split: SplitBy;
}

export type VideoQuestion = {
  [Id in keyof VideoAnswers]: {
    id: Id;
    options: readonly VideoAnswers[Id][];
    /** The answer proposed the first time. */
    proposed: VideoAnswers[Id];
  };
}[keyof VideoAnswers];

export const VIDEO_QUESTIONS: readonly VideoQuestion[] = [
  { id: "shape", options: SCENE_SHAPES, proposed: "landscape" },
  { id: "split", options: ["sentence", "line"], proposed: "sentence" },
];

export const ANSWERS_KEY = "drawnosaurus:videoAnswers";
export const DRAFT_KEY = "drawnosaurus:videoScript";

/** The answers proposed: each question's own. */
export function proposedAnswers(): VideoAnswers {
  return Object.fromEntries(
    VIDEO_QUESTIONS.map((question) => [question.id, question.proposed]),
  ) as unknown as VideoAnswers;
}

/**
 * The answers this browser last gave, each kept only if it is still one of its question's
 * options. Anything unreadable is what is proposed.
 */
export function readAnswers(storage: Pick<Storage, "getItem"> | null | undefined): VideoAnswers {
  const answers: Record<string, string> = { ...proposedAnswers() };
  try {
    const kept: unknown = JSON.parse(storage?.getItem(ANSWERS_KEY) ?? "{}");
    if (typeof kept !== "object" || kept === null) return proposedAnswers();
    for (const question of VIDEO_QUESTIONS) {
      const answer = (kept as Record<string, unknown>)[question.id];
      if ((question.options as readonly unknown[]).includes(answer)) {
        answers[question.id] = answer as string;
      }
    }
  } catch {
    return proposedAnswers();
  }
  return answers as unknown as VideoAnswers;
}

/** A convenience, never a failure: a full or refused store changes nothing she sees. */
export function keepAnswers(
  storage: Pick<Storage, "setItem"> | null | undefined,
  answers: VideoAnswers,
): void {
  try {
    storage?.setItem(ANSWERS_KEY, JSON.stringify(answers));
  } catch {
    // Private mode, a full disk, a blocked store.
  }
}

/** The script she was writing when the dialog last closed, so a slip loses nothing. */
export function readDraft(storage: Pick<Storage, "getItem"> | null | undefined): string {
  try {
    return storage?.getItem(DRAFT_KEY) ?? "";
  } catch {
    return "";
  }
}

export function keepDraft(
  storage: Pick<Storage, "setItem" | "removeItem"> | null | undefined,
  script: string,
): void {
  try {
    if (script.trim() === "") storage?.removeItem(DRAFT_KEY);
    else storage?.setItem(DRAFT_KEY, script);
  } catch {
    // As above.
  }
}
