import { MAX_TITLE_LENGTH } from "@drawnosaurus/contract";
import { wordsFor } from "./wordsFor.ts";

/**
 * Renaming a drawing from its header: what of the typed text is a name, and what is shown
 * while the store writes it (`docs/reference/architecture.md` › "A rename is not an edit of
 * the drawing"). The field is `DrawHeader.svelte`'s, the store `Board.svelte`'s.
 */

export const RENAME_WORDS = wordsFor(
  { refused: "The new name could not be saved. The drawing keeps the one it had." },
  { refused: "Le nouveau nom n'a pas pu être enregistré. Le dessin garde celui qu'il avait." },
);

/**
 * The name `typed` makes, or `null` when it makes none: spaces alone, or the name it has.
 *
 * Never longer than a store takes. The field is no longer than that either, so this cuts only
 * what reached it by another way, and never through the middle of a sign written in two units.
 */
export function nameFrom(typed: string, current: string): string | null {
  const name = typed
    .trim()
    .slice(0, MAX_TITLE_LENGTH)
    .replace(/[\uD800-\uDBFF]$/, "")
    .trim();
  return name === "" || name === current ? null : name;
}

/**
 * Shows a name at once and writes it, one at a time, in the order they were given. Resolves
 * with whether the store kept it. When it did not, the last name it did keep is shown again,
 * unless another has been given since.
 */
export function renamer({
  show,
  write,
}: {
  show: (title: string) => void;
  write: (title: string) => Promise<void>;
}): (title: string, current: string) => Promise<boolean> {
  let kept = "";
  let given = 0;
  let settled = 0;
  let before: Promise<unknown> = Promise.resolve();

  return (title, current) => {
    if (given === settled) kept = current;
    const mine = ++given;
    show(title);
    const written = before
      .then(() => write(title))
      .then(
        () => {
          kept = title;
          return true;
        },
        () => {
          if (mine === given) show(kept);
          return false;
        },
      )
      .finally(() => (settled += 1));
    before = written;
    return written;
  };
}
