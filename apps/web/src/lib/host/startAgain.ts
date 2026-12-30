import { errorWords } from "./errorWords.ts";

/**
 * A file of the app that could not be loaded, as each browser says it.
 *
 * For a few seconds after a release the site can serve a page before the files it names,
 * and a tab left open across one names files that are gone. Either way the site answers
 * with the page itself: the browser is handed HTML where it asked for a module. SvelteKit
 * catches that for the file of a page and shows "500 Internal Error", which nothing looks
 * at again. `app.html` knows how to look again, and how to stop.
 *
 * The sentences are the browsers' own, and Vite's for a stylesheet (`startAgain.test.ts`).
 * The bare word "module" is not enough: it is in an address somebody typed (`Not found:
 * /modules/42`) and in what a browser says of a fault of ours ("The requested module …
 * doesn't provide an export named"). A browser that words a missing file another way gets
 * the error page, with its button. `app.html` reads its own misses by the same pattern.
 */
export const MISSING_FILE = /dynamically imported module|module script|Unable to preload CSS/i;

export function isMissingFile(error: unknown): boolean {
  const said = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  return MISSING_FILE.test(said);
}

/** What the page needs of the window: `app.html`'s lines, and whether there is a network. */
export interface World {
  /**
   * Loads the page again a few times, saying so, and gives the sentence it shows. Without
   * `anyway` it does that only while nothing of the app is on the page.
   */
  hydrawnStartAgain?: (anyway: boolean) => string;
  /** Asks for the page's files afresh, then loads the page again. */
  hydrawnReload?: () => void;
  navigator?: { onLine?: boolean; language?: string };
  location?: { href: string; reload?: () => void };
  fetch?: (address: string, how: { method: string; cache: "no-store" }) => Promise<Answer>;
}

/** As much of a `Response` as is read here. */
export interface Answer {
  status?: number;
  headers?: { get: (name: string) => string | null };
}

/** An answer slower than this is none: a request on a dead network can hang for minutes. */
const ANSWERS_WITHIN_MS = 10_000;

/** What a page threw while it loaded, as SvelteKit hands it to `handleError`. */
export interface Thrown {
  error: unknown;
  status: number;
  /**
   * The page is on its way to another one: a link was followed. A link the pointer only
   * rests on is fetched ahead and reported the same way, and nobody asked for that page.
   */
  going: boolean;
}

/** The window, or nothing where there is none. */
export const theWindow = (): World | undefined =>
  typeof window === "undefined" ? undefined : window;

/**
 * What the site answers for `address`, the page that is up when none is given; null for no
 * answer. The browser's word for that is not enough: a Wi-Fi with nothing behind it is
 * "online".
 */
export async function siteAnswer(
  world: World | undefined,
  address = world?.location?.href,
): Promise<Answer | null> {
  if (world?.navigator?.onLine === false) return null;
  if (!world?.fetch || address === undefined) return {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ANSWERS_WITHIN_MS);
  });
  try {
    return await Promise.race([world.fetch(address, { method: "HEAD", cache: "no-store" }), late]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Whether the site answers for the page that is up. */
export async function siteAnswers(world: World | undefined): Promise<boolean> {
  return (await siteAnswer(world)) !== null;
}

/**
 * The Reload offered where a file was missed. A plain one is not enough in WebKit, which
 * hands back the page it was given in the file's place (`app.html`).
 */
export function reloadAfresh(world: World | undefined = theWindow()): void {
  if (world?.hydrawnReload) world.hydrawnReload();
  else world?.location?.reload?.();
}

/**
 * The same, and false when the site does not answer: the page is then left as it is, because
 * a reload would put the browser's own "you are offline" in its place.
 */
export async function reloadIfAnswered(world: World | undefined = theWindow()): Promise<boolean> {
  if (!(await siteAnswers(world))) return false;
  reloadAfresh(world);
  return true;
}

/**
 * Has the page looked for again when what was thrown is a file that was not there: the
 * sentence shown meanwhile, or `null` when it is another error, when there is nothing to
 * look with, or when looking again would lose more than it finds:
 *
 * - an address that is no page is a 404 whatever its words;
 * - with no network a reload swaps the page for the browser's own "you are offline", so a
 *   page that is up asks the site for itself first (`siteAnswers`), and stays when that
 *   fails too;
 * - a page that is up and was not asked to go anywhere stays.
 */
export async function startAgainIfMissing(
  { error, status, going }: Thrown,
  world: World | undefined = theWindow(),
): Promise<string | null> {
  if (status === 404 || !isMissingFile(error)) return null;
  if (world?.navigator?.onLine === false) return null;
  if (going && !(await siteAnswers(world))) return null;
  return world?.hydrawnStartAgain?.(going) || null;
}

/**
 * The message of what a page threw (`hooks.client.ts`): the sentence shown while the page
 * looks again, or that it could not open — and then the error is logged, as SvelteKit's own
 * hook would have.
 */
export async function saidOf(
  thrown: Thrown,
  world: World | undefined = theWindow(),
  log: (error: unknown) => void = console.error,
): Promise<{ message: string }> {
  const arriving = await startAgainIfMissing(thrown, world);
  if (arriving === null) log(thrown.error);
  return { message: arriving ?? errorWords(world?.navigator?.language).couldNotOpen };
}
