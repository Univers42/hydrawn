/**
 * What a tool may ask of the board: a handful of the engine's own calls, and nothing that
 * computes. Every position, size and bound a tool reports or sets comes out of one of
 * these — the engine's camera, layout and export — so the tools are wiring, and a fake of
 * this interface is all a test of them needs.
 */
import type { DrawElementDto } from "@drawnosaurus/contract";

/** What the engine did with each id an edit named, in the order given. */
export interface EngineEdits {
  edited: string[];
  deleted: string[];
  /** Left as they were: not there, locked, held by someone else, or asked the impossible. */
  skipped: string[];
}

export interface AiBoard {
  /** The scene as `.osidraw` JSON (`DrawEngine.exportJson`). */
  exportJson(): string;
  getSelection(): string[];
  /**
   * Places a scene centred on a board point, texts laid out and arrow ends attached, as
   * one undo step; what it placed is then the selection (`DrawEngine.insertJson`).
   */
  insertJson(json: string, at: { x: number; y: number }): boolean;
  /**
   * `insertJson`, each frame at the step of the show it came with; what had that step moves
   * on by one (`DrawEngine.insertScenes`).
   */
  insertScenes(json: string, at: { x: number; y: number }): boolean;
  /**
   * Places a scene exactly where its coordinates say, attached to what is already on the
   * board, as one undo step, the selection left alone. The id each element was given,
   * paired with the one it came with; null when nothing was placed
   * (`DrawEngine.insertPlaced`).
   */
  insertPlaced(json: string): [authored: string, given: string][] | null;
  /**
   * Edits by id — moves, restyles, rewrites, deletes — as one undo step, the selection
   * left alone. Null while the person is in the middle of something
   * (`DrawEngine.editElements`).
   */
  editElements(json: string): EngineEdits | null;
  /** A point of the canvas, in screen pixels, as a point of the board. */
  screenToWorld(sx: number, sy: number): { x: number; y: number };
  /** The canvas's size on screen. */
  viewSize(): { width: number; height: number };
  /**
   * Whether the person is in the middle of something: a text open, a gesture in hand, a
   * video being made of the board — which has the camera a tool places by and brings its
   * work into view with.
   */
  busy(): boolean;
  /** The whole scene as a PNG at `scale`; null when there is nothing to draw. */
  exportPng(scale: number): Promise<Blob | null>;
  /** Brings the selection into view, zoomed out to hold it if it has to be. */
  reveal(): void;
  /**
   * A Mermaid definition as elements; throws with Mermaid's own message when it is wrong, and
   * with the browser's when the converter's file was missed (`host/startAgain.ts`).
   */
  mermaidToElements(code: string): Promise<DrawElementDto[]>;
}

/** As much of the engine as the tools use. `DrawEngine` is one; so is a test's fake. */
export interface BoardEngine {
  exportJson(): string;
  getSelection(): string[];
  insertJson(json: string, at?: { x: number; y: number }): boolean;
  insertScenes(json: string, at?: { x: number; y: number }): boolean;
  insertPlaced(json: string): [string, string][] | null;
  editElements(json: string): EngineEdits | null;
  screenToWorld(sx: number, sy: number): { x: number; y: number };
  exportPng(options?: { scale?: number }): Promise<Blob | null>;
  zoomToFitSelectionInViewport(): void;
  /** The text open in the editor, or null. */
  textEditLayout(): unknown;
  /** What the gesture in progress is changing; empty between gestures. */
  gestureElements(): readonly unknown[];
}

export interface BoardDeps {
  /** The engine, once it is up. */
  engine(): BoardEngine | null;
  viewSize(): { width: number; height: number };
  /** A pointer gesture in flight that the engine may not have turned into one yet. */
  gesturing(): boolean;
  /** A video is being made, or the board made ready for one. */
  filming(): boolean;
  /** Measures the chrome before the camera is asked to keep clear of it. */
  beforeReveal(): void;
  mermaidToElements(code: string): Promise<DrawElementDto[]>;
}

/** The board the tools run on: the engine the surface holds, as `AiBoard`. */
export function engineBoard(deps: BoardDeps): AiBoard {
  const engine = (): BoardEngine => {
    const up = deps.engine();
    if (!up) throw new Error("the board is still loading");
    return up;
  };
  return {
    exportJson: () => engine().exportJson(),
    getSelection: () => engine().getSelection(),
    insertJson: (json, at) => engine().insertJson(json, at),
    insertScenes: (json, at) => engine().insertScenes(json, at),
    insertPlaced: (json) => engine().insertPlaced(json),
    editElements: (json) => engine().editElements(json),
    screenToWorld: (sx, sy) => engine().screenToWorld(sx, sy),
    viewSize: () => deps.viewSize(),
    busy: () =>
      deps.gesturing() ||
      deps.filming() ||
      engine().textEditLayout() !== null ||
      engine().gestureElements().length > 0,
    exportPng: (scale) => engine().exportPng({ scale }),
    reveal: () => {
      deps.beforeReveal();
      engine().zoomToFitSelectionInViewport();
    },
    mermaidToElements: (code) => deps.mermaidToElements(code),
  };
}
