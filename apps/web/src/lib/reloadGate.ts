import { FORMAT } from "@drawnosaurus/contract";

/**
 * Whether this tab is older than the app the site serves now.
 *
 * An older build strips the fields it does not know from every element it opens, and its
 * next save writes the element back without them: a tab left open on one computer undoes
 * the work of a newer one on another. So a build has a number (`FORMAT`), the built site
 * serves its own beside the app (`format.json`, `vite.config.ts`), and a tab asks for it
 * when the person comes back to it and every five minutes it is in front of them.
 *
 * A tab that is behind stays so until it is reloaded: nothing it learns later makes its
 * code newer. It is told by any of three, whichever comes first — the site, someone in the
 * live room on a newer build (`realtimeClient.ts`), or the API refusing its save. What
 * stopping means is the board's (`board/Board.svelte`).
 */

/** How often a tab in front of someone asks, when nothing else makes it ask. */
export const ASK_EVERY_MS = 5 * 60_000;

/** An answer slower than this is none: a request hung on a dead network holds nothing up. */
const ANSWER_WITHIN_MS = 10_000;

/**
 * The number the site serves, or null for no answer: the network is down, or the site has
 * no such file — one from before there was a number answers with its page and a 200.
 */
export async function siteFormat(
  url: string,
  get: typeof fetch = (input, init) => fetch(input, init),
): Promise<number | null> {
  const giveUp = new AbortController();
  const timer = setTimeout(() => giveUp.abort(), ANSWER_WITHIN_MS);
  try {
    // Never from the browser's cache, which is what an old tab has an old answer in.
    const response = await get(url, { cache: "no-store", signal: giveUp.signal });
    if (!response.ok) return null;
    const body = (await response.json()) as { format?: unknown } | null;
    const format = body?.format;
    return typeof format === "number" && Number.isInteger(format) ? format : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Where a tab remembers, across the reload, which build Reload was pressed on. */
const RELOADED_KEY = "hydrawn:reloaded-at";

/** The tab's own storage, which may be blocked: then a reload is simply not remembered. */
export function tabStorage(): Storage | null {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
}

/** Reload is being pressed, on the build that writes `own`. */
export function noteReload(storage: Storage | null = tabStorage(), own = FORMAT): void {
  try {
    storage?.setItem(RELOADED_KEY, String(own));
  } catch {
    // Full: as if blocked.
  }
}

/**
 * Whether Reload was already pressed in this tab on this very build: the page that came
 * back is the old one again, as while a release is still spreading. Asking for another
 * reload in the same words would read as a button that does nothing.
 */
export function reloadedInVain(storage: Storage | null = tabStorage(), own = FORMAT): boolean {
  try {
    return storage?.getItem(RELOADED_KEY) === String(own);
  } catch {
    return false;
  }
}

export interface ReloadGateOptions {
  /** Asks the site: `siteFormat`, bound to where the file is served. */
  ask: () => Promise<number | null>;
  /** This build's number. */
  own?: number;
}

/** The events and the timer the gate asks on; the browser's, or a test's. */
export interface GatePage {
  window: Pick<EventTarget, "addEventListener" | "removeEventListener">;
  document: Pick<Document, "addEventListener" | "removeEventListener" | "visibilityState">;
}

export class ReloadGate {
  private readonly ask: () => Promise<number | null>;
  private readonly own: number;
  private stopped = false;
  private asking: Promise<void> | null = null;
  private listeners: (() => void)[] = [];

  constructor({ ask, own = FORMAT }: ReloadGateOptions) {
    this.ask = ask;
    this.own = own;
  }

  /** Whether this tab is known to be behind. Never goes back to false. */
  get behind(): boolean {
    return this.stopped;
  }

  /** Someone with a right to know says this tab is behind: a newer peer, or the API. */
  close(): void {
    if (this.stopped) return;
    this.stopped = true;
    for (const listener of this.listeners) listener();
  }

  /** Asks the site now, or joins the question already asked. */
  check(): Promise<void> {
    if (this.stopped) return Promise.resolve();
    this.asking ??= this.ask()
      .then((site) => {
        if (site !== null && site > this.own) this.close();
      })
      .finally(() => {
        this.asking = null;
      });
    return this.asking;
  }

  /** Called once, when the tab is found to be behind — at once if it already is. */
  onBehind(callback: () => void): () => void {
    this.listeners.push(callback);
    if (this.stopped) callback();
    return () => {
      this.listeners = this.listeners.filter((listener) => listener !== callback);
    };
  }

  /**
   * Asks whenever the person comes back to the page, whenever the network does — a tablet
   * woken asks before its Wi-Fi is up — and every `ASK_EVERY_MS`. A page nobody can see
   * asks nothing: it is asked for as it is shown again, before anything can be done in it.
   */
  watch({ window, document }: GatePage): () => void {
    const look = (): void => {
      if (document.visibilityState !== "hidden") void this.check();
    };
    const timer = setInterval(look, ASK_EVERY_MS);
    window.addEventListener("focus", look);
    window.addEventListener("online", look);
    document.addEventListener("visibilitychange", look);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", look);
      window.removeEventListener("online", look);
      document.removeEventListener("visibilitychange", look);
    };
  }
}
