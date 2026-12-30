import type { DrawEngine } from "@osionos/draw-engine/engine";
import { fitCamera, setCameraExact } from "../draw-chrome/camera.ts";
import { exportFilm } from "../export/boardExport.ts";
import { filmCan } from "../export/encoders.ts";
import {
  exportAnswer,
  movedAnswer,
  playedAnswer,
  readyAnswer,
  thumbnailAnswer,
  type Answer,
} from "./answers.ts";
import { pace, shapes, shown } from "./measure.ts";
import { SCENE_HEIGHT, SCENE_WIDTH, pictureFilm } from "./pictureFilm.ts";
import { BENCH_WORDS } from "./words.ts";

/**
 * The `/bench` page's measurements: the boards the browser budgets hold
 * (`e2e/cameraBudget.spec.ts`, `e2e/filmBudget.spec.ts`, `e2e/exportBudget.spec.ts`), run
 * on the device in a person's hand and written as sentences.
 *
 * The engine does the work and counts its own cost (`debugSnapshot().rendering`); this
 * only tells it what to show, frame after frame, and reads the page's clock. Nothing is
 * saved and nothing is sent.
 *
 * Caveat: these are smaller than the budgets' boards — 84 pictures, not 308, and three
 * seconds of video, not sixty — so a phone gets through them. They say how fast this
 * device is, not whether a film of any size will play on it.
 */

export interface BenchResult {
  name: string;
  /** What the figures mean for her; unset where there was nothing to measure. */
  answer?: Answer;
  lines: string[];
}

interface Rendering {
  p95CpuMs: number;
  medianBuildMs: number;
  medianPaintMs: number;
  picturePlaceholders: number;
}

const rendering = (engine: DrawEngine): Rendering =>
  engine.debugSnapshot().rendering as unknown as Rendering;

const frame = (): Promise<number> => new Promise((done) => requestAnimationFrame(done));

const load = (engine: DrawEngine, elements: readonly unknown[]): boolean =>
  engine.loadScene(JSON.stringify({ type: "osidraw", version: 1, elements }));

/** 5,000 shapes, all on screen, moved back and forth and zoomed in and out. */
async function movedShapes(engine: DrawEngine, canvas: HTMLCanvasElement): Promise<BenchResult> {
  load(engine, shapes(5000));
  engine.zoomToFit();
  for (let i = 0; i < 10; i += 1) await frame();
  const { width, height } = canvas.getBoundingClientRect();
  const times: number[] = [];
  for (let i = 0; i < 120; i += 1) {
    const way = i % 20 < 10 ? 1 : -1;
    engine.panBy(14 * way, 9 * way);
    times.push(await frame());
  }
  for (let i = 0; i < 120; i += 1) {
    engine.zoomAt(width / 2, height / 2, i < 60 ? 1.02 : 1 / 1.02);
    times.push(await frame());
  }
  const kept = pace(times);
  const cost = rendering(engine);
  return {
    name: BENCH_WORDS.results.shapes,
    answer: movedAnswer(kept.perSecond),
    lines: [
      `${shown(kept.perSecond)} frames a second; the longest wait for a frame ${shown(kept.longestMs)} ms`,
      `the drawing itself takes ${shown(cost.medianBuildMs + cost.medianPaintMs)} ms a frame, ${shown(cost.p95CpuMs)} ms in the slowest one of twenty`,
    ],
  };
}

/** 84 vector pictures of the study's weight: got ready, made into a small picture, played. */
async function pictures(engine: DrawEngine, canvas: HTMLCanvasElement): Promise<BenchResult[]> {
  const film = pictureFilm({ scenes: 6, pictures: 14, regions: 735, holdMs: 960, stepMs: 80 });
  // Looking somewhere else when the film arrives: a picture on screen is handed to the
  // browser by the frame that first paints it, all of them at once, and what is measured
  // here is the other way — a few at a time, ahead of being shown.
  setCameraExact(engine, { x: -1e6, y: -1e6, scale: 1 });
  load(engine, film.elements);
  await frame();
  const count = film.options.scenes * film.options.pictures;

  let began = performance.now();
  let times: number[] = [];
  while (!engine.picturesReady()) times.push(await frame());
  const decoded = performance.now() - began;
  const ready: BenchResult = {
    name: BENCH_WORDS.results.decode,
    answer: readyAnswer(pace(times).longestMs),
    lines: [
      `${(film.bytes / 1e6).toFixed(1)} MB of pictures ready in ${(decoded / 1000).toFixed(1)} s, ${shown(decoded / count)} ms each`,
      `the longest wait for a frame meanwhile ${shown(pace(times).longestMs)} ms`,
    ],
  };

  began = performance.now();
  let steps = 0;
  let longest = 0;
  let made: Promise<Blob | null> | null = null;
  while (made === null) {
    const before = performance.now();
    made = engine.thumbnailStep(8);
    longest = Math.max(longest, performance.now() - before);
    steps += 1;
    if (made === null) await frame();
  }
  const blob = await made;
  const thumbnail: BenchResult = {
    name: BENCH_WORDS.results.thumbnail,
    answer: thumbnailAnswer(longest),
    lines: [
      `made in ${steps} steps over ${shown(performance.now() - began)} ms, the longest ${shown(longest)} ms; ${Math.round((blob?.size ?? 0) / 1024)} kB`,
    ],
  };

  const box = canvas.getBoundingClientRect();
  const boxesBefore = rendering(engine).picturePlaceholders;
  times = [];
  let waited = 0;
  let show = 0;
  const startedAt = performance.now();
  for (const [index, frameId] of film.frameIds.entries()) {
    const waitFrom = performance.now();
    while (!engine.sceneReady(frameId)) await frame();
    waited += performance.now() - waitFrom;
    const left = (index % 6) * 1200;
    setCameraExact(
      engine,
      fitCamera(
        { minX: left, minY: 0, maxX: left + SCENE_WIDTH, maxY: SCENE_HEIGHT },
        { width: box.width, height: box.height },
      ),
    );
    const from = performance.now();
    for (let t = 0; t < film.options.holdMs; t = performance.now() - from) {
      engine.setPlayback(frameId, t, show + t);
      times.push(await frame());
    }
    show += film.options.holdMs;
  }
  const planned = film.options.scenes * film.options.holdMs;
  const late = performance.now() - startedAt - planned;
  const boxes = rendering(engine).picturePlaceholders - boxesBefore;
  engine.clearPlayback();
  const kept = pace(times);
  const played: BenchResult = {
    name: BENCH_WORDS.results.play,
    answer: playedAnswer({ perSecond: kept.perSecond, lateMs: late, boxes }),
    lines: [
      `${shown(kept.perSecond)} frames a second; the longest wait for a frame ${shown(kept.longestMs)} ms`,
      `ended ${shown(Math.max(0, late))} ms after its ${(planned / 1000).toFixed(1)} s, of which ${shown(waited)} ms waiting for pictures`,
      `pictures shown as an empty box: ${boxes}`,
    ],
  };

  return [ready, thumbnail, played, await exported(engine, canvas, film.frameIds.slice(0, 3))];
}

/** Three scenes of a second each, through the real exporter, at 720 on the short side. */
async function exported(
  engine: DrawEngine,
  canvas: HTMLCanvasElement,
  frameIds: string[],
): Promise<BenchResult> {
  const name = BENCH_WORDS.results.export;
  const none = { name, lines: [BENCH_WORDS.results.noEncoder] };
  const can = await filmCan();
  const format = can.mp4.pictures ? "mp4" : can.webm.pictures ? "webm" : null;
  const size = engine.filmSize("scenes", 720);
  if (!format || !size) return none;
  const scenes = frameIds.map((frameId) => ({
    frameId,
    drawMs: 0,
    holdMs: 1000,
    transition: "cut" as const,
  }));
  const began = performance.now();
  const made = await exportFilm({
    format,
    width: size.width,
    height: size.height,
    rate: 30,
    scenes,
    engine,
    canvas,
    onProgress: () => undefined,
    cancelled: () => false,
  });
  const took = performance.now() - began;
  if (made.kind !== "made") return none;
  const seconds = made.durationMs / 1000;
  const aMinute = (took / 1000 / seconds) * 60;
  return {
    name,
    answer: exportAnswer(aMinute),
    lines: [
      `${seconds.toFixed(0)} s at ${size.width} by ${size.height} in ${(took / 1000).toFixed(1)} s, ${Math.round(made.blob.size / 1024)} kB (${made.ext})`,
      `a minute of video would take about ${shown(aMinute)} s to export here`,
    ],
  };
}

/** Every measurement, in turn, each reported as soon as it is done. */
export async function runBench(
  engine: DrawEngine,
  canvas: HTMLCanvasElement,
  report: (result: BenchResult) => void,
): Promise<void> {
  report(await movedShapes(engine, canvas));
  for (const result of await pictures(engine, canvas)) report(result);
  load(engine, []);
}
