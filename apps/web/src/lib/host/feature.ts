import { reloadWords } from "../draw-chrome/notices.ts";
import { isMissingFile, siteAnswer, theWindow, type Answer, type World } from "./startAgain.ts";

/**
 * A part of the app fetched when somebody asks for it: the AI link, the Mermaid parser, a
 * story. In a tab left open across a release its file is gone, and the site answers with
 * the page. The board is up, so nothing reloads by itself (`app.html` leaves a page that is
 * up alone): the next try asks again, and what is said meanwhile is `troubleWith`'s.
 */

/** The address in the browsers' sentences for a file that was missed, where they give one. */
const MISSED_AT = /(?:dynamically imported module: |for module script ')(https?:[^\s']+)/;

const missedAt = (error: unknown): string | undefined =>
  error instanceof Error ? MISSED_AT.exec(error.message)?.[1] : undefined;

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
 *   diagrams import it by its first address anyway. Once one such copy has come no other is
 *   asked for: each is evaluated, and stays as long as the page;
 * - one whose own imports were the ones missed.
 */
export function feature<M extends object>(
  load: () => Promise<M>,
  wanted: keyof M & string,
  at: (address: string) => Promise<object> = (address) => import(/* @vite-ignore */ address),
): () => Promise<M> {
  let kept: Promise<M> | null = null;
  let otherNames = false;

  async function ask(): Promise<M> {
    try {
      return await load();
    } catch (error) {
      const address = missedAt(error);
      if (address === undefined || otherNames) throw error;
      addresses += 1;
      const mark = `${address.includes("?") ? "&" : "?"}again=${addresses}`;
      const found = await at(address + mark).catch(() => null);
      if (found === null) throw error;
      if (!(wanted in found)) {
        otherNames = true;
        throw error;
      }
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
  /** A file of the app was missed while the site answers: a reload is what brings it. */
  missed: boolean;
  /** The label of the button that loads the page again; null where there is to be none. */
  reload: string | null;
}

/** The site has no such file: it says so, or it answers with its page (`startAgain.ts`). */
const isGone = ({ status, headers }: Answer): boolean =>
  status === 404 || /^text\/html\b/i.test(headers?.get("content-type") ?? "");

/**
 * What to say of a feature that did not come, or that failed. A missed file is said in the
 * browser's language, for it stops a person: as a new version when the site has the file no
 * more, and otherwise only that it did not load. A browser keeps the miss of a file that is
 * there, one a network dropped, and a reload cures it all the same.
 *
 * Anything else is said in the error's own words. The browsers have the same sentence for a
 * network that is gone, and a reload would then leave no page at all.
 *
 * `ours` is whether the page is the app's own to load again (`BoardHost.reload`). In somebody
 * else's (`mountBoard`) there is no button, and no word of an app they did not open.
 */
export async function troubleWith(
  error: unknown,
  ours: boolean,
  world: World | undefined = theWindow(),
): Promise<Trouble> {
  if (isMissingFile(error)) {
    const file = missedAt(error);
    const answer = await siteAnswer(world, file);
    if (answer !== null) {
      const words = reloadWords(world?.navigator?.language);
      const released = ours && file !== undefined && isGone(answer);
      return {
        said: released ? words.newVersion : words.notLoaded,
        missed: true,
        reload: ours ? words.button : null,
      };
    }
  }
  return {
    said: error instanceof Error ? error.message : String(error),
    missed: false,
    reload: null,
  };
}
