import { maxZoom, minZoom } from "@osionos/draw-engine/cameraMath";
import { setCameraExact, type CameraLike, type CameraSetter } from "./camera.ts";

/**
 * The view of a drawing, kept in this browser so that it is found as it was left
 * (`docs/reference/camera.md` › "The view is kept, in this browser"): the oracle's `scrollX`,
 * `scrollY` and `zoom`, kept in the browser and nowhere else
 * (`appState.ts@1118751f:250-251`, `:274`).
 *
 * The numbers are the engine's, and go back to it as they came: nothing here works one out.
 */

const KEY = "drawnosaurus:view:";

/** The oracle's wait after the last change (`excalidraw-app/app_constants.ts@1118751f:2`). */
export const KEEP_AFTER_MS = 300;

type Kept = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** What is stored, as it is written: two views alike are one text. */
const written = ({ x, y, scale }: CameraLike): string => JSON.stringify({ x, y, scale });

/** The view `slug` was left in, or null: none kept, or nothing the engine could be given. */
export function readKeptView(
  storage: Pick<Kept, "getItem"> | undefined,
  slug: string,
): CameraLike | null {
  try {
    const kept = JSON.parse(storage?.getItem(KEY + slug) ?? "null") as Partial<CameraLike> | null;
    const { x, y, scale } = kept ?? {};
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(scale)) return null;
    if (scale! < minZoom() || scale! > maxZoom()) return null;
    return { x: x!, y: y!, scale: scale! };
  } catch {
    return null;
  }
}

/** For a deleted drawing. */
export function forgetKeptView(storage: Pick<Kept, "removeItem"> | undefined, slug: string): void {
  try {
    storage?.removeItem(KEY + slug);
  } catch {
    // Storage that refuses: a few figures of a drawing that is gone, which nothing reads.
  }
}

export interface ViewKeeperOptions {
  slug: string;
  storage: Kept | undefined;
  /**
   * Where her view is on its way to, asked as it is written: an eased move is kept as its end.
   * Null when the camera is not hers now, and the last she had is kept.
   */
  heading: () => CameraLike | null;
}

/**
 * Keeps one drawing's view. Written once she has stopped moving, and never while she moves: a
 * pan is a camera a frame, and a write a frame would be a stall a frame.
 */
export class ViewKeeper {
  readonly #options: ViewKeeperOptions;
  #moved: CameraLike | null = null;
  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor(options: ViewKeeperOptions) {
    this.#options = options;
  }

  /** Puts the view that was kept back, exactly. Not moved when there is none. */
  restore(engine: CameraSetter): void {
    const { storage, slug } = this.#options;
    const kept = readKeptView(storage, slug);
    if (kept) setCameraExact(engine, kept);
  }

  /** The camera moved, and it was hers. */
  moved(camera: CameraLike): void {
    this.#moved = camera;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.write(), KEEP_AFTER_MS);
  }

  /**
   * Writes what is still to be written: the page is being hidden, or goes. Or a show takes the
   * camera, and `hers` is the view it gives back after.
   */
  write(hers: CameraLike | null = null): void {
    if (this.#moved) this.#keep(hers ?? this.#options.heading() ?? this.#moved);
  }

  /** The board is going, and its engine has gone: what was last heard of it is kept. */
  leave(): void {
    if (this.#moved) this.#keep(this.#moved);
  }

  #keep(view: CameraLike): void {
    clearTimeout(this.#timer);
    this.#moved = null;
    const { storage, slug } = this.#options;
    const text = written(view);
    try {
      if (storage?.getItem(KEY + slug) !== text) storage?.setItem(KEY + slug, text);
    } catch {
      // A private window, a full quota: the drawing opens on its first look next time.
    }
  }
}
