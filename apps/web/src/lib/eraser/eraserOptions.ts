/**
 * The eraser's options, as the web app holds them: what was chosen last time, and the
 * hand-off of a choice to the engine.
 *
 * The engine owns the eraser — what a size reaches, the ring that shows it, the clamp on
 * it (`engine/eraser.rs`). Nothing here computes any of that. A choice is passed to the
 * engine and the engine's answer is what gets shown and stored; with nothing stored the
 * engine is not told anything, so its default is the default and this file holds no copy
 * of it. `docs/reference/eraser.md`.
 */

const STORAGE_KEY = "drawnosaurus:eraser";

/** The part of the engine the eraser options talk to. */
export interface EraserEngine {
  /** Sets the size, a diameter in screen pixels, and returns what the engine kept. */
  setEraserSize(size: number): number;
  eraserSize(): number;
}

/** What was stored for this browser. `null` is "nothing usable": the engine's default stands. */
export interface EraserPrefs {
  size: number | null;
}

/** The options as the engine has them now — what the panel shows. */
export interface EraserState {
  size: number;
}

/** The trail drawn behind a sweep (`eraserTrail.ts`), as wide as the eraser. */
export interface TrailSize {
  setSize(size: number): void;
}

const NOTHING_STORED: EraserPrefs = { size: null };

/**
 * The stored choice, per browser. Anything that is not a positive number is treated as
 * nothing stored — it is never handed to the engine. Whether a stored size is still in
 * range is the engine's to say, not this function's.
 */
export function readEraserPrefs(storage?: Pick<Storage, "getItem">): EraserPrefs {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (!raw) return NOTHING_STORED;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return NOTHING_STORED;
    const size = (parsed as { size?: unknown }).size;
    return { size: typeof size === "number" && Number.isFinite(size) && size > 0 ? size : null };
  } catch {
    return NOTHING_STORED;
  }
}

export function persistEraserPrefs(
  storage: Pick<Storage, "setItem"> | undefined,
  state: EraserState,
): void {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify({ size: state.size }));
  } catch {
    // Not persisting is survivable; the current page still honours the choice.
  }
}

/** What the engine has, with the trail made as wide. */
function settle(engine: EraserEngine, trail: TrailSize): EraserState {
  const size = engine.eraserSize();
  trail.setSize(size);
  return { size };
}

/**
 * Hands the stored choice to a fresh engine. Only what was stored: a setter called with a
 * default of our own would be a second copy of the engine's.
 */
export function bootEraser(
  engine: EraserEngine,
  stored: EraserPrefs,
  trail: TrailSize,
): EraserState {
  if (stored.size !== null) engine.setEraserSize(stored.size);
  return settle(engine, trail);
}

/** A size picked in the panel: to the engine, and what the engine kept to the trail and the storage. */
export function pickEraserSize(
  engine: EraserEngine,
  size: number,
  trail: TrailSize,
  storage: Pick<Storage, "setItem"> | undefined,
): EraserState {
  engine.setEraserSize(size);
  const state = settle(engine, trail);
  persistEraserPrefs(storage, state);
  return state;
}

/**
 * Whether the eraser's options are on screen: while the eraser is the tool, and held
 * still during a gesture — as the style panel is. The pen's eraser end makes the eraser
 * the tool for one stroke and hands the tool back at the release
 * (`engine/src/host/pointerInput.ts`); a panel flashing in under the pen for the length
 * of that stroke would be noise.
 */
export function eraserPanelVisible(state: {
  tool: string;
  dragging: boolean;
  previous: boolean;
  presenting: boolean;
}): boolean {
  if (state.presenting) return false;
  if (state.dragging) return state.previous;
  return state.tool === "eraser";
}
