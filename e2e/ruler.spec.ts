import type { Page } from "@playwright/test";
import { openBoard, rectangleElement, relay, type Camera, type SceneElement } from "./board.ts";
import { inspector, openChat } from "./chatRoom.ts";
import { expect, test } from "./fixtures.ts";
import { back, turner } from "./sceneCards.ts";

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
  mostElementsPainted: number;
  wholeRepaints: number;
  clearStrokes: number;
  pathsMade: number;
  coloursLookedUp: number;
  shapesFingerprinted: number;
  transformsSet: number;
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
    filmFit(frameId: string, width: number, height: number): Camera | null;
    setPlayback(frameId: string, tMs: number, showMs: number): void;
    readonly camera: Camera;
    zoomAt(sx: number, sy: number, factor: number): void;
    panBy(dx: number, dy: number): void;
    resetDebugCounters(): void;
    debugSnapshot(): { rendering: Counts & { dirty: boolean } };
    paintScenePicture: PaintPicture;
    select(ids: string[]): void;
    clearSelection(): void;
    applyStyle(patch: { strokeWidth: number }): void;
  };
  /** What each small picture that was painted asked of the canvas. */
  __pictures: Asked[];
}

/** The engine's `paintScenePicture`: which picture is on the canvas now, `was` or another. */
type PaintPicture = (
  id: string,
  canvas: HTMLCanvasElement,
  longest: number,
  was: string,
) => string | undefined;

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

/**
 * Keeps what the small pictures on the cards ask of the canvas apart from what the board's
 * frames do: they are painted between two frames, and are none of them.
 */
function tellPicturesApart(page: Page): Promise<void> {
  return page.evaluate(() => {
    const tapped = window as unknown as Tapped;
    const { __drawEngine: engine, __asked: asked } = tapped;
    const paint: PaintPicture = engine.paintScenePicture.bind(engine);
    tapped.__pictures = [];
    engine.paintScenePicture = (id, canvas, longest, was) => {
      const before = { ...asked };
      const now = paint(id, canvas, longest, was);
      if (now !== was) {
        tapped.__pictures.push({
          clear: asked.clear - before.clear,
          paths: asked.paths - before.paths,
          styles: asked.styles - before.styles,
        });
      }
      Object.assign(asked, before);
      return now;
    };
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

/** One whole repaint of the board as it is, by the grid put away, and what it was counted at. */
function repaint(page: Page): Promise<Counts> {
  return page.evaluate(async () => {
    const { __drawEngine: engine } = window as unknown as Tapped;
    const atRest = async () => {
      do await new Promise((done) => requestAnimationFrame(done));
      while (engine.debugSnapshot().rendering.dirty);
    };
    engine.setGrid({ enabled: true });
    await atRest();
    engine.resetDebugCounters();
    engine.setGrid({ enabled: false });
    await atRest();
    return engine.debugSnapshot().rendering;
  });
}

test("a coloured loop is painted through one matrix, its ink and its colour", async ({ page }) => {
  await tapTheCanvas(page);
  await openBoard(page);
  const loop = at("loop", 0, 0, { type: "freedraw", backgroundColor: "#ffd43b", points: LOOP });
  const { counted } = await firstPictures(page, [loop]);
  expect(counted.pathsMade, "setup: a path for its ink and one for its colour").toBe(2);
  expect(await repaint(page)).toMatchObject({
    wholeRepaints: 1,
    mostElementsPainted: 1,
    transformsSet: 1,
  });
});

test("a shape is fingerprinted once, and not at the next repaint", async ({ page }) => {
  await tapTheCanvas(page);
  await openBoard(page);
  // But for a pen's line with no colour in it: its ink is kept by its points, and is no shape.
  const shapes = everyLine("#1971c2", 0).filter(({ id }) => id !== "pen-0");
  const { counted } = await firstPictures(page, shapes);
  expect(counted.wholeRepaints, "setup: it was painted").toBeGreaterThan(0);
  expect(counted.shapesFingerprinted, "one for each").toBe(shapes.length);
  expect(await repaint(page)).toMatchObject({
    wholeRepaints: 1,
    mostElementsPainted: shapes.length,
    shapesFingerprinted: 0,
  });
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

test("a film is not handed the board's picture of the same moment: one whole picture on the way in, one on the way back", async ({
  page,
}) => {
  await tapTheCanvas(page);
  await openBoard(page);
  await firstPictures(page, SCENE);
  const seen = await page.evaluate(async () => {
    const { __drawEngine: engine, __asked: asked } = window as unknown as Tapped;
    const atRest = async () => {
      do await new Promise((done) => requestAnimationFrame(done));
      while (engine.debugSnapshot().rendering.dirty);
    };
    const during = async (paint: () => unknown) => {
      asked.clear = 0;
      engine.resetDebugCounters();
      await paint();
      const { wholeRepaints, clearStrokes } = engine.debugSnapshot().rendering;
      return { whole: wholeRepaints, clear: clearStrokes, asked: asked.clear };
    };
    // The scene played on the board as its film shows it: a film of the canvas's own size,
    // through the film's camera, with no grid, at a moment everything has arrived by.
    const { width, height } = document.querySelector("canvas")!;
    const fit = engine.filmFit("scene", width, height)!;
    engine.setGrid({ enabled: false });
    for (let go = 0; go < 5 && engine.camera.scale !== fit.scale; go += 1) {
      engine.zoomAt(0, 0, fit.scale / engine.camera.scale);
    }
    engine.panBy(fit.x - engine.camera.x, fit.y - engine.camera.y);
    const [boardAt, now] = [engine.camera, 60_000];
    const board = await during(async () => {
      engine.setPlayback("scene", now, now);
      await atRest();
    });
    const picture = (ms: number) => () => {
      engine.filmScene("scene", now + ms, now + ms);
      engine.paintFilm();
    };
    engine.beginFilm(width, height);
    const first = await during(picture(0));
    const filmAt = engine.camera;
    const nineMore = await during(() => {
      for (let ms = 1; ms < 10; ms += 1) picture(ms)();
    });
    engine.endFilm();
    const after = await during(async () => {
      engine.setPlayback("scene", now, now);
      await atRest();
    });
    return { fit, boardAt, filmAt, board, first, nineMore, after };
  });
  expect(seen.boardAt.scale, "setup: the board is at the film's zoom").toBe(seen.fit.scale);
  expect(seen.boardAt.x, "setup: and place").toBeCloseTo(seen.fit.x, 7);
  expect(seen.boardAt.y).toBeCloseTo(seen.fit.y, 7);
  expect(seen.filmAt, "setup: as the film is").toEqual(seen.fit);
  expect(seen.board, "the board's picture of the moment").toEqual({ whole: 1, clear: 0, asked: 0 });
  expect(seen.first.whole, "the film's first picture is painted whole").toBe(1);
  expect(seen.first.asked, "with its lines in no colour").toBeGreaterThanOrEqual(6);
  expect(seen.first.clear, "as the engine counts them").toBe(seen.first.asked);
  expect(seen.nineMore, "and kept for the nine after it").toEqual({ whole: 0, clear: 0, asked: 0 });
  expect(seen.after, "the board paints its own again, once").toEqual({
    whole: 1,
    clear: 0,
    asked: 0,
  });
});

test("the counts are the canvas's with a scene turned over, a film playing and the chat pinned", async ({
  page,
}) => {
  await tapTheCanvas(page);
  // What has no outline is there as the film begins: what comes in later is painted nowhere yet.
  const noOutline = SCENE.filter((element) => element.strokeColor === "transparent");
  const scene = SCENE.map((element) =>
    noOutline.includes(element)
      ? ({ ...element, enter: { kind: "none" } } as SceneElement)
      : element,
  );
  await openBoard(page, "e2e", { live: relay().join, scene });
  /** Counts from nothing while `act` is done, and the board painted whole in the middle. */
  const during = async (act: () => Promise<unknown>) => {
    await page.evaluate(() => {
      const { __drawEngine: engine, __asked: asked } = window as unknown as Tapped;
      Object.assign(asked, { clear: 0, paths: 0, styles: 0 });
      engine.resetDebugCounters();
    });
    await act();
    return page.evaluate(async () => {
      const { __drawEngine: engine, __asked: asked } = window as unknown as Tapped;
      const frames = async (count: number) => {
        for (let i = 0; i < count; i += 1) await new Promise((done) => requestAnimationFrame(done));
      };
      engine.setGrid({ enabled: true });
      await frames(10);
      engine.setGrid({ enabled: false });
      await frames(10);
      // Read together, between two frames: a film goes on.
      return { asked: { ...asked }, counted: engine.debugSnapshot().rendering };
    });
  };
  const addsUp = ({ asked, counted }: Awaited<ReturnType<typeof during>>, why: string) => {
    expect(
      counted.mostElementsPainted,
      `setup, ${why}: what has no outline was painted`,
    ).toBeGreaterThanOrEqual(noOutline.length);
    expect(counted.pathsMade, `${why}: paths`).toBe(asked.paths);
    expect(asked.clear, `${why}: lines in no colour, as the canvas has them`).toBe(0);
    expect(counted.clearStrokes, `${why}: and as the engine counts them`).toBe(0);
    expect(counted.coloursLookedUp, `${why}: colours`).toBeLessThanOrEqual(asked.styles);
  };

  await page.evaluate(() => (window as unknown as Tapped).__drawEngine.zoomToFit());
  await tellPicturesApart(page);
  const card = back(page, "Frame");
  const turned = await during(async () => {
    await turner(page, "Frame").click();
    await expect(card).toBeVisible();
    // The small picture of the front is the engine's, and no frame of it.
    await expect(card.locator("[data-picture]")).toBeVisible();
  });
  addsUp(turned, "a scene turned over");
  const pictures = await page.evaluate(() => (window as unknown as Tapped).__pictures);
  expect(pictures, "setup: one was painted").toHaveLength(1);

  // The film as it moves, and not the still pictures of who asks for less motion.
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const film = await during(async () => {
    // Not by a click: the card fills the view, and a click on it is to write.
    await page.getByRole("application").focus();
    await page.keyboard.press("Alt+Shift+p");
    await expect(card, "a show has the front").toHaveCount(0);
  });
  expect(film.counted.frames, "setup: it moves").toBeGreaterThan(turned.counted.frames + 15);
  addsUp(film, "a film playing");
  await page.keyboard.press("Escape");
  await expect(card).toBeVisible();

  const pinned = await during(async () => {
    await openChat(page);
    await inspector(page).getByRole("button", { name: "Pin the chat to the board" }).click();
    await expect(page.locator('.embed-frame [data-panel="chat"]')).toHaveCount(1);
  });
  expect(pinned.counted.pathsMade, "setup: the box has paths of its own").toBeGreaterThan(0);
  addsUp(pinned, "the chat pinned");
});

test("the small picture on a card is the board's: its paths, nothing nobody sees, and no layer of it", async ({
  page,
}) => {
  await tapTheCanvas(page);
  // Without arrows, whose heads are made again at each picture, on the board too.
  const scene = SCENE.filter((element) => element.type !== "arrow");
  const lines = scene.filter((element) => element.type === "freedraw").length;
  await openBoard(page, "e2e", { scene });
  await page.evaluate(() => (window as unknown as Tapped).__drawEngine.zoomToFit());
  await tellPicturesApart(page);
  await turner(page, "Frame").click();
  await expect(back(page, "Frame").locator("[data-picture]")).toBeVisible();
  const pictures = () => page.evaluate(() => (window as unknown as Tapped).__pictures);
  const [first] = await pictures();
  expect(first!.styles, "setup: a picture of something").toBeGreaterThan(5);
  // A freehand line has a path for each size it is looked at, and nothing else has.
  expect(first!.paths, "paths made that the board had").toBeLessThanOrEqual(lines);
  expect(first!.clear, "lines nobody can see").toBe(0);

  // Changed, it is painted again, from what the board has made for the change and itself before.
  for (const [turn, strokeWidth] of [1, 4, 1, 4].entries()) {
    await page.evaluate((strokeWidth) => {
      const { __drawEngine: engine } = window as unknown as Tapped;
      engine.select(["box-0"]);
      engine.applyStyle({ strokeWidth });
      engine.clearSelection();
    }, strokeWidth);
    await expect.poll(async () => (await pictures()).length).toBe(turn + 2);
  }
  expect((await pictures()).slice(1).map(({ paths, clear }) => [paths, clear])).toEqual(
    Array.from({ length: 4 }, () => [0, 0]),
  );

  // Painted any number of times between two frames, it takes nothing of what the board keeps.
  const seen = await page.evaluate(async () => {
    const { __drawEngine: engine } = window as unknown as Tapped;
    const board = document.querySelector("canvas")!;
    const atRest = async () => {
      do await new Promise((done) => requestAnimationFrame(done));
      while (engine.debugSnapshot().rendering.dirty);
    };
    await atRest();
    const before = board.toDataURL();
    engine.resetDebugCounters();
    for (const longest of [320, board.width, 40]) {
      engine.paintScenePicture("scene", document.createElement("canvas"), longest, "");
      // A frame that paints the kept picture, and something over it.
      engine.select(["box-0"]);
      await atRest();
      engine.clearSelection();
      await atRest();
    }
    const { frames, wholeRepaints } = engine.debugSnapshot().rendering;
    return { frames, wholeRepaints, same: board.toDataURL() === before };
  });
  expect(seen.frames, "setup: there were frames").toBeGreaterThan(0);
  expect(seen.wholeRepaints, "the board is not painted again for it").toBe(0);
  expect(seen.same, "and is as it was").toBe(true);
});
