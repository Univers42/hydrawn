import { createContext } from "svelte";
import type { BoardStore } from "../store/types.ts";

/**
 * What the board's chrome reaches without a prop chain through `DrawSurface`: the store the
 * board was opened from, how the host opens another board, and where its gallery is. Set once by `Board.svelte`.
 */
export interface BoardHost {
  store: BoardStore;
  /** Unset when the host cannot navigate (`mountBoard`): a template is drawn in place. */
  openBoard: ((slug: string) => Promise<void>) | undefined;
  /** Where "My drawings" goes; unset when the host has no gallery, and the item is not shown. */
  galleryHref: string | undefined;
  /**
   * Where the project behind the app lives, shown as a small GitHub mark in a corner
   * (`GitHubLink.svelte`). Unset in someone else's page (`mountBoard`): their app is not ours
   * to advertise in.
   */
  projectHref: string | undefined;
  /**
   * Where the guide an AI reads is served (`static/ai-guide.md`), for the prompt
   * "Draw with your AI…" hands out. Unset in someone else's page: the prompt carries the
   * whole format, and simply names no link.
   */
  aiGuideHref: string | undefined;
  /**
   * The folder the templates' pictures are served from (`static/templates`). Unset in someone
   * else's page, which has none of them: a template is shown in words, and none is asked for.
   */
  templatePicturesHref: string | undefined;
  /**
   * Loads the page again once what was done last is saved: for the Reload offered where a
   * part of the app did not load (`host/feature.ts`). False when the site does not answer:
   * nothing was stopped, and the page is as it was. Unset in someone else's page: it has
   * work of its own on it, which the board cannot hold a reload for.
   */
  reload: (() => Promise<boolean>) | undefined;
}

export const [getBoardHost, setBoardHost] = createContext<BoardHost>();
