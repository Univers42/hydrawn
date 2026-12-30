import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  camera,
  openBoard,
  pickTool,
  pixelColor,
  sceneElements,
  type Board,
  type SceneElement,
} from "./board.ts";

/**
 * The bucket inside a full scene: a frame holding several hundred strokes, which is every
 * scene of a film. The click lands inside the frame, so the frame owns it, and the whole
 * scene used to be counted before anything was filled: "This region is too complex to
 * fill" for a pond four strokes wide, and, on a lighter scene, a gap of nine units
 * flooded the scene from side to side.
 *
 * The geometry is `engine/crates/draw-engine/tests/ci_bucket_scene.rs`. What is here is
 * the person's half: strokes made with the pen, the click, the one new element, the
 * colour under the pointer and the sentence at the bottom of the screen.
 */

type Place = { x: number; y: number };

/** Canvas pixels, clear of every floating panel; the pond is drawn round its middle. */
const POND = { x: 800, y: 400 };
const RADIUS = 80;
/** The frame, in the same pixels at the zoom the board opens on. */
const FRAME = { x: 450, y: 180, width: 700, height: 460 };
/** The bucket's cap on the segments it counts, `BucketFillOptions`. */
const CAP = 2560;

/** `count` short strokes of twelve points over the frame, none near the pond. */
function grass(count: number): SceneElement[] {
  const out: SceneElement[] = [];
  for (let k = 1; out.length < count; k += 1) {
    // Fractions that spread evenly, and the same on every run.
    const x = FRAME.x + 12 + ((k * 0.754877666) % 1) * (FRAME.width - 24);
    const y = FRAME.y + 34 + ((k * 0.569840296) % 1) * (FRAME.height - 100);
    if (Math.hypot(x - POND.x, y - POND.y) < RADIUS + 34) continue;
    const lean = (k % 7) - 3;
    out.push({
      id: `grass-${k}`,
      type: "freedraw",
      x,
      y,
      width: Math.abs(lean),
      height: 17,
      angle: 0,
      strokeColor: "#2f9e44",
      backgroundColor: "transparent",
      fillStyle: "solid",
      strokeWidth: 1,
      strokeStyle: "solid",
      roughness: 0,
      opacity: 100,
      roundness: null,
      seed: k,
      version: 1,
      versionNonce: k,
      updated: 0,
      isDeleted: false,
      frameId: "scene",
      points: Array.from({ length: 12 }, (_, i) => [(lean * i) / 11, (-17 * i) / 11]),
    } as unknown as SceneElement);
  }
  return out;
}

const frame = {
  id: "scene",
  type: "frame",
  ...FRAME,
  angle: 0,
  strokeColor: "#bbb",
  backgroundColor: "transparent",
  fillStyle: "solid",
  strokeWidth: 2,
  strokeStyle: "solid",
  roughness: 0,
  opacity: 100,
  roundness: null,
  seed: 1,
  version: 1,
  versionNonce: 1,
  updated: 0,
  isDeleted: false,
  name: "Pond",
} as unknown as SceneElement;

async function openScene(page: Page, strokes: number): Promise<Board> {
  const board = await openBoard(page, "e2e", { scene: [frame, ...grass(strokes)] });
  expect(await camera(page), "one unit of the board is one pixel").toMatchObject({
    x: 0,
    y: 0,
    scale: 1,
  });
  const segments = (await sceneElements(page)).reduce(
    (sum, el) => sum + Math.max(0, (el.points?.length ?? 0) - 1),
    0,
  );
  expect(segments > CAP, "over the bucket's cap, or not").toBe(strokes > 300);
  return board;
}

const nextFrame = (page: Page) =>
  page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => done())));

/** One stroke of the pen: press, one move a frame, release. */
async function drawn(page: Page, board: Board, places: readonly Place[]): Promise<void> {
  await page.mouse.move(board.box.x + places[0]!.x, board.box.y + places[0]!.y);
  await page.mouse.down();
  for (const place of places.slice(1)) {
    await page.mouse.move(board.box.x + place.x, board.box.y + place.y);
    await nextFrame(page);
  }
  // The pen trails the pointer: rest where the stroke ends, as a hand does.
  for (let still = 0; still < 8; still += 1) {
    const end = places[places.length - 1]!;
    const wobble = still % 2 === 0 ? 0.5 : 0;
    await page.mouse.move(board.box.x + end.x + wobble, board.box.y + end.y);
    await nextFrame(page);
  }
  await page.mouse.up();
}

/** The pond in three pen strokes round its middle, with one opening `gap` wide at its right. */
async function pond(page: Page, board: Board, gap: number): Promise<void> {
  await pickTool(page, "Draw");
  const half = gap / 2 / RADIUS;
  const third = (Math.PI * 2) / 3;
  // Where two strokes meet they cross by a little, as a hand's do. At the opening they do not.
  const over = 0.12;
  const arcs = [
    [half, third + over],
    [third - over, 2 * third + over],
    [2 * third - over, Math.PI * 2 - half],
  ] as const;
  for (const [from, to] of arcs) {
    const steps = 26;
    await drawn(
      page,
      board,
      Array.from({ length: steps + 1 }, (_, i) => {
        const angle = from + ((to - from) * i) / steps;
        return { x: POND.x + RADIUS * Math.cos(angle), y: POND.y + RADIUS * Math.sin(angle) };
      }),
    );
  }
}

async function bucketAt(page: Page, board: Board, at: Place): Promise<void> {
  await pickTool(page, "Bucket fill");
  const panel = page.getByRole("complementary", { name: "Style inspector" });
  await panel.getByRole("button", { name: "Red, shade 2" }).click();
  await page.mouse.click(board.box.x + at.x, board.box.y + at.y);
}

/** The area a ring of points holds (shoelace). */
function area(points: readonly (readonly number[])[]): number {
  let sum = 0;
  for (let i = 1; i < points.length; i += 1) {
    const [ax, ay] = points[i - 1]!;
    const [bx, by] = points[i]!;
    sum += ax! * by! - bx! * ay!;
  }
  return Math.abs(sum / 2);
}

const POND_AREA = Math.PI * RADIUS * RADIUS;

const paint = async (page: Page) =>
  (await sceneElements(page)).filter((el) => el.backgroundColor === "#ffc9c9");

async function expectPondFilled(page: Page): Promise<void> {
  await expect.poll(async () => (await paint(page)).length, "one new element").toBe(1);
  const [fill] = await paint(page);
  expect(fill!.type).toBe("line");
  expect(fill!.frameId, "it belongs to the scene").toBe("scene");
  expect(area(fill!.points!), "the pond, not the scene").toBeGreaterThan(POND_AREA * 0.93);
  expect(area(fill!.points!)).toBeLessThan(POND_AREA * 1.07);
  await nextFrame(page);
  await nextFrame(page);
  expect(await pixelColor(page, POND.x, POND.y), "the colour under the pointer").toEqual([
    255, 201, 201,
  ]);
  expect(await pixelColor(page, FRAME.x + 6, FRAME.y + 440), "not the scene's paper").toEqual([
    255, 255, 255,
  ]);
}

const FULL = 700;
const LIGHT = 60;
const DENSE = 3300;

test.describe("the bucket inside a scene", () => {
  test("a click in a shape of a full scene fills that shape", async ({ page }) => {
    const board = await openScene(page, FULL);
    await pond(page, board, -8);
    await bucketAt(page, board, POND);

    await expectPondFilled(page);
    await expect(page.getByRole("status"), "success is not news").toHaveCount(0);
  });

  test("and so it does in a drawing five times as dense", async ({ page }) => {
    // The next box after one that is too small for the pond is over the cap.
    const board = await openScene(page, DENSE);
    await pond(page, board, -8);
    await bucketAt(page, board, POND);

    await expectPondFilled(page);
  });

  for (const [size, strokes] of [
    ["a full", FULL],
    ["a light", LIGHT],
  ] as const) {
    test(`a shape with a gap in ${size} scene is filled, and she is told`, async ({ page }) => {
      const board = await openScene(page, strokes);
      await pond(page, board, 16);
      await bucketAt(page, board, POND);

      await expect(page.getByRole("status")).toHaveText(
        "Closed a gap to fill here. Undo if that is not what you meant.",
      );
      await expectPondFilled(page);

      await page.keyboard.press("ControlOrMeta+z");
      await expect.poll(async () => (await paint(page)).length, "undo takes it back").toBe(0);
    });
  }

  test("a shape left wide open is not filled, and says so", async ({ page }) => {
    const board = await openScene(page, FULL);
    await pond(page, board, 40);
    await bucketAt(page, board, POND);

    await expect(page.getByRole("status")).toHaveText("This area is open. Close the gap.");
    expect(await paint(page)).toHaveLength(0);
  });

  test("the bare paper of a full scene still says it is too much", async ({ page }) => {
    const board = await openScene(page, FULL);
    await bucketAt(page, board, { x: POND.x, y: FRAME.y + 440 });

    await expect(page.getByRole("status")).toHaveText("This region is too complex to fill.");
    expect(await paint(page)).toHaveLength(0);
  });

  test("the bare paper of a light scene is filled to its edges", async ({ page }) => {
    const board = await openScene(page, LIGHT);
    await bucketAt(page, board, { x: POND.x, y: FRAME.y + 440 });

    await expect.poll(async () => (await paint(page)).length).toBe(1);
    const [fill] = await paint(page);
    expect(fill!.width).toBeCloseTo(FRAME.width, 0);
    expect(fill!.height).toBeCloseTo(FRAME.height, 0);
    await expect(page.getByRole("status")).toHaveCount(0);
  });
});
