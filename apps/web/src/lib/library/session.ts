import type { SelectionItem } from "@osionos/draw-engine/types";
import { SlugDbError } from "../idb/slugDb.ts";
import type { LibraryEntry, LibraryStore } from "./libraryStore.ts";
import { LIBRARY_WORDS } from "./words.ts";

/**
 * The library as one board has it open: what its section shows, and the only thing that
 * touches the store and the engine on its behalf.
 *
 * A plain class that reports through one callback, like `recording/session.ts`, so the
 * component is a view and every path — a full disk, an item nothing can read, a show that
 * starts half way — is a unit test. What an item is made of, where it lands and what its
 * picture looks like are the engine's; this never reads one.
 */

export interface LibraryTile extends LibraryEntry {
  /** Nothing could be read in it: it says so, and inserts nothing. */
  unreadable: boolean;
}

export interface LibraryState {
  /** `failed`: the library could not be read, and `reason` says why. */
  status: "loading" | "ready" | "failed";
  /** The newest first. */
  items: readonly LibraryTile[];
  reason: string | null;
}

export const LIBRARY_UNREAD: LibraryState = { status: "loading", items: [], reason: null };

export interface LibraryDeps {
  store: LibraryStore;
  /** The selection as an item (`DrawEngine.selectionItem`). */
  take: () => SelectionItem | null;
  /** What is selected, to tell whether it still is after a wait. */
  selected: () => string;
  /** Lets go of the selection. */
  letGo: () => void;
  /** Puts an item on the board; false, and nothing done, when it cannot be read. */
  place: (item: string) => boolean;
  /** An item's picture (`DrawEngine.itemThumbnail`): `null` is "not yet, ask again". */
  picture: (item: string) => Promise<Blob | null> | null | "unreadable";
  /** Whether a show runs, a film is made or the board recorded: nothing is pictured then. */
  busy: () => boolean;
  /** A moment, before asking again for a picture that was not ready. */
  pause: () => Promise<void>;
  /** Asks the browser to keep this site's data for good. */
  persist: () => void;
  now: () => number;
  newId: () => string;
  /** A sentence for her, over the board. */
  say: (text: string) => void;
  onChange: (state: LibraryState) => void;
}

/** How often a picture is asked for again: with `pause`, some three seconds. */
const TRIES = 60;

export class LibrarySession {
  private state = LIBRARY_UNREAD;
  /** What was found out about an item since the page opened, and is not in its row. */
  private readonly pictures = new Map<string, Blob>();
  private readonly unreadable = new Set<string>();
  /** Asked for in vain: not asked for again at every look. */
  private readonly pictureless = new Set<string>();
  private shown = false;
  private picturing = false;
  private asked = false;
  private ended = false;

  constructor(private readonly deps: LibraryDeps) {}

  get current(): LibraryState {
    return this.state;
  }

  private set(patch: Partial<LibraryState>): void {
    if (this.ended) return;
    this.state = { ...this.state, ...patch };
    this.deps.onChange(this.state);
  }

  private tile({ id, created, picture }: LibraryEntry): LibraryTile {
    return {
      id,
      created,
      picture: picture ?? this.pictures.get(id) ?? null,
      unreadable: this.unreadable.has(id),
    };
  }

  /** The tiles again, after something was found out about one. */
  private retile(): void {
    this.set({ items: this.state.items.map((item) => this.tile(item)) });
  }

  /** The section came on screen, or left it. Nothing is read before it first does. */
  async setShown(shown: boolean): Promise<void> {
    this.shown = shown;
    if (shown) await this.refresh();
  }

  /** The tab is looked at again: another one may have changed the library meanwhile. */
  async lookedAt(): Promise<void> {
    if (this.shown) await this.refresh();
  }

  /** What the store has now, read again. */
  async refresh(): Promise<void> {
    try {
      const entries = await this.deps.store.list();
      this.set({
        status: "ready",
        items: entries.map((entry) => this.tile(entry)),
        reason: null,
      });
    } catch (error) {
      this.set({ status: "failed", reason: this.whyUnread(error) });
      return;
    }
    await this.pictureTheRest();
  }

  /**
   * Adds the selection, and says so. False, with the reason said, when it was not: an item
   * the browser did not keep is never shown as added.
   *
   * `letGo`: the tile with a plus lets go of what it added
   * (`LibraryMenu.tsx@1118751f:327-333`), and the menu keeps it selected. Only of that:
   * what she selected while the picture was made is left alone.
   */
  async add({ letGo = false } = {}): Promise<boolean> {
    const taken = this.deps.take();
    const selected = this.deps.selected();
    if (!taken || "refused" in taken) {
      this.deps.say(taken ? LIBRARY_WORDS.embed : LIBRARY_WORDS.nothing);
      return false;
    }
    const picture = await this.pictureOf(taken.item);
    const entry: LibraryEntry = {
      id: this.deps.newId(),
      // After the newest there is, whatever the clock says: the last one added is first.
      created: Math.max(this.deps.now(), (this.state.items[0]?.created ?? 0) + 1),
      picture: picture instanceof Blob ? picture : null,
    };
    try {
      await this.deps.store.add({ ...entry, item: taken.item });
    } catch (error) {
      if (!this.ended) this.deps.say(this.whyNotKept(error));
      return false;
    }
    if (this.ended) return true;
    if (!this.asked) {
      this.asked = true;
      this.deps.persist();
    }
    // Before the first reading there is no list to be first in: the reading will have it.
    if (this.state.status === "ready") {
      this.set({ items: [this.tile(entry), ...this.state.items] });
    }
    this.deps.say(LIBRARY_WORDS.added);
    if (letGo && this.deps.selected() === selected) this.deps.letGo();
    if (this.state.status === "failed" && this.shown) await this.refresh();
    return true;
  }

  /** Puts an item on the board. False, with the reason said and nothing changed, when not. */
  async insert(id: string): Promise<boolean> {
    let item: string | null;
    try {
      item = await this.deps.store.item(id);
    } catch (error) {
      if (!this.ended) this.deps.say(this.whyUnread(error));
      return false;
    }
    if (this.ended) return false;
    if (item !== null && this.deps.place(item)) return true;
    await this.refresh();
    if (this.ended) return false;
    if (!this.state.items.some((each) => each.id === id)) {
      this.deps.say(LIBRARY_WORDS.gone);
      return false;
    }
    this.unreadable.add(id);
    this.retile();
    this.deps.say(LIBRARY_WORDS.cannotInsert);
    return false;
  }

  /** The show, the film or the recording is over: the pictures that waited for it. */
  async free(): Promise<void> {
    if (this.shown) await this.pictureTheRest();
  }

  /** The board is left: nothing more is said or shown. */
  end(): void {
    this.ended = true;
    this.shown = false;
  }

  /** An item's picture, or why there is none: not to be read, or none to be had now. */
  private async pictureOf(item: string): Promise<Blob | "unreadable" | "busy" | null> {
    for (let tries = 0; tries < TRIES; tries++) {
      if (this.ended || this.deps.busy()) return "busy";
      const picture = this.deps.picture(item);
      if (picture === "unreadable") return picture;
      if (picture) return picture.catch(() => null);
      await this.deps.pause();
    }
    return null;
  }

  /**
   * Pictures of the items that were kept without one, one after the other, while they are
   * looked at. In memory only: a picture written back could put back an item that another
   * tab has removed.
   */
  private async pictureTheRest(): Promise<void> {
    if (this.picturing) return;
    this.picturing = true;
    try {
      for (;;) {
        const next = this.state.items.find(
          ({ id, picture, unreadable }) => !picture && !unreadable && !this.pictureless.has(id),
        );
        if (!next || !this.shown || this.deps.busy()) return;
        const picture = await this.deps.store.item(next.id).then(
          (item) => (item === null ? "unreadable" : this.pictureOf(item)),
          // The store's trouble, and not the item's.
          () => null,
        );
        if (picture === "busy") return;
        if (picture === "unreadable") this.unreadable.add(next.id);
        else if (picture) this.pictures.set(next.id, picture);
        else this.pictureless.add(next.id);
        this.retile();
      }
    } finally {
      this.picturing = false;
    }
  }

  private whyUnread(error: unknown): string {
    return error instanceof SlugDbError && error.reason === "unavailable"
      ? LIBRARY_WORDS.unavailable
      : LIBRARY_WORDS.notRead;
  }

  private whyNotKept(error: unknown): string {
    const reason = error instanceof SlugDbError ? error.reason : "failed";
    return reason === "failed" ? LIBRARY_WORDS.notKept : LIBRARY_WORDS[reason];
  }
}
