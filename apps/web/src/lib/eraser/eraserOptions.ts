/**
 * The eraser's options, as the web app holds them: what was chosen last time, and the
 * hand-off of a choice to the engine.
 *
 * The engine owns the eraser — what a size reaches, the ring that shows it, the clamp on
 * it, what each mode does to what a sweep touches (`engine/eraser.rs`, `engine/cut.rs`).
 * Nothing here computes any of that. A choice is passed to the
 * engine and the engine's answer is what gets shown and stored; with nothing stored the
 * engine is not told anything, so its default is the default and this file holds no copy
 * of it. `docs/reference/eraser.md`.
 */

import { ERASER_MODES, type EraserMode } from "@osionos/draw-engine/types";

const STORAGE_KEY = "drawnosaurus:eraser";

/** The part of the engine the eraser options talk to. */
export interface EraserEngine {
  /** Sets the size, a diameter in screen pixels, and returns what the engine kept. */
  setEraserSize(size: number): number;
  eraserSize(): number;
  /** Sets what a sweep does to what it touches, and returns the mode the engine kept. */
  setEraserMode(mode: EraserMode): EraserMode;
  eraserMode(): EraserMode;
}

/** What was stored for this browser. `null` is "nothing usable": the engine's default stands. */
export interface EraserPrefs {
  size: number | null;
  mode: EraserMode | null;
}

/** The options as the engine has them now — what the menu and the button show. */
export interface EraserState {
  size: number;
  mode: EraserMode;
}

/** The trail drawn behind a sweep (`eraserTrail.ts`), as wide as the eraser. */
export interface TrailSize {
  setSize(size: number): void;
}

const NOTHING_STORED: EraserPrefs = { size: null, mode: null };

function storedMode(mode: unknown): EraserMode | null {
  return ERASER_MODES.find((known) => known === mode) ?? null;
}

/**
 * The stored choice, per browser, each half on its own. A size that is not a positive
 * number, or a mode the engine does not list, is treated as not stored — it is never
 * handed to the engine. Whether a stored size is still in range is the engine's to say,
 * not this function's.
 */
export function readEraserPrefs(storage?: Pick<Storage, "getItem">): EraserPrefs {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (!raw) return NOTHING_STORED;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return NOTHING_STORED;
    const { size, mode } = parsed as { size?: unknown; mode?: unknown };
    return {
      size: typeof size === "number" && Number.isFinite(size) && size > 0 ? size : null,
      mode: storedMode(mode),
    };
  } catch {
    return NOTHING_STORED;
  }
}

/**
 * Stores one half of the choice and leaves the other as it is stored. The key is the
 * origin's, not the board's: with two boards open, each engine has its own size and mode,
 * and a board that wrote both would put back the half the other has changed since.
 */
export function persistEraserPrefs(
  storage: Pick<Storage, "getItem" | "setItem"> | undefined,
  change: Partial<EraserState>,
): void {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify({ ...readEraserPrefs(storage), ...change }));
  } catch {
    // Not persisting is survivable; the current page still honours the choice.
  }
}

/** What the engine has, with the trail made as wide. */
function settle(engine: EraserEngine, trail: TrailSize): EraserState {
  const size = engine.eraserSize();
  trail.setSize(size);
  return { size, mode: engine.eraserMode() };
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
  if (stored.mode !== null) engine.setEraserMode(stored.mode);
  return settle(engine, trail);
}

/** A size picked in the menu, or by a key: to the engine, and what the engine kept to the trail and the storage. */
export function pickEraserSize(
  engine: EraserEngine,
  size: number,
  trail: TrailSize,
  storage: Pick<Storage, "getItem" | "setItem"> | undefined,
): EraserState {
  engine.setEraserSize(size);
  const state = settle(engine, trail);
  persistEraserPrefs(storage, { size: state.size });
  return state;
}

/** A mode picked in the menu, or by a key: to the engine, and what the engine kept to the storage. */
export function pickEraserMode(
  engine: EraserEngine,
  mode: EraserMode,
  trail: TrailSize,
  storage: Pick<Storage, "getItem" | "setItem"> | undefined,
): EraserState {
  engine.setEraserMode(mode);
  const state = settle(engine, trail);
  persistEraserPrefs(storage, { mode: state.mode });
  return state;
}

/** The kind after `mode`, and round: what Shift+E takes. */
export function nextKind(mode: EraserMode): EraserMode {
  return ERASER_MODES[(ERASER_MODES.indexOf(mode) + 1) % ERASER_MODES.length] ?? mode;
}

/**
 * The size one step up or down the list from `size`, stopping at the ends. `size` may be
 * between two of them — a stored one the engine clamped — and the step is then to the
 * neighbour on that side.
 */
export function nextSize(size: number, up: boolean, sizes: readonly number[]): number {
  const beyond = sizes.filter((one) => (up ? one > size : one < size));
  if (beyond.length === 0) return size;
  return up ? Math.min(...beyond) : Math.max(...beyond);
}

/** What a size is called: its letter, or the number itself when it is none of the list. */
export function sizeName(size: number, sizes: readonly { label: string; value: number }[]): string {
  return sizes.find((one) => one.value === size)?.label ?? String(Math.round(size));
}
