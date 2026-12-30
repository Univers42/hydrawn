import { reloadWords } from "../draw-chrome/notices.ts";
import { isMissingFile, siteAnswers, theWindow, type World } from "./startAgain.ts";

/**
 * A part of the app fetched when somebody asks for it: the AI link, the Mermaid parser, a
 * story. In a tab left open across a release its file is gone, and the site answers with
 * the page. The board is up, so nothing reloads by itself (`app.html` leaves a page that is
 * up alone): the next try asks again, and what is said meanwhile is `troubleWith`'s.
 */

/** Chromium's and WebKit's sentences for a miss, which those two keep, and its address. */
const KEPT_AT =
  /(?:^Failed to fetch dynamically imported module: |for module script ')(https?:[^\s']+)/;

let addresses = 0;

/**
 * `load`, kept once it has answered and asked for again when it failed.
 *
 * Asking again is not enough: Chromium answers a second `import()` of an address with the
 * miss it kept of the first, as long as the page lives, and WebKit does for a file that was
 * fetched ahead, as the built app's are. So the file is asked for once more under an address
 * of its own, and taken when it has `wanted` in it. What that cannot get back, and only a
 * reload does:
 *
 * - a file the bundler gave other names to — the built Mermaid parser is one, and its
 *   diagrams import it by its first address anyway;
 * - one whose own imports were the ones missed.
 */
export function feature<M extends object>(
  load: () => Promise<M>,
  wanted: keyof M & string,
  at: (address: string) => Promise<object> = (address) => import(/* @vite-ignore */ address),
): () => Promise<M> {
  let kept: Promise<M> | null = null;

  async function ask(): Promise<M> {
    try {
      return await load();
    } catch (error) {
      const address = error instanceof Error ? KEPT_AT.exec(error.message)?.[1] : undefined;
      if (address === undefined) throw error;
      addresses += 1;
      const mark = `${address.includes("?") ? "&" : "?"}again=${addresses}`;
      const found = await at(address + mark).catch(() => null);
      if (found === null || !(wanted in found)) throw error;
      return found as M;
    }
  }

  return () => {
    kept ??= ask().catch((error: unknown) => {
      kept = null;
      throw error;
    });
    return kept;
  };
}

/** What is said where the person pressed, and the button beside it, when there is one. */
export interface Trouble {
  said: string;
  /** The label of the button that loads the page again; null when a reload is no cure. */
  reload: string | null;
}

/**
 * What to say of a feature that did not come, or that failed. A file that is gone while the
 * site answers is a new version, and that is said in the browser's language, for it stops a
 * person. Anything else is said in the error's own words: the browsers have the same
 * sentence for a network that is gone, and a reload would then leave no page at all.
 */
export async function troubleWith(
  error: unknown,
  world: World | undefined = theWindow(),
): Promise<Trouble> {
  if (isMissingFile(error) && (await siteAnswers(world))) {
    const words = reloadWords(world?.navigator?.language);
    return { said: words.newVersion, reload: words.button };
  }
  return { said: error instanceof Error ? error.message : String(error), reload: null };
}
