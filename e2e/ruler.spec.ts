import type { Page } from "@playwright/test";
import { openBoard, rectangleElement, type SceneElement } from "./board.ts";
import { expect, test } from "./fixtures.ts";

/**
 * What `debugSnapshot().rendering` counts since a reset is what the canvas was given
 * (`docs/reference/rendering.md` › "The ruler"), asked of the canvas itself. And a line in no
 * colour is left out of the board's frames only: a file and a film are given it as ever
 * ("What is not stroked").
 */

/** What was asked of every canvas on the page since `reset`. */
interface Asked {
  /** Strokes, and fills, in a colour with no alpha. */
  clear: number;
  paths: number;
  /** Writes of `fillStyle` and `strokeStyle`. */
  styles: number;
}

interface Counts {
  frames: number;
  clearStrokes: number;
  pathsMade: number;
  coloursLookedUp: number;
}

interface Tapped {
  __asked: Asked;
  __drawEngine: {
    loadScene(json: string): boolean;
    zoomToFit(): void;
    setGrid(grid: { enabled: boolean }): void;
    exportPng(options: { scale: number }): Promise<Blob | null>;
    exportThumbnail(): Promise<Blob | null>;
    beginFilm(width: number, height: number): void;
    filmScene(frameId: string, tMs: number, showMs: number): boolean;
    paintFilm(): void;
    endFilm(): void;
    resetDebugCounters(): void;
    debugSnapshot(): { rendering: Counts & { dirty: boolean } };
  };
}

/** Counts what the canvas is asked for, from before the page has made one. */
async function tapTheCanvas(page: Page): Promise<void> {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    // The gallery's small picture is put off: it would be painted in the middle of a count.
    window.requestIdleCallback = () => 0;
    const asked: Asked = { clear: 0, paths: 0, styles: 0 };
    (window as unknown as Tapped).__asked = asked;
    const isClear = (style: unknown) => /^rgba\(.*, 0\)$/.test(String(style));
    const pen = CanvasRenderingContext2D.prototype;
    const { stroke, fill } = pen;
    pen.stroke = function (this: CanvasRenderingContext2D, ...path: [Path2D]) {
      if (isClear(this.strokeStyle)) asked.clear += 1;
      stroke.apply(this, path);
    } as typeof stroke;
    pen.fill = function (this: CanvasRenderingContext2D, ...path: [Path2D]) {
      if (isClear(this.fillStyle)) asked.clear += 1;
      fill.apply(this, path);
    } as typeof fill;
    for (const style of ["fillStyle", "strokeStyle"] as const) {
      const own = Object.getOwnPropertyDescriptor(pen, style)!;
      Object.defineProperty(pen, style, {
        ...own,
        set(this: CanvasRenderingContext2D, value: string) {
          asked.styles += 1;
          own.set!.call(this, value);
        },
      });
    }
    window.Path2D = new Proxy(window.Path2D, {
      construct(made, from: [string?]) {
        asked.paths += 1;
        return new made(...from);
      },
    });
  });
}

const at = (id: string, column: number, row: number, more: object): SceneElement =>
  ({
    ...rectangleElement(id, column * 160, row * 120),
    frameId: "scene",
    ...more,
  }) as SceneElement;

const LOOP = [
  [0, 0],
  [60, -30],
  [100, 20],
  [50, 60],
  [0, 0],
];
const HEADED = {
  type: "arrow",
  points: [
    [0, 0],
    [110, 60],
  ],
  startArrowhead: "triangle_outline",
  endArrowhead: "arrow",
};

/** One of each thing that has a line, in ink and in no colour. */
function everyLine(strokeColor: string, row: number): SceneElement[] {
  const filled = { strokeColor, backgroundColor: "#ffd43b" };
  const id = (name: string) => `${name}-${row}`;
  return [
    at(id("box"), 0, row, filled),
    at(id("dashed"), 1, row, { ...filled, type: "ellipse", strokeStyle: "dashed" }),
    at(id("hatched"), 2, row, { ...filled, type: "diamond", fillStyle: "hachure" }),
    at(id("arrow"), 3, row, { ...HEADED, strokeColor }),
    at(id("pen"), 4, row, { type: "freedraw", strokeColor, points: LOOP.slice(0, 4) }),
    at(id("loop"), 5, row, { ...filled, type: "freedraw", points: LOOP }),
  ];
}

const SCENE: SceneElement[] = [
  { ...at("scene", -1, -1, { type: "frame", frameId: null }), width: 1300, height: 620 },
  ...everyLine("#1971c2", 0),
  ...everyLine("transparent", 1),
  at("note", 0, 2, { type: "stickynote", backgroundColor: "#ffec99", created: 0 }),
];

/** Puts `elements` on an open board and says what its frames were counted at, and asked. */
function firstPictures(page: Page, elements: SceneElement[]) {
  return page.evaluate(
    async (json) => {
      const { __drawEngine: engine, __asked: asked } = window as unknown as Tapped;
      const atRest = async () => {
        do await new Promise((done) => requestAnimationFrame(done));
        while (engine.debugSnapshot().rendering.dirty);
      };
      await atRest();
      Object.assign(asked, { clear: 0, paths: 0, styles: 0 });
      engine.resetDebugCounters();
      engine.loadScene(json);
      engine.zoomToFit();
      await atRest();
      return { asked: { ...asked }, counted: engine.debugSnapshot().rendering };
    },
    JSON.stringify({ type: "osidraw", version: 1, source: "e2e", elements }),
  );
}

test("the paths counted are the paths the browser was handed", async ({ page }) => {
  await tapTheCanvas(page);
  await openBoard(page);
  const { asked, counted } = await firstPictures(page, SCENE);
  expect(asked.paths, "setup: more than one for a thing with a fill and heads").toBeGreaterThan(
    SCENE.length,
  );
  expect(counted.pathsMade).toBe(asked.paths);
});

test("a colour already set is not looked up again", async ({ page }) => {
  await tapTheCanvas(page);
  await openBoard(page);
  const alike = Array.from({ length: 200 }, (_, index) =>
    at(`box-${index}`, index % 20, Math.floor(index / 20), { backgroundColor: "#ffd43b" }),
  );
  const { asked, counted } = await firstPictures(page, alike);
  expect(asked.styles, "setup: two hundred alike take a few styles").toBeLessThan(100);
  expect(counted.coloursLookedUp, "setup: some were").toBeGreaterThan(0);
  expect(counted.coloursLookedUp).toBeLessThanOrEqual(asked.styles);
});

test("a line in no colour is left out of the board's frames, and of nothing else", async ({
  page,
}) => {
  await tapTheCanvas(page);
  await openBoard(page);
  const board = await firstPictures(page, SCENE);
  expect(board.asked.clear, "the board").toBe(0);
  expect(board.counted.clearStrokes).toBe(0);

  const seen = await page.evaluate(async () => {
    const { __drawEngine: engine, __asked: asked } = window as unknown as Tapped;
    const clearIn = async (paint: () => unknown) => {
      asked.clear = 0;
      engine.resetDebugCounters();
      await paint();
      return { asked: asked.clear, counted: engine.debugSnapshot().rendering.clearStrokes };
    };
    const png = await clearIn(() => engine.exportPng({ scale: 1 }));
    const small = await clearIn(() => engine.exportThumbnail());
    engine.beginFilm(640, 360);
    const there = engine.filmScene("scene", 60_000, 60_000);
    const film = await clearIn(() => engine.paintFilm());
    engine.endFilm();
    return { png, small, film, there };
  });

  // The outlines, a hatched shape's too, the arrow with its three-sided head and the two
  // strokes of its open one, and two inks.
  expect(seen.png.asked, "a PNG is given them as ever").toBeGreaterThanOrEqual(6);
  expect(seen.small.asked, "and the small picture").toBe(seen.png.asked);
  expect(seen.there, "setup: the scene is there").toBe(true);
  expect(seen.film.asked, "and a film").toBe(seen.png.asked);
  // A film's pictures are the board's own frames, so the engine counts them: what it counts
  // is what the canvas was given. The other two are no frames.
  expect(seen.film.counted, "as the engine counts them").toBe(seen.film.asked);
  expect([seen.png.counted, seen.small.counted]).toEqual([0, 0]);
});
