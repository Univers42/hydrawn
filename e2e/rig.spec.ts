import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { openBoard, rectangleElement, sceneElements, type SceneElement } from "./board.ts";

/**
 * A rig, on the canvas (`docs/reference/rig.md`).
 *
 * The engine proves the maths and the edits (`ci_rig.rs`: every matrix, the act's time, the
 * cut and which side is its root). Only the canvas shows what a person sees, and none of
 * that would notice a binding that was never wired, a painter that still drew what an act
 * had hidden, or a pose that never reached the picture.
 *
 * This spec is the canvas's: a board is opened with a rig already in it, the engine is
 * asked for a moment or a pose through `window.__drawEngine`, and the pixels are read. A
 * moment is put on the board with `setPlayback`, the call the player makes once a frame,
 * so a moment is a picture and not a race against a clock. What a person does with the
 * panel and the mouse to make such a rig is `rigPanel.spec.ts`'s and `rigByHand.spec.ts`'s.
 */

type Box = { x: number; y: number; width: number; height: number };

/** The engine's `BOB_MS` and the reach of a big bob, `BOB_UNITS[2]` (`scene/motion.rs`). */
const BOB_MS = 1400;
const BIG_BOB = 12;

const SCENE = { x: 440, y: 190, width: 480, height: 360 };

const frame = (id: string, box: Box): SceneElement =>
  ({
    ...rectangleElement(id, box.x, box.y),
    ...box,
    type: "frame",
    name: id,
    pathStep: 0,
  }) as SceneElement;

/**
 * A plain blue box in the scene, there at once: clean edges, so a pixel is the colour, the
 * line or paper, and its acts run from the scene's first moment.
 */
const blue = (id: string, box: Box, more: Partial<SceneElement> = {}): SceneElement =>
  ({
    ...rectangleElement(id, box.x, box.y),
    ...box,
    backgroundColor: "#a5d8ff",
    fillStyle: "solid",
    frameId: "scene",
    enter: { kind: "none" },
    ...more,
  }) as SceneElement;

/** A freehand stroke through `points`, from (`x`, `y`). */
const stroke = (id: string, x: number, y: number, points: [number, number][]): SceneElement =>
  ({
    ...rectangleElement(id, x, y),
    type: "freedraw",
    width: Math.max(...points.map(([px]) => px)),
    height: Math.max(...points.map(([, py]) => py)),
    strokeWidth: 4,
    points,
    frameId: "scene",
    enter: { kind: "none" },
  }) as SceneElement;

/** What a spec asks of the engine: the rig's calls, as `engine/src/engine.ts` has them. */
interface Rig {
  setPlayback(frame: string, t: number): void;
  clearPlayback(): void;
  select(ids: string[]): void;
  getSelection(): string[];
  exportJson(): string;
  previewAct(index: number | null): void;
  setJointAt(x: number, y: number): "set" | "cut" | "end" | null;
  clearJoint(): void;
  zoomAt(x: number, y: number, factor: number): void;
}

const show = (page: Page, at: number) =>
  page.evaluate((t) => (window.__drawEngine as unknown as Rig).setPlayback("scene", t), at);

const rest = (page: Page) =>
  page.evaluate(() => (window.__drawEngine as unknown as Rig).clearPlayback());

const select = (page: Page, ids: string[]) =>
  page.evaluate((chosen) => (window.__drawEngine as unknown as Rig).select(chosen), ids);

const exported = (page: Page) =>
  page.evaluate(() => (window.__drawEngine as unknown as Rig).exportJson());

/** Two frames, so the picture asked for is the one read. */
const painted = (page: Page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );

/** The pixels of a region, one number each. */
async function picture(page: Page, region: Box): Promise<number[]> {
  await painted(page);
  return page.evaluate(({ x, y, width, height }) => {
    const canvas = document.querySelector("canvas")!;
    const ratio = canvas.width / canvas.getBoundingClientRect().width;
    const image = canvas
      .getContext("2d")!
      .getImageData(x * ratio, y * ratio, width * ratio, height * ratio);
    return Array.from(new Uint32Array(image.data.buffer));
  }, region);
}

/** How many pixels of two pictures of the same region are not the same. */
const differing = (one: number[], other: number[]) =>
  one.reduce((count, pixel, index) => count + (pixel === other[index] ? 0 : 1), 0);

interface Seen {
  count: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** The box's blue and the dark ink in a region, each apart: how much, and its box. */
async function seen(page: Page, region: Box): Promise<{ ink: Seen; blue: Seen }> {
  await painted(page);
  return page.evaluate(({ x, y, width, height }) => {
    const canvas = document.querySelector("canvas")!;
    const ratio = canvas.width / canvas.getBoundingClientRect().width;
    const columns = Math.round(width * ratio);
    const image = canvas
      .getContext("2d")!
      .getImageData(x * ratio, y * ratio, columns, height * ratio);
    const nothing = () => ({ count: 0, left: 1e9, right: -1e9, top: 1e9, bottom: -1e9 });
    const [ink, blue] = [nothing(), nothing()];
    const near = (value: number, want: number) => Math.abs(value - want) <= 6;
    for (let at = 0; at < image.data.length; at += 4) {
      const [r, g, b] = [image.data[at]!, image.data[at + 1]!, image.data[at + 2]!];
      const dark = image.data[at + 3]! > 128 && r < 110 && g < 110 && b < 110;
      if (!dark && !(near(r, 165) && near(g, 216) && near(b, 255))) continue;
      const into = dark ? ink : blue;
      const across = x + ((at / 4) % columns) / ratio;
      const down = y + Math.floor(at / 4 / columns) / ratio;
      into.count += 1;
      into.left = Math.min(into.left, across);
      into.right = Math.max(into.right, across);
      into.top = Math.min(into.top, down);
      into.bottom = Math.max(into.bottom, down);
    }
    return { ink, blue };
  }, region);
}

/** A box with room round it. */
const around = (box: Box, margin = 20): Box => ({
  x: box.x - margin,
  y: box.y - margin,
  width: box.width + margin * 2,
  height: box.height + margin * 2,
});

/**
 * An arm lying level from its shoulder at (560, 420), and where it is once an act has
 * turned it a quarter back about that joint: standing up from it.
 */
const ARM = { x: 560, y: 410, width: 120, height: 20 };
const SHOULDER = { x: 0, y: 10 };
/** Where only the level arm has colour, and where only the raised one has. */
const LEVEL = { x: 600, y: 412, width: 70, height: 16 };
const RAISED = { x: 552, y: 310, width: 16, height: 70 };
/** Everything the arm can reach, turned or not. */
const SWEEP = { x: 530, y: 280, width: 170, height: 170 };

test("what is pinned goes where the thing it is pinned to goes, and what is not stays", async ({
  page,
}) => {
  const body = { x: 490, y: 320, width: 140, height: 100 };
  const head = { x: 530, y: 260, width: 60, height: 60 };
  const free = { x: 760, y: 260, width: 60, height: 60 };
  await openBoard(page, "rig-pinned", {
    scene: [
      frame("scene", SCENE),
      blue("body", body, { motion: [{ kind: "bob", amount: "big" }] }),
      // Pinned at its neck, the middle of its bottom edge, with nothing of its own.
      blue("head", head, { joint: { x: 30, y: 60, to: "body" } }),
      blue("free", free),
    ],
  });
  // A whole number of bobs in, and a quarter of one later: where it rests, and as high as
  // it goes.
  const [low, high] = [BOB_MS * 10, BOB_MS * 10.25];
  // Above the body however high it bobs, so the only colour in it is the head's.
  const above = { x: 510, y: 230, width: 100, height: 75 };

  await show(page, low);
  const headLow = await seen(page, above);
  const freeLow = await picture(page, around(free, 30));
  await show(page, high);
  const headHigh = await seen(page, above);
  const freeHigh = await picture(page, around(free, 30));

  expect(headLow.blue.count, "the head is painted").toBeGreaterThan(2000);
  expect(headLow.blue.top, "as the body rests, the head is where it was drawn").toBeCloseTo(
    head.y + 1,
    0,
  );
  expect(
    headLow.blue.top - headHigh.blue.top,
    "the head has risen as far as the body it is pinned to",
  ).toBeCloseTo(BIG_BOB, 0);
  expect(
    [headHigh.blue.left, headHigh.blue.right],
    "straight up: it is where it was from side to side",
  ).toEqual([headLow.blue.left, headLow.blue.right]);
  expect(differing(freeLow, freeHigh), "the one pinned to nothing has not moved").toBe(0);

  // At rest nothing is carried anywhere.
  await rest(page);
  const resting = await seen(page, above);
  expect(resting.blue.top, "at rest").toBeCloseTo(head.y + 1, 0);
});

test("an act happens once and then holds", async ({ page }) => {
  await openBoard(page, "rig-act", {
    scene: [
      frame("scene", SCENE),
      blue("arm", ARM, { joint: SHOULDER, acts: [{ at: 500, over: 300, turn: -90 }] }),
    ],
  });

  await show(page, 400);
  const before = { level: await seen(page, LEVEL), raised: await seen(page, RAISED) };
  expect(before.level.blue.count, "before the act the arm lies as it was drawn").toBeGreaterThan(
    900,
  );
  expect(before.raised.blue.count, "and nothing stands above the shoulder").toBe(0);

  await show(page, 900);
  const after = { level: await seen(page, LEVEL), raised: await seen(page, RAISED) };
  expect(after.raised.blue.count, "the act done, the arm stands up").toBeGreaterThan(900);
  expect(after.level.blue.count, "and lies nowhere").toBe(0);
  const done = await picture(page, SWEEP);

  // Long after: it is still up. That is what makes it an act and not a loop.
  await show(page, 60_000);
  expect(differing(await picture(page, SWEEP), done), "a minute later it has not moved").toBe(0);

  // And half-way through it is half-way: neither where it lay nor where it will stand.
  await show(page, 650);
  const between = await picture(page, SWEEP);
  expect(differing(between, done), "half-way is not there yet").toBeGreaterThan(500);

  await rest(page);
  const resting = await seen(page, LEVEL);
  expect(resting.blue.count, "at rest it is as it was drawn").toBe(before.level.blue.count);
});

test("a thing an act has hidden is not painted, and is back when an act says so", async ({
  page,
}) => {
  const box = { x: 600, y: 330, width: 120, height: 80 };
  await openBoard(page, "rig-hidden", {
    scene: [
      frame("scene", SCENE),
      blue("mouth", box, {
        acts: [
          { at: 0, over: 0 },
          { at: 500, over: 0, seen: false },
          { at: 1500, over: 0 },
        ],
      }),
    ],
  });

  await show(page, 100);
  const there = await picture(page, around(box));
  const first = await seen(page, around(box));
  expect(first.blue.count, "it is there to begin with").toBeGreaterThan(8000);

  await show(page, 600);
  const hidden = await seen(page, around(box));
  expect(hidden.blue.count, "hidden: none of its colour").toBe(0);
  expect(hidden.ink.count, "and none of its line").toBe(0);

  await show(page, 1600);
  expect(differing(await picture(page, around(box)), there), "and it is back, as it was").toBe(0);
});

test("previewing an act shows its pose at rest, writes nothing, and is put back", async ({
  page,
}) => {
  await openBoard(page, "rig-preview", {
    scene: [
      frame("scene", SCENE),
      blue("arm", ARM, { joint: SHOULDER, acts: [{ at: 500, over: 300, turn: -90 }] }),
    ],
  });
  await select(page, ["arm"]);
  const scene = await exported(page);
  const atRest = await picture(page, SWEEP);
  expect((await seen(page, RAISED)).blue.count, "at rest the arm is not up").toBe(0);

  await page.evaluate(() => (window.__drawEngine as unknown as Rig).previewAct(0));
  const posed = { level: await seen(page, LEVEL), raised: await seen(page, RAISED) };
  expect(
    posed.raised.blue.count,
    "the pose: the arm stands up, with no scene played",
  ).toBeGreaterThan(900);
  expect(posed.level.blue.count, "and its colour lies nowhere").toBe(0);
  expect(await exported(page), "a preview writes nothing").toBe(scene);

  await page.evaluate(() => (window.__drawEngine as unknown as Rig).previewAct(null));
  expect(differing(await picture(page, SWEEP), atRest), "put back exactly").toBe(0);
});

test("a click on the middle of a stroke leaves two strokes, the far one pinned to the near", async ({
  page,
}) => {
  // Twenty-one points, 10 apart, level from (500, 420) to (700, 420).
  const points = Array.from({ length: 21 }, (_, index): [number, number] => [index * 10, 0]);
  const line = { x: 490, y: 400, width: 220, height: 40 };
  await openBoard(page, "rig-cut", {
    scene: [frame("scene", SCENE), stroke("arm", 500, 420, points)],
  });
  const whole = await seen(page, line);
  expect(whole.ink.count, "the stroke is painted").toBeGreaterThan(300);

  await select(page, ["arm"]);
  const placed = await page.evaluate(() =>
    (window.__drawEngine as unknown as Rig).setJointAt(600, 420),
  );
  expect(placed, "it was cut").toBe("cut");

  const strokes = (await sceneElements(page)).filter((element) => element.type === "freedraw");
  expect(strokes.length, "two strokes where there was one").toBe(2);
  const near = strokes.find((element) => element.id === "arm")!;
  const far = strokes.find((element) => element.id !== "arm")!;
  expect(far.joint?.to, "the far piece is pinned to the near one").toBe("arm");
  expect([far.x + far.joint!.x, far.y + far.joint!.y], "at the cut").toEqual([600, 420]);
  expect(
    [near.x + near.joint!.x, near.y + near.joint!.y],
    "the near one turns from its own end",
  ).toEqual([500, 420]);
  expect(near.x + near.points!.at(-1)![0], "the near piece ends at the cut").toBe(600);
  expect(far.x + far.points!.at(-1)![0], "and the far piece at the stroke's end").toBe(700);
  expect(
    await page.evaluate(() => (window.__drawEngine as unknown as Rig).getSelection()),
    "the far piece is what is selected, for the next click along it",
  ).toEqual([far.id]);

  // Together they are the stroke there was: it begins where it began, ends where it
  // ended, and is as much ink. How closely is the next spec's.
  await select(page, []);
  const halves = await seen(page, line);
  expect(halves.ink.left, "it begins where it began").toBeCloseTo(whole.ink.left, 0);
  // To a few pixels: its far end is drawn to a faint point, and each piece is simplified
  // for the zoom from its own first sample, which moves where the point fades out.
  expect(Math.abs(halves.ink.right - whole.ink.right), "and ends where it ended").toBeLessThan(6);
  expect(Math.abs(halves.ink.count - whole.ink.count), "as much ink").toBeLessThan(
    whole.ink.count * 0.05,
  );
});

/**
 * How much ink each column of a region holds, left to right: the darkness of its pixels,
 * summed, for columns `slice` pixels wide. A line drawn a fraction of a pixel higher or
 * lower holds the same ink in a column; a nick takes ink out of one and a step puts it in.
 */
async function inkBySlice(page: Page, region: Box, slice = 1): Promise<number[]> {
  await painted(page);
  return page.evaluate(
    ({ x, y, width, height, wide }) => {
      const canvas = document.querySelector("canvas")!;
      const ratio = canvas.width / canvas.getBoundingClientRect().width;
      const columns = Math.round(width * ratio);
      const image = canvas
        .getContext("2d")!
        .getImageData(x * ratio, y * ratio, columns, height * ratio);
      const sums = new Array<number>(Math.ceil(width / wide)).fill(0);
      for (let at = 0; at < image.data.length; at += 4) {
        const across = Math.floor(((at / 4) % columns) / ratio / wide);
        const dark = 255 - Math.max(image.data[at]!, image.data[at + 1]!, image.data[at + 2]!);
        sums[across] = sums[across]! + dark;
      }
      return sums;
    },
    { ...region, wide: slice },
  );
}

/** The largest share by which a slice of `after` holds more or less ink than `before`'s. */
const worstSlice = (before: number[], after: number[]) =>
  Math.max(...before.map((ink, index) => Math.abs(after[index]! - ink) / Math.max(ink, 1)));

/**
 * The strokes a cut has to leave as they were. Each is a row of the board with room
 * above and below, and is cut a third of the way from one of its samples to the next.
 */
const CUT_ROWS = (() => {
  // Drawn by hand, slowly: a sample every two pixels round a curve, two wide.
  const thin = Array.from({ length: 111 }, (_, i): [number, number] => [
    i * 2,
    22 + 22 * Math.sin(i / 21),
  ]);
  // Written by a script: a sample every thirteen pixels, four wide. The quickest a pen
  // goes, so the thinnest its line is.
  const written = Array.from({ length: 17 }, (_, i): [number, number] => [i * 13, 0]);
  // A pen that speeds up and slows down, six wide: its line swells and thins.
  const pen: [number, number][] = [[0, 20]];
  for (let along = 0; along < 220;) {
    along += 2 + 6 * Math.abs(Math.sin((Math.PI * along) / 220));
    pen.push([along, 20 + 20 * Math.sin(along / 60)]);
  }
  return [
    { id: "thin", y: 230, points: thin, strokeWidth: 2, at: 55 },
    { id: "written", y: 330, points: written, strokeWidth: 4, at: 8 },
    { id: "pen", y: 400, points: pen, strokeWidth: 6, at: 24 },
  ];
})();

test("a stroke cut at a joint is drawn as it was: the cut does not show", async ({ page }) => {
  await openBoard(page, "rig-cut-unseen", {
    scene: CUT_ROWS.map((row) => ({
      ...stroke(row.id, 480, row.y, row.points),
      strokeWidth: row.strokeWidth,
      frameId: null,
    })),
  });
  const bandOf = (row: (typeof CUT_ROWS)[number]): Box => ({
    x: 468,
    y: row.y - 16,
    width: 248,
    height: 76,
  });
  const before = new Map<string, number[]>();
  for (const row of CUT_ROWS) before.set(row.id, await inkBySlice(page, bandOf(row)));
  const cuts = new Map<string, number>();
  for (const row of CUT_ROWS) {
    const [from, to] = [row.points[row.at]!, row.points[row.at + 1]!];
    const cut = {
      x: 480 + from[0] + (to[0] - from[0]) / 3,
      y: row.y + from[1] + (to[1] - from[1]) / 3,
    };
    await select(page, [row.id]);
    const placed = await page.evaluate(
      ({ x, y }) => (window.__drawEngine as unknown as Rig).setJointAt(x, y),
      cut,
    );
    expect(placed, `${row.id}: it was cut`).toBe("cut");
    cuts.set(row.id, cut.x);
  }
  // Nothing selected: no frame, no handles, no ring. Only the ink.
  await select(page, []);
  expect(
    (await sceneElements(page)).filter((element) => element.type === "freedraw").length,
    "two strokes where each one was",
  ).toBe(CUT_ROWS.length * 2);

  for (const row of CUT_ROWS) {
    const band = bandOf(row);
    const [was, is] = [before.get(row.id)!, await inkBySlice(page, band)];
    const total = (sums: number[]) => sums.reduce((sum, ink) => sum + ink, 0);
    expect(total(was), `${row.id}: the stroke is painted`).toBeGreaterThan(20_000);
    // Column by column, for twenty pixels either side of the cut.
    const middle = Math.floor(cuts.get(row.id)! - band.x);
    const near = (sums: number[]) => sums.slice(middle - 20, middle + 21);
    // The tolerance, and what it is made of. Each piece is simplified for the zoom from
    // its own first point, so an edge of the line sits up to a third of a pixel from
    // where the whole stroke's sat, anywhere along it: a seventh of a column of a line
    // two wide. And the two pieces end in half turns that lie on each other at the cut,
    // where a canvas darkens an antialiased edge it paints twice: an eighth of the one
    // column the cut is in. A fifth, measured; three tenths allowed. A nick takes seven
    // tenths out of a column, and a piece that starts over at the cut is four tenths
    // wider than the stroke was (measured on a build that keeps nothing past a cut).
    expect(
      worstSlice(near(was), near(is)),
      `${row.id}: no column near the cut holds three tenths more or less ink than it did`,
    ).toBeLessThan(0.3);
    expect(
      Math.abs(total(is) - total(was)) / total(was),
      `${row.id}: and the whole stroke is as much ink, to a twentieth`,
    ).toBeLessThan(0.05);
  }
});

/**
 * Whether a pixel is the accent the editor draws its chrome in: the app's own, `#0a9b61`
 * on a light board and `#2fce8b` on a dark one (`board.css` › `--accent`, handed to the
 * engine by `theme.ts`), alone or thinned into the paper at an edge. Far more green than
 * red, and blue between the two — which the blue of a box, with more blue than green, is
 * not, nor the red of a line, nor the grey of the ink.
 */
const ACCENT = "g - r >= 50 && b - r >= 30 && g - b >= 15";

type At = { x: number; y: number };

/** How many of 48 places round a circle about a point are the accent's colour. */
async function accentRound(page: Page, at: At, radius = 7): Promise<number> {
  await painted(page);
  return page.evaluate(
    ({ x, y, far, accent }) => {
      const canvas = document.querySelector("canvas")!;
      const ratio = canvas.width / canvas.getBoundingClientRect().width;
      const ctx = canvas.getContext("2d")!;
      const is = new Function("r", "g", "b", `return ${accent}`) as (
        r: number,
        g: number,
        b: number,
      ) => boolean;
      let count = 0;
      for (let step = 0; step < 48; step += 1) {
        const angle = (Math.PI * 2 * step) / 48;
        const [px, py] = [x + far * Math.cos(angle), y + far * Math.sin(angle)];
        const pixel = ctx.getImageData(Math.floor(px * ratio), Math.floor(py * ratio), 1, 1).data;
        if (is(pixel[0]!, pixel[1]!, pixel[2]!)) count += 1;
      }
      return count;
    },
    { ...at, far: radius, accent: ACCENT },
  );
}

/**
 * The accent along a straight line, a pixel at a time: the share of it that is the
 * accent's colour, and how many separate runs of it there are.
 */
async function accentAlong(page: Page, from: At, to: At): Promise<{ share: number; runs: number }> {
  await painted(page);
  return page.evaluate(
    ({ a, b, accent }) => {
      const canvas = document.querySelector("canvas")!;
      const ratio = canvas.width / canvas.getBoundingClientRect().width;
      const ctx = canvas.getContext("2d")!;
      const is = new Function("r", "g", "b", `return ${accent}`) as (
        r: number,
        g: number,
        b: number,
      ) => boolean;
      const steps = Math.round(Math.hypot(b.x - a.x, b.y - a.y));
      let [on, runs, last] = [0, 0, false];
      for (let step = 0; step <= steps; step += 1) {
        const [px, py] = [a.x + ((b.x - a.x) * step) / steps, a.y + ((b.y - a.y) * step) / steps];
        const pixel = ctx.getImageData(Math.floor(px * ratio), Math.floor(py * ratio), 1, 1).data;
        const here = is(pixel[0]!, pixel[1]!, pixel[2]!);
        if (here) on += 1;
        if (here && !last) runs += 1;
        last = here;
      }
      return { share: on / (steps + 1), runs };
    },
    { a: from, b: to, accent: ACCENT },
  );
}

const engineCall = <K extends keyof Rig>(page: Page, name: K, ...args: Parameters<Rig[K]>) =>
  page.evaluate(
    ({ method, given }) =>
      (
        (window.__drawEngine as unknown as Record<string, (...all: unknown[]) => unknown>)[
          method
        ] as (...all: unknown[]) => unknown
      ).apply(window.__drawEngine, given),
    { method: name as string, given: args as unknown[] },
  );

test("a selected joint is a ring on the canvas, tied by a dashed line to what holds it", async ({
  page,
}) => {
  const body = { x: 490, y: 380, width: 140, height: 100 };
  const head = { x: 530, y: 260, width: 60, height: 60 };
  // Inside the head, clear of its frame and its handles: (560, 300). The body has no
  // joint of its own, so the head is held by the body's middle, (560, 430).
  const [joint, held] = [
    { x: 560, y: 300 },
    { x: 560, y: 430 },
  ];
  // The stretch of bare paper between the two, below the head's frame and its handle.
  const gap = [
    { x: 560, y: 336 },
    { x: 560, y: 376 },
  ] as const;
  await openBoard(page, "rig-ring", {
    scene: [
      frame("scene", SCENE),
      blue("body", body),
      blue("head", head, { joint: { x: 30, y: 40, to: "body" } }),
    ],
  });
  expect(await accentRound(page, joint), "nothing selected: no ring").toBe(0);

  await select(page, ["head"]);
  expect(await accentRound(page, joint), "the ring, all the way round").toBeGreaterThanOrEqual(42);
  const line = await accentAlong(page, gap[0], gap[1]);
  expect(line.runs, "a dashed line down to what holds it").toBeGreaterThanOrEqual(4);
  expect(line.share, "more gap than a solid line has").toBeLessThan(0.8);
  expect(line.share, "and more line than none").toBeGreaterThan(0.3);
  expect(await accentRound(page, held, 1), "ending in a dot where it is held").toBe(48);

  // As big on the screen at any zoom: three times in about the joint, the ring is the
  // same seven pixels in radius and nothing is where one three times as big would be.
  await engineCall(page, "zoomAt", joint.x, joint.y, 3);
  expect(await accentRound(page, joint), "at 300%, the same ring").toBeGreaterThanOrEqual(42);
  expect(await accentRound(page, joint, 21), "and not one three times the size").toBe(0);
  await engineCall(page, "zoomAt", joint.x, joint.y, 1 / 3);

  // On a dark board, in the dark board's accent.
  await page.getByRole("button", { name: "Open main menu" }).click();
  await page
    .getByRole("radiogroup", { name: "Theme" })
    .getByRole("radio", { name: "Dark" })
    .click();
  await page.getByRole("button", { name: "Open main menu" }).click();
  const paper = (await picture(page, { x: 460, y: 200, width: 1, height: 1 }))[0]!;
  expect(paper & 0xff, "the board went dark").toBeLessThan(100);
  expect(await accentRound(page, joint), "the ring on a dark board").toBeGreaterThanOrEqual(42);

  // The joint taken off: the head is still selected, and there is no ring.
  await engineCall(page, "clearJoint");
  expect(await accentRound(page, joint), "no joint, no ring").toBe(0);
  expect((await accentAlong(page, gap[0], gap[1])).runs, "and no dashed line").toBe(0);
});

test("the ring is on the joint as it is posed, and is not there while a scene is played", async ({
  page,
}) => {
  // An upper arm level from its shoulder at (560, 400) to the elbow at (640, 400), whose
  // act hangs it straight down; and a forearm pinned at the elbow, which goes with it.
  const stick = Array.from({ length: 9 }, (_, index): [number, number] => [index * 10, 0]);
  await openBoard(page, "rig-ring-pose", {
    scene: [
      frame("scene", SCENE),
      {
        ...stroke("upper", 560, 400, stick),
        joint: { x: 0, y: 0 },
        acts: [{ at: 0, over: 0, turn: 90 }],
      } as SceneElement,
      {
        ...stroke("fore", 640, 400, stick),
        joint: { x: 0, y: 0, to: "upper" },
        acts: [{ at: 0, over: 0 }],
      } as SceneElement,
    ],
  });
  const [drawn, posed] = [
    { x: 640, y: 400 },
    { x: 560, y: 480 },
  ];
  await select(page, ["fore"]);
  expect(await accentRound(page, drawn), "at rest, on the elbow as drawn").toBeGreaterThanOrEqual(
    42,
  );
  expect(await accentRound(page, posed), "and nowhere else").toBe(0);

  await engineCall(page, "previewAct", 0);
  expect(
    await accentRound(page, posed),
    "in the pose, on the elbow where the pose has it",
  ).toBeGreaterThanOrEqual(42);
  // Where it was drawn there is still the frame of what is selected, which the ring's
  // circle crosses — but no ring.
  expect(await accentRound(page, drawn), "and not where it was drawn").toBeLessThan(24);
  await engineCall(page, "previewAct", null);
  expect(await accentRound(page, drawn), "the preview over").toBeGreaterThanOrEqual(42);

  // Played, the arm hangs as the pose had it and there is no editor over the show.
  await show(page, 5_000);
  expect(await accentRound(page, posed), "played: no ring on the elbow").toBe(0);
  expect(await accentRound(page, drawn), "nor where it was drawn").toBeLessThan(24);
  expect(
    (await seen(page, { x: 550, y: 410, width: 20, height: 60 })).ink.count,
    "and the arm does hang there, with nothing drawn over it",
  ).toBeGreaterThan(100);
  await rest(page);
  expect(await accentRound(page, drawn), "the show over").toBeGreaterThanOrEqual(42);
});

test("a line of two points, which has no frame, shows its joint like anything else", async ({
  page,
}) => {
  const line = {
    ...rectangleElement("arm", 540, 380),
    type: "line",
    width: 160,
    height: 0,
    points: [
      [0, 0],
      [160, 0],
    ],
    frameId: "scene",
    enter: { kind: "none" },
    // A quarter of the way along it, clear of the handles on its ends and its middle.
    joint: { x: 40, y: 0 },
  } as SceneElement;
  await openBoard(page, "rig-ring-line", { scene: [frame("scene", SCENE), line] });
  const joint = { x: 580, y: 380 };
  await select(page, ["arm"]);
  expect(await accentRound(page, joint), "the ring").toBeGreaterThanOrEqual(40);
  await engineCall(page, "clearJoint");
  // What is left on that circle is the line's own ink, twice, which is not the accent.
  expect(await accentRound(page, joint), "and none without a joint").toBe(0);
});

/** How many pixels of a region are the accent's colour. */
async function accentIn(page: Page, region: Box): Promise<number> {
  await painted(page);
  return page.evaluate(
    ({ x, y, width, height, accent }) => {
      const canvas = document.querySelector("canvas")!;
      const ratio = canvas.width / canvas.getBoundingClientRect().width;
      const image = canvas
        .getContext("2d")!
        .getImageData(x * ratio, y * ratio, width * ratio, height * ratio);
      const is = new Function("r", "g", "b", `return ${accent}`) as (
        r: number,
        g: number,
        b: number,
      ) => boolean;
      let count = 0;
      for (let at = 0; at < image.data.length; at += 4) {
        if (is(image.data[at]!, image.data[at + 1]!, image.data[at + 2]!)) count += 1;
      }
      return count;
    },
    { ...region, accent: ACCENT },
  );
}

test("what a selected joint is pinned to is traced in dashes, and not what merely lies under it", async ({
  page,
}) => {
  // A head whose neck lies over two things: the body, and a scarf across the body's top
  // that is higher in the stack. The topmost thing under the joint is what it is pinned
  // to — here it was pinned to the body by hand — and the board says which.
  const body = { x: 490, y: 380, width: 140, height: 100 };
  const scarf = { x: 470, y: 392, width: 180, height: 16 };
  const head = { x: 530, y: 260, width: 60, height: 60 };
  await openBoard(page, "rig-pinned-to", {
    scene: [
      frame("scene", SCENE),
      blue("body", body),
      blue("scarf", scarf),
      blue("head", head, { joint: { x: 30, y: 40, to: "body" } }),
    ],
  });
  // Down the body's left edge, below the scarf, and along the scarf's bottom edge, clear
  // of the body's sides: each is its own thing's outline and nothing else's.
  const bodyEdge = [
    { x: body.x, y: 420 },
    { x: body.x, y: 470 },
  ] as const;
  const scarfEdge = [
    { x: 474, y: scarf.y + scarf.height },
    { x: 486, y: scarf.y + scarf.height },
  ] as const;
  expect((await accentAlong(page, ...bodyEdge)).runs, "nothing selected: no trace").toBe(0);

  await select(page, ["head"]);
  const traced = await accentAlong(page, ...bodyEdge);
  expect(traced.runs, "the body's own edge, in dashes").toBeGreaterThanOrEqual(4);
  // On the body's dark line a dash's soft ends still read as the accent, so more of the
  // edge does than the four in seven a dash is; a solid trace is all of it.
  expect(traced.share, "more gap than a solid line has").toBeLessThan(0.93);
  expect(traced.share, "and more line than none").toBeGreaterThan(0.3);
  expect((await accentAlong(page, ...scarfEdge)).runs, "the scarf is not what holds it").toBe(0);

  // Pinned to the scarf instead: the trace says so.
  await page.evaluate(() => {
    const engine = window.__drawEngine as unknown as { loadScene(json: string): boolean };
    const scene = JSON.parse((window.__drawEngine as unknown as Rig).exportJson());
    for (const element of scene.elements) if (element.id === "head") element.joint.to = "scarf";
    engine.loadScene(JSON.stringify(scene));
  });
  await select(page, ["head"]);
  expect((await accentAlong(page, ...bodyEdge)).runs, "not the body now").toBe(0);
  expect(
    (await accentAlong(page, ...scarfEdge)).share,
    "the scarf's edge is traced",
  ).toBeGreaterThan(0.2);

  // The two selected together: what holds it is selected, and is traced as selected —
  // solid, with no dashes of its own on top.
  await select(page, ["head", "scarf"]);
  expect((await accentAlong(page, ...scarfEdge)).share, "solid").toBeGreaterThan(0.95);
});

test("a show has no selection drawn over it, and the selection is back when it is let go", async ({
  page,
}) => {
  // A body and an arm that rises, both selected: at rest each is traced in the accent and
  // the two are framed. Played from the panel that used to stay — a second figure, in
  // violet, standing where the first one rests while the first one moved. The body is
  // below and to the left of the shoulder, clear of where the arm lies and where it stands.
  const body = { x: 470, y: 400, width: 100, height: 120 };
  await openBoard(page, "rig-show-bare", {
    scene: [
      frame("scene", SCENE),
      blue("body", body),
      blue("arm", ARM, {
        joint: { ...SHOULDER, to: "body" },
        acts: [{ at: 0, over: 0, turn: -90 }],
      }),
    ],
  });
  const all = { x: SCENE.x + 4, y: SCENE.y + 4, width: SCENE.width - 8, height: SCENE.height - 8 };
  expect(await accentIn(page, all), "nothing selected: no accent on the board").toBe(0);
  await select(page, ["body", "arm"]);
  const selected = await accentIn(page, all);
  expect(selected, "selected: traced, framed, with handles and a joint").toBeGreaterThan(800);

  await show(page, 5_000);
  expect(
    (await page.evaluate(() => (window.__drawEngine as unknown as Rig).getSelection())).sort(),
    "the selection stands",
  ).toEqual(["arm", "body"]);
  expect(await accentIn(page, all), "played: none of it is drawn").toBe(0);
  expect((await seen(page, RAISED)).blue.count, "and the arm is up").toBeGreaterThan(900);
  expect((await seen(page, LEVEL)).blue.count, "with nothing where it rests").toBe(0);

  await rest(page);
  expect(await accentIn(page, all), "let go: the selection is drawn again").toBe(selected);
});

test("a loose thing arrives late and stays attached", async ({ page }) => {
  // The arm rises a quarter turn from 500 ms to 900 ms. A hand is pinned to its far end,
  // (680, 420), and trails 260 ms behind.
  const hand = { x: 680, y: 410, width: 80, height: 20 };
  await openBoard(page, "rig-loose", {
    scene: [
      frame("scene", SCENE),
      blue("arm", ARM, { joint: SHOULDER, acts: [{ at: 500, over: 400, turn: -90 }] }),
      blue("hand", hand, { joint: { x: 0, y: 10, to: "arm", loose: 260 } }),
    ],
  });
  // Half-way, the arm is at 45 degrees and its end at (645, 335). The hand looks back
  // 260 ms, to before the act: it has not turned at all, and lies level from that end.
  // One that did not trail would lie along the arm, up and to the right.
  const level = { x: 690, y: 328, width: 30, height: 14 };
  const along = { x: 678, y: 276, width: 22, height: 22 };
  const joined = { x: 638, y: 328, width: 14, height: 14 };
  await show(page, 700);
  expect((await seen(page, level)).blue.count, "half-way: the hand is still level").toBeGreaterThan(
    300,
  );
  expect((await seen(page, along)).blue.count, "and not yet where the arm points").toBe(0);
  expect(
    (await seen(page, joined)).blue.count,
    "on the end of the arm all the same: it is attached",
  ).toBeGreaterThan(100);

  // Once the arm has been up for longer than the lag, the hand is in line with it:
  // straight above the arm's end, (560, 300), up to (560, 220).
  const above = { x: 552, y: 230, width: 16, height: 60 };
  await show(page, 1400);
  expect((await seen(page, above)).blue.count, "later: in line with the arm").toBeGreaterThan(700);
  expect((await seen(page, level)).blue.count, "and nowhere else").toBe(0);
});

test("an act with a bounce goes past where it ends and comes back to it", async ({ page }) => {
  await openBoard(page, "rig-bounce", {
    scene: [
      frame("scene", SCENE),
      blue("arm", ARM, {
        joint: SHOULDER,
        acts: [{ at: 500, over: 1000, turn: -90, ease: "bounce" }],
      }),
    ],
  });
  // Past straight up, to the left of the shoulder: where the arm is only when it has
  // turned more than a quarter. `1 − e^(−6u)·cos(11u)` is 1.208 at u = 0.24: 109 degrees.
  const past = { x: 505, y: 300, width: 35, height: 45 };
  await show(page, 500 + 240);
  expect(
    (await seen(page, past)).blue.count,
    "a quarter of the way through: past its mark",
  ).toBeGreaterThan(300);
  await show(page, 1500);
  expect((await seen(page, RAISED)).blue.count, "at the end: straight up").toBeGreaterThan(900);
  expect((await seen(page, past)).blue.count, "and not past it").toBe(0);
  const done = await picture(page, SWEEP);
  await show(page, 30_000);
  expect(differing(await picture(page, SWEEP), done), "where it stays").toBe(0);
});

test("acts that start over do: the same picture a cycle on, and another half a cycle on", async ({
  page,
}) => {
  await openBoard(page, "rig-again", {
    scene: [
      frame("scene", SCENE),
      blue("arm", ARM, {
        joint: SHOULDER,
        acts: [{ at: 0, over: 300, turn: -90 }],
        actsEvery: 2000,
      }),
    ],
  });
  // 150 ms in, it is half-way up; a second on it is up; and 150 ms into the next cycle
  // and the one after it is half-way up again.
  await show(page, 150);
  const rising = await picture(page, SWEEP);
  await show(page, 1150);
  expect((await seen(page, RAISED)).blue.count, "half a cycle on: up").toBeGreaterThan(900);
  expect(differing(await picture(page, SWEEP), rising), "which is another picture").toBeGreaterThan(
    500,
  );
  await show(page, 2150);
  expect(differing(await picture(page, SWEEP), rising), "a cycle on: the same picture").toBe(0);
  await show(page, 6150);
  expect(differing(await picture(page, SWEEP), rising), "and three cycles on").toBe(0);
  // It comes back to rest before it starts over.
  await show(page, 1999);
  expect(
    (await seen(page, LEVEL)).blue.count,
    "at the end of a cycle it lies level",
  ).toBeGreaterThan(900);
});

test("a mouth that talks and an eye that blinks change the picture", async ({ page }) => {
  const mouth = { x: 520, y: 300, width: 120, height: 80 };
  const eye = { x: 720, y: 300, width: 120, height: 80 };
  await openBoard(page, "rig-face", {
    scene: [
      frame("scene", SCENE),
      blue("mouth", mouth, { motion: [{ kind: "talk", amount: "big" }] }),
      blue("eye", eye, { motion: [{ kind: "blink" }] }),
    ],
  });
  const blueOf = async (box: Box) => (await seen(page, around(box))).blue.count;
  // The eye: open, and for the last 160 ms of every 3,600 shut to a line.
  await show(page, 3600 * 3 + 1000);
  const open = await blueOf(eye);
  expect(open, "the eye is open").toBeGreaterThan(8000);
  await show(page, 3600 * 4 - 80);
  expect(await blueOf(eye), "and shut for a moment").toBeLessThan(open * 0.25);
  await show(page, 3600 * 4 + 400);
  expect(await blueOf(eye), "and open again").toBe(open);

  // The mouth: a syllable is 170 ms, and it speaks in bursts. Over two seconds it is
  // wide open at some moments, half shut at others, and never still.
  const sizes: number[] = [];
  for (let at = 2000; at < 4000; at += 37) {
    await show(page, at);
    sizes.push(await blueOf(mouth));
  }
  expect(Math.max(...sizes), "open at its widest").toBeGreaterThan(8000);
  expect(Math.min(...sizes), "and well shut at its narrowest").toBeLessThan(
    Math.max(...sizes) * 0.5,
  );
  expect(new Set(sizes).size, "moving, not held").toBeGreaterThan(10);
});

/** The engine's `SWING_MS`, and how far a big and a normal swing turn, in degrees. */
const SWING_MS = 900;
const [BIG_SWING, SWING] = [35, 20];

/** A probe: how far the nearest pixel of one of the two inks is from a place. */
interface Probe {
  ink: "thigh" | "shin";
  x: number;
  y: number;
}

/**
 * For each probe, how far its place is from the nearest pixel of that ink in `region`, in
 * CSS pixels: the thigh is drawn in blue and the shin in red, so the two are told apart
 * where they meet. `Infinity` when there is none of that ink at all.
 */
async function inkNear(page: Page, region: Box, probes: Probe[]): Promise<number[]> {
  await painted(page);
  return page.evaluate(
    ({ region: { x, y, width, height }, probes: asked }) => {
      const canvas = document.querySelector("canvas")!;
      const ratio = canvas.width / canvas.getBoundingClientRect().width;
      const columns = Math.round(width * ratio);
      const image = canvas
        .getContext("2d")!
        .getImageData(x * ratio, y * ratio, columns, Math.round(height * ratio));
      const nearest = asked.map(() => Number.POSITIVE_INFINITY);
      for (let at = 0; at < image.data.length; at += 4) {
        const [r, b] = [image.data[at]!, image.data[at + 2]!];
        const ink = b - r > 50 ? "thigh" : r - b > 50 ? "shin" : null;
        if (ink === null) continue;
        const across = x + ((at / 4) % columns) / ratio;
        const down = y + Math.floor(at / 4 / columns) / ratio;
        asked.forEach((probe, index) => {
          if (probe.ink !== ink) return;
          const away = Math.hypot(across - probe.x, down - probe.y);
          if (away < nearest[index]!) nearest[index] = away;
        });
      }
      return nearest;
    },
    { region, probes },
  );
}

test("a leg with a knee: the thigh turns as one stiff piece and the shin stays on the end of it", async ({
  page,
}) => {
  // A thigh hanging from its hip at (640, 280) to the knee at (640, 360), and a shin from
  // there to the foot at (640, 440): two hand-drawn strokes of nine points each. The thigh
  // swings wide and was told not to bend; the shin is pinned to it at the knee, trails
  // 150 ms behind it and swings stiff itself.
  const down = Array.from({ length: 9 }, (_, index): [number, number] => [0, index * 10]);
  const [hip, length] = [{ x: 640, y: 280 }, 80];
  await openBoard(page, "rig-knee", {
    scene: [
      frame("scene", SCENE),
      {
        ...stroke("thigh", hip.x, hip.y, down),
        strokeColor: "#1971c2",
        joint: { x: 0, y: 0 },
        motion: [{ kind: "swing", amount: "big", stiff: true }],
      } as SceneElement,
      {
        ...stroke("shin", hip.x, hip.y + length, down),
        strokeColor: "#e03131",
        joint: { x: 0, y: 0, to: "thigh", loose: 150 },
        motion: [{ kind: "swing", stiff: true }],
      } as SceneElement,
    ],
  });
  const leg = { x: 500, y: 250, width: 280, height: 240 };
  const turn = (degrees: number, at: number) =>
    degrees * Math.sin((2 * Math.PI * at) / SWING_MS) * (Math.PI / 180);
  /** `far` along a limb hanging from `from`, turned `angle` clockwise from straight down. */
  const along = (from: { x: number; y: number }, angle: number, far: number) => ({
    x: from.x - far * Math.sin(angle),
    y: from.y + far * Math.cos(angle),
  });

  let [widest, mostBent] = [0, 0];
  // Two cycles, 60 ms apart, from once both have taken their swing up.
  for (let at = 600; at <= 600 + 2 * SWING_MS; at += 60) {
    // The thigh: one turn about the hip. The shin: its own swing, on the turn the thigh
    // had 150 ms ago — about the knee, wherever the thigh has it now.
    const thigh = turn(BIG_SWING, at);
    const shin = turn(SWING, at) + turn(BIG_SWING, at - 150);
    const knee = along(hip, thigh, length);
    const [middle, foot] = [along(hip, thigh, length / 2), along(knee, shin, length - 4)];
    await show(page, at);
    const [thighAtKnee, shinAtKnee, thighAtMiddle, shinAtFoot] = await inkNear(page, leg, [
      { ink: "thigh", ...knee },
      { ink: "shin", ...knee },
      { ink: "thigh", ...middle },
      { ink: "shin", ...foot },
    ]);
    // Stiff: the middle of the thigh is on the straight line from the hip to the knee. A
    // thigh that bent has its middle turned two thirds as far, up to nine pixels off it.
    expect(thighAtMiddle, `${at} ms: the thigh is straight`).toBeLessThan(2.5);
    // The knee is closed: both inks are on it, where the turn of the thigh puts it.
    expect(thighAtKnee, `${at} ms: the thigh ends at the knee`).toBeLessThan(4);
    expect(shinAtKnee, `${at} ms: and the shin begins there`).toBeLessThan(4);
    // And the shin is one stiff piece too, hanging from the knee the way it trails.
    expect(shinAtFoot, `${at} ms: the foot is on the end of the shin`).toBeLessThan(4);
    widest = Math.max(widest, Math.abs(knee.x - hip.x));
    mostBent = Math.max(mostBent, Math.abs(shin - thigh));
  }
  expect(widest, "the knee really swings: 80 px at 35 degrees").toBeGreaterThan(40);
  expect(mostBent, "and the leg really bends at it").toBeGreaterThan(0.4);

  // At rest it hangs straight, as it was drawn.
  await rest(page);
  const [kneeAtRest, footAtRest] = await inkNear(page, leg, [
    { ink: "thigh", x: hip.x, y: hip.y + length - 2 },
    { ink: "shin", x: hip.x, y: hip.y + 2 * length - 4 },
  ]);
  expect(kneeAtRest, "at rest the thigh hangs straight down").toBeLessThan(2.5);
  expect(footAtRest, "and so does the shin").toBeLessThan(2.5);
});
