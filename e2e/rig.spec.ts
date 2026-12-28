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
 * Everything here goes through `window.__drawEngine` and nothing else: there is no panel
 * for any of it yet. A moment is put on the board with `setPlayback`, the call the player
 * makes once a frame, so a moment is a picture and not a race against a clock.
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
  setJointAt(x: number, y: number): "set" | "cut" | null;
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

  // Together they are the stroke there was, near enough: it begins where it began, ends
  // within a few pixels of where it ended, and is about as much ink. Not exactly: a
  // freehand stroke's width is worked out along it from its own first sample, and its
  // last sample is drawn short, so each piece is inked as a stroke of its own
  // (`docs/reference/rig.md` › "Known limits").
  await select(page, []);
  const halves = await seen(page, line);
  expect(halves.ink.left, "it begins where it began").toBeCloseTo(whole.ink.left, 0);
  expect(Math.abs(halves.ink.right - whole.ink.right), "and ends where it ended").toBeLessThan(6);
  expect(Math.abs(halves.ink.count - whole.ink.count), "about as much ink").toBeLessThan(
    whole.ink.count * 0.15,
  );
});
