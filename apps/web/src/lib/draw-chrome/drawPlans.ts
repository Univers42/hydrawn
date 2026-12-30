/**
 * Reading the line plans of the pictures a scene draws in, without anybody asking.
 *
 * A picture someone brought in has no strokes to trace. `Enter: Draw` on one uncovers it
 * along the way a pen would have drawn it — its plan — and the plan has to be read off
 * the picture's pixels first, which is the tracer's work, in its worker
 * (`engine/crates/draw-trace/src/plan`). This is the errand between the two:
 *
 * - **the engine says which pictures want one** (`picturesWantingPlan`): those a scene
 *   draws in, that have none. A picture in no scene, or one that fades in, wants none,
 *   so a board of photographs costs nothing here;
 * - each is read once, one at a time, and **the engine keeps the answer on the picture**
 *   (`setDrawPlan`), where it is saved and sent like any other field — so every machine
 *   that opens the board draws the picture the same way, and none reads it again;
 * - until its plan is there a picture is scribbled in, which the engine does by itself.
 *
 * An SVG is not traced: its paths are already the way a pen would go, so its own shapes
 * are read off the document (`svgShapes.ts`) and handed over as they are. Unless the
 * engine says they are no way to draw it (`"not-drawn-by-its-shapes"`), and then it is
 * read as any picture is.
 *
 * Nothing here is worked out about the picture or the board: which, when and what are
 * the engine's and the tracer's. See `docs/reference/playback.md` › "A picture is drawn
 * in".
 */
import {
  TraceWorker,
  type PlanKind,
  type PlanRefusal,
  type SvgShapes,
  type TraceLines,
} from "@osionos/draw-engine/vectorize";
import { isSvg, readSvgShapes } from "./svgShapes.ts";

/**
 * The longest side a picture is read at, in pixels: the size the dialog traces at
 * (`vectorize.ts` › `TRACE_MAX_SIDE`), and the size the plan's thresholds were set for.
 * Measured in a Chromium worker (`docs/reference/vectorize.md` › "Drawn lines"): a line
 * drawing takes about a tenth of a second at 1024 px and four times that at 2048, for a
 * plan no better.
 */
export const PLAN_MAX_SIDE = 1024;

/**
 * Under this many pixels on its longest side a picture is **read at twice its size**.
 * Its lines are then a pixel or two wide, and a line that thin is thinned to dashes: a
 * 480-pixel still read as it was gave 202 strokes where the drawing has some sixty, and
 * enlarged twice, smoothly, gave whole lines (`docs/reference/vectorize.md` › "What it
 * was tried on"). The plan is in fractions of the picture, so nothing else changes.
 */
export const PLAN_SMALL_SIDE = 720;

/**
 * The size a picture `width` by `height` is read at: brought down to
 * {@link PLAN_MAX_SIDE} when it is larger, taken twice over when it is under
 * {@link PLAN_SMALL_SIDE} — and never past the size a large one is read at — and in its
 * own shape either way.
 */
export function planSize(width: number, height: number): { width: number; height: number } {
  const longest = Math.max(width, height, 1);
  const target =
    longest > PLAN_MAX_SIDE
      ? PLAN_MAX_SIDE
      : longest < PLAN_SMALL_SIDE
        ? Math.min(2 * longest, PLAN_MAX_SIDE)
        : longest;
  const scale = target / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * A decoded picture as a bitmap `width` by `height`. An SVG goes by way of a canvas: one
 * that says nothing of its size — a `viewBox` and no more, which is how most are written —
 * is no bitmap to a browser, whatever size it is asked for at.
 */
export function sizedBitmap(
  image: HTMLImageElement,
  { width, height }: { width: number; height: number },
): Promise<ImageBitmap> {
  if (!isSvg(image.src)) {
    return createImageBitmap(image, {
      resizeWidth: width,
      resizeHeight: height,
      resizeQuality: "high",
    });
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")?.drawImage(image, 0, 0, width, height);
  return createImageBitmap(canvas);
}

/** A decoded picture as the bitmap its lines are read off, at {@link planSize}. */
export function planBitmap(image: HTMLImageElement): Promise<ImageBitmap> {
  // An SVG with no size of its own reports 0: it is read as a square of the full side.
  const size = planSize(image.naturalWidth || PLAN_MAX_SIDE, image.naturalHeight || PLAN_MAX_SIDE);
  return sizedBitmap(image, size);
}

/** How long after the board last changed the maker looks for pictures to read. */
const LOOK_AFTER_MS = 400;
/** How long it waits before asking a busy board again. */
const ASK_AGAIN_MS = 500;
/** How often it asks a busy board before it leaves that picture to be scribbled in. */
const MOST_ASKS = 40;

/** What of the engine the maker uses. */
export interface PlanBoard {
  picturesWantingPlan(): string[];
  pictureOf(id: string): string | null;
  setDrawPlan(id: string, lines: TraceLines | null): PlanRefusal | null;
  setDrawPlanOfShapes(id: string, shapes: SvgShapes): PlanRefusal | null;
}

/** What was read off a picture: its lines, or — off an SVG — its own shapes. */
export type PlanReading =
  { kind: PlanKind; lines: TraceLines } | { kind: "own"; shapes: SvgShapes };

/** Reads a picture's lines off its `data:` URL: off its pixels when `traced` says so. */
export type PlanRead = (dataUrl: string, traced: boolean) => Promise<PlanReading>;

/** Runs something later, and hands back how to call that off. */
export type Later = (run: () => void, ms: number) => () => void;

const timeout: Later = (run, ms) => {
  const timer = setTimeout(run, ms);
  return () => clearTimeout(timer);
};

/**
 * Reads a picture's lines: an SVG's off its own document, any other's in the tracer's
 * worker — decoded, brought to the size a plan is read at ({@link planSize}), read, and
 * the worker let go.
 */
export const readPictureLines: PlanRead = async (dataUrl, traced) => {
  if (!traced && isSvg(dataUrl)) {
    const read = await readSvgShapes(dataUrl);
    if (read) return { kind: "own", shapes: read.shapes };
  }
  const image = new Image();
  image.src = dataUrl;
  await image.decode();
  const bitmap = await planBitmap(image);
  const tracer = await TraceWorker.open(bitmap, () => undefined);
  try {
    const { stats } = await tracer.plan();
    return { kind: stats.kind, lines: await tracer.lines() };
  } finally {
    tracer.terminate();
    bitmap.close();
  }
};

/** Reads the plans of the pictures a board wants them for: see the top of the file. */
export class PlanMaker {
  private cancel: (() => void) | null = null;
  private working = false;
  private stopped = false;
  private asks = 0;
  /** Pictures that could not be read, or never taken: left to be scribbled in. */
  private readonly left = new Set<string>();
  /** Read, and waiting for the board to be still enough to take them. */
  private readonly read = new Map<string, PlanReading>();
  /** SVGs whose own shapes the engine would not draw them by: read as pixels. */
  private readonly traced = new Set<string>();
  private waiters: Array<() => void> = [];

  constructor(
    private readonly board: PlanBoard,
    private readonly reader: PlanRead = readPictureLines,
    private readonly later: Later = timeout,
  ) {}

  /** The board changed: look, once it has been still a moment. */
  nudge(): void {
    if (this.stopped || this.working || this.cancel) return;
    this.lookIn(LOOK_AFTER_MS);
  }

  /**
   * Resolves once no picture is waiting for a plan: at once when none is, and otherwise
   * when each has been read and taken — or given up on, so that whoever waits (the video
   * export) is never left waiting for good.
   */
  settled(): Promise<void> {
    if (this.stopped || (!this.working && this.next() === undefined)) return Promise.resolve();
    return new Promise((resolve) => {
      this.waiters.push(resolve);
      if (this.working) return;
      // Now, not after the pause a nudge leaves.
      this.cancel?.();
      this.lookIn(0);
    });
  }

  /** Reads nothing more. Whoever is waiting is told. */
  stop(): void {
    this.stopped = true;
    this.cancel?.();
    this.cancel = null;
    this.done();
  }

  private lookIn(ms: number): void {
    this.cancel = this.later(() => {
      this.cancel = null;
      void this.work();
    }, ms);
  }

  /** The next picture to see to, or none. */
  private next(): string | undefined {
    return this.board.picturesWantingPlan().find((id) => !this.left.has(id));
  }

  private done(): void {
    const waiters = this.waiters;
    this.waiters = [];
    for (const resolve of waiters) resolve();
  }

  private async work(): Promise<void> {
    if (this.stopped || this.working) return;
    this.working = true;
    for (let id = this.next(); id !== undefined; id = this.next()) {
      let plan = this.read.get(id);
      if (!plan) {
        const dataUrl = this.board.pictureOf(id);
        try {
          if (!dataUrl) throw new Error("no picture");
          plan = await this.reader(dataUrl, this.traced.has(id));
        } catch {
          this.left.add(id);
          continue;
        }
        if (this.stopped) return;
        this.read.set(id, plan);
      }
      const refused =
        plan.kind === "own"
          ? this.board.setDrawPlanOfShapes(id, plan.shapes)
          : this.board.setDrawPlan(id, plan.kind === "lines" ? plan.lines : null);
      if (refused === "busy" && this.asks < MOST_ASKS) {
        // Something is being drawn or played. What was read is kept; ask again.
        this.asks += 1;
        this.working = false;
        this.lookIn(ASK_AGAIN_MS);
        return;
      }
      this.asks = 0;
      this.read.delete(id);
      if (refused === "not-drawn-by-its-shapes" && !this.traced.has(id)) this.traced.add(id);
      else if (refused) this.left.add(id);
    }
    this.working = false;
    this.done();
  }
}
