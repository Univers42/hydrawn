import type { DrawEngine } from "@osionos/draw-engine/engine";
import { randomId } from "../randomId.ts";
import { idbLibraryStore, type LibraryStore } from "./libraryStore.ts";
import { LibrarySession, type LibraryState } from "./session.ts";

/**
 * The library over the real browser and the real engine. The one place they are named, so
 * `session.ts` stays testable in node — this file is only the plugs, as
 * `recording/boardRecording.ts` is.
 */

/** What the Library section draws and does. */
export interface LibraryHost {
  state: LibraryState;
  /** Something is selected: the tile with a plus is there. */
  canAdd: boolean;
  onAdd: () => void;
  onInsert: (id: string) => void;
  onChoose: (id: string, range: boolean) => void;
  onLetGo: () => void;
  /** The chosen items, or all of them with none chosen, are to go: asked first. */
  onRemove: () => void;
  /** The section is on screen and unfolded, or not any more. */
  onShown: (shown: boolean) => void;
  /** Reads the library again, after it could not be. */
  onRetry: () => void;
}

/** The one store a page has. */
let shared: LibraryStore | null = null;

export function libraryStore(): LibraryStore {
  shared ??= idbLibraryStore(globalThis.indexedDB);
  return shared;
}

/** Between two asks for a picture that is still being decoded. */
const PAUSE_MS = 50;

export function browserLibrarySession(options: {
  store: LibraryStore;
  engine: () => DrawEngine | null;
  /** Runs what changes the drawing, as the panel's own rows do. */
  run: (action: (engine: DrawEngine) => void) => void;
  /** The middle of the board, on the drawing. */
  centre: (engine: DrawEngine) => { x: number; y: number };
  busy: () => boolean;
  say: (text: string) => void;
  onChange: (state: LibraryState) => void;
}): LibrarySession {
  const { engine } = options;
  return new LibrarySession({
    store: options.store,
    take: () => engine()?.selectionItem() ?? null,
    selected: () => engine()?.getSelection().join() ?? "",
    letGo: () => options.run((board) => board.clearSelection()),
    place: (items) => {
      let placed = false;
      options.run((board) => {
        placed = board.insertItems(items, options.centre(board));
      });
      return placed;
    },
    picture: (item) => engine()?.itemThumbnail(item) ?? null,
    busy: options.busy,
    pause: () => new Promise((done) => setTimeout(done, PAUSE_MS)),
    // Asked for, never waited for: a browser that refuses keeps the library as it keeps
    // everything else here, until it needs the room.
    persist: () => void navigator.storage?.persist?.().catch(() => false),
    now: () => Date.now(),
    newId: () => randomId(),
    say: options.say,
    onChange: options.onChange,
  });
}
