import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  clickElement,
  openBoard,
  rectangleElement,
  sceneElements,
  type SceneElement,
} from "./board.ts";
import {
  drawnPicture,
  pictureScene,
  planOf,
  regionMarks,
  regionPixels,
  showAt,
  slopedPicture,
} from "./pictures.ts";

/**
 * Drawn in, not faded in (`docs/reference/playback.md` › "How a thing is drawn in").
 *
 * The engine proves the geometry (`ci_drawn_in.rs`, `ci_playback.rs`): where the marker has
 * been, which letters are written, which scenes are still blank. Only the canvas shows what
 * a person sees, and the fault these guard against was only ever visible there — a colour
 * coming up as a tint, a label as a grey ghost, a frame's border in the film.
 *
 * Each moment is put on the board with `setPlayback`, the call the player makes once a
 * frame, so a moment is a picture and not a race against a clock.
 */

type Box = { x: number; y: number; width: number; height: number };

/**
 * How long a shape takes to be drawn, and a letter to be written: the engine's
 * `SHAPE_DRAW_MS` and `TEXT_MS_PER_CHAR` (`scene/playback.rs`). Each test checks them
 * against the engine's own plan before it trusts a moment worked out from them.
 */
const SHAPE_MS = 450;
const LETTER_MS = 30;

const drawMs = (page: Page) => page.evaluate(() => window.__drawEngine!.scenePlan()[0]!.drawMs);

const frame = (id: string, box: Box, step: number): SceneElement =>
  ({
    ...rectangleElement(id, box.x, box.y),
    ...box,
    type: "frame",
    name: id,
    pathStep: step,
  }) as SceneElement;

/** A plain blue box in a scene: clean edges, so a pixel is the colour, the line or paper. */
const blue = (
  id: string,
  box: Box,
  scene: string,
  more: Partial<SceneElement> = {},
): SceneElement =>
  ({
    ...rectangleElement(id, box.x, box.y),
    ...box,
    backgroundColor: "#a5d8ff",
    fillStyle: "solid",
    frameId: scene,
    ...more,
  }) as SceneElement;

function show(page: Page, scene: string, at: number): Promise<void> {
  return page.evaluate(
    ([id, t]) =>
      (
        window.__drawEngine as unknown as { setPlayback(frame: string, t: number): void }
      ).setPlayback(id as string, t as number),
    [scene, at] as const,
  );
}

const rest = (page: Page) =>
  page.evaluate(() =>
    (window.__drawEngine as unknown as { clearPlayback(): void }).clearPlayback(),
  );

/** What the pixels of a region are: the box's blue, dark ink, grey chrome, or paper. */
async function pixels(page: Page, region: Box) {
  // Two frames, so the picture asked for is the one read.
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  return page.evaluate(({ x, y, width, height }) => {
    const canvas = document.querySelector("canvas")!;
    const ratio = canvas.width / canvas.getBoundingClientRect().width;
    const image = canvas
      .getContext("2d")!
      .getImageData(x * ratio, y * ratio, width * ratio, height * ratio);
    const count = { blue: 0, tint: 0, dark: 0, grey: 0, paper: 0, all: 0 };
    for (let at = 0; at < image.data.length; at += 4) {
      const [r, g, b, a] = [
        image.data[at]!,
        image.data[at + 1]!,
        image.data[at + 2]!,
        image.data[at + 3]!,
      ];
      count.all += 1;
      const near = (value: number, want: number) => Math.abs(value - want) <= 6;
      if (a < 16 || (r > 248 && g > 248 && b > 248)) count.paper += 1;
      else if (near(r, 165) && near(g, 216) && near(b, 255)) count.blue += 1;
      else if (r < 110 && g < 110 && b < 110) count.dark += 1;
      else if (b > r + 20 && b > 200) count.tint += 1;
      else count.grey += 1;
    }
    return count;
  }, region);
}

test("a colour is laid in at full strength, sweep by sweep, and is never a tint of itself", async ({
  page,
}) => {
  const box = { x: 520, y: 260, width: 320, height: 220 };
  await openBoard(page, "drawn", {
    scene: [
      frame("scene", { x: 440, y: 190, width: 480, height: 360 }, 0),
      blue("box", box, "scene"),
    ],
  });
  // Inside the outline, clear of the line.
  const inside = { x: box.x + 14, y: box.y + 14, width: box.width - 28, height: box.height - 28 };

  expect(await drawMs(page), "a shape's entrance").toBe(SHAPE_MS);

  // Four fifths in, the marker is about half-way across it.
  await show(page, "scene", SHAPE_MS * 0.8);
  const half = await pixels(page, inside);
  expect(half.blue / half.all, "part of it is the colour, whole").toBeGreaterThan(0.2);
  expect(half.paper / half.all, "and part of it is still paper").toBeGreaterThan(0.15);
  expect(
    half.tint / half.all,
    "almost none of it is in between: a tint is a fade, the edge of a sweep is a pixel wide",
  ).toBeLessThan(0.06);

  // Earlier there is less of it, later more, and at the end all of it.
  await show(page, "scene", SHAPE_MS * 0.66);
  const early = await pixels(page, inside);
  expect(early.blue).toBeLessThan(half.blue);
  expect(early.tint / early.all).toBeLessThan(0.06);
  await show(page, "scene", 10_000);
  const done = await pixels(page, inside);
  expect(done.blue / done.all).toBeGreaterThan(0.98);
});

test("a label is written once its shape is drawn: none of it before, some, then all", async ({
  page,
}) => {
  const box = { x: 520, y: 260, width: 320, height: 220 };
  const label = {
    ...rectangleElement("label", 590, 357),
    type: "text",
    width: 180,
    height: 25,
    text: "Hello, traveller",
    originalText: "Hello, traveller",
    fontSize: 20,
    fontFamily: 5,
    textAlign: "center",
    verticalAlign: "middle",
    containerId: "box",
    frameId: "scene",
  } as unknown as SceneElement;
  await openBoard(page, "drawn", {
    scene: [
      frame("scene", { x: 440, y: 190, width: 480, height: 360 }, 0),
      blue("box", box, "scene", { boundTextId: "label" } as Partial<SceneElement>),
      label,
    ],
  });
  await page.evaluate(() => document.fonts.load('20px "Excalifont"'));
  // Where the words are: the middle band of the box, clear of its outline.
  const words = { x: box.x + 20, y: box.y + 80, width: box.width - 40, height: 60 };

  await rest(page);
  const whole = await pixels(page, words);
  expect(whole.dark, "at rest the label is there").toBeGreaterThan(40);

  // While the box is still being drawn there is not a ghost of it.
  expect(await drawMs(page), "the shape, then sixteen letters").toBe(SHAPE_MS + 16 * LETTER_MS);
  await show(page, "scene", SHAPE_MS - 30);
  expect((await pixels(page, words)).dark, "nothing written before the shape is drawn").toBe(0);

  // A third of the way through its sixteen letters, a part of it is written.
  await show(page, "scene", SHAPE_MS + 16 * LETTER_MS * 0.33);
  const some = (await pixels(page, words)).dark;
  expect(some).toBeGreaterThan(0);
  expect(some, "and not the whole of it").toBeLessThan(whole.dark * 0.7);

  await show(page, "scene", 10_000);
  expect((await pixels(page, words)).dark).toBe(whole.dark);
});

test("while a scene is played its frame has no border and no name, and the scene after it is blank", async ({
  page,
}) => {
  const one = { x: 450, y: 230, width: 300, height: 240 };
  const two = { x: 800, y: 230, width: 300, height: 240 };
  const inOne = { x: 500, y: 290, width: 200, height: 120 };
  const inTwo = { x: 850, y: 290, width: 200, height: 120 };
  await openBoard(page, "drawn", {
    scene: [
      frame("one", one, 0),
      frame("two", two, 1),
      blue("a", inOne, "one"),
      blue("b", inTwo, "two"),
    ],
  });
  // A strip along a frame's top edge, the place its name is written, and a box's middle.
  const edge = (box: Box) => ({ x: box.x + 30, y: box.y - 3, width: box.width - 60, height: 6 });
  const name = (box: Box) => ({ x: box.x, y: box.y - 26, width: 70, height: 20 });
  const middle = (box: Box) => ({ x: box.x + 40, y: box.y + 30, width: 120, height: 60 });
  const marks = async (region: Box) => {
    const found = await pixels(page, region);
    return found.all - found.paper;
  };

  await rest(page);
  expect(await marks(edge(one)), "at rest a frame has its border").toBeGreaterThan(50);
  expect(await marks(name(one)), "and its name").toBeGreaterThan(10);

  // Scene one, long after it is drawn: its box is there, and nothing of the frames is.
  await show(page, "one", 10_000);
  expect((await pixels(page, middle(inOne))).blue, "the scene being played").toBeGreaterThan(1000);
  for (const box of [one, two]) {
    expect(await marks(edge(box)), "no border while playing").toBe(0);
    expect(await marks(name(box)), "no name while playing").toBe(0);
  }
  expect(await marks(middle(inTwo)), "the scene after it is still blank paper").toBe(0);

  // Scene two: the one before it stays as it was drawn.
  await show(page, "two", 10_000);
  expect((await pixels(page, middle(inOne))).blue).toBeGreaterThan(1000);
  expect((await pixels(page, middle(inTwo))).blue).toBeGreaterThan(1000);

  await rest(page);
  expect(await marks(edge(two)), "and out of the show the frames are back").toBeGreaterThan(50);
});

// --- A picture is drawn in (`docs/reference/playback.md` › "A picture is drawn in") ----------

const PICTURE_SCENE = { x: 440, y: 190, width: 680, height: 380 };
const PICTURE_BOX = { x: 480, y: 230, width: 600, height: 300 };
/** A region of the picture, given in the picture's own pixels: it is on the board 1 to 1. */
const inPicture = (x: number, y: number, width: number, height: number): Box => ({
  x: PICTURE_BOX.x + x,
  y: PICTURE_BOX.y + y,
  width,
  height,
});
/** The picture, clear of its own edge. */
const WHOLE_PICTURE = inPicture(4, 4, 592, 292);

test("a picture is drawn in along its own lines, each at full strength, and ends as it was", async ({
  page,
}) => {
  // Two thick lines, the left one first as a page is read.
  const dataUrl = await drawnPicture(page, { width: 600, height: 300 }, [
    { from: [60, 150], to: [240, 150], width: 10 },
    { from: [360, 150], to: [540, 150], width: 10 },
  ]);
  await openBoard(page, "drawn", { scene: pictureScene(dataUrl, PICTURE_SCENE, PICTURE_BOX) });
  await planOf(page);
  const left = inPicture(50, 130, 200, 40);
  const right = inPicture(350, 130, 200, 40);

  await rest(page);
  const whole = await regionMarks(page, left);
  expect(whole.dark, "setup: at rest the left line is there").toBeGreaterThan(1200);
  const atRest = await regionPixels(page, WHOLE_PICTURE);

  // A third of the way: the pen is on the left line, and has not been near the right.
  const draw = await drawMs(page);
  await showAt(page, "scene", draw * 0.3);
  const early = await regionMarks(page, left);
  expect(early.dark, "some of the left line is drawn").toBeGreaterThan(300);
  expect(early.dark, "and not all of it").toBeLessThan(whole.dark * 0.9);
  const untouched = await regionMarks(page, right);
  expect(untouched.paper, "the right line is not there at all: no tint of it").toBe(untouched.all);

  // Two thirds: the left line is whole, the right one under way.
  await showAt(page, "scene", draw * 0.66);
  expect((await regionMarks(page, left)).dark, "the left line, whole").toBe(whole.dark);
  const later = await regionMarks(page, right);
  expect(later.dark).toBeGreaterThan(200);
  expect(later.dark).toBeLessThan(whole.dark * 0.9);

  // And what ends on the board is the picture as it was, pixel for pixel.
  await showAt(page, "scene", draw + 1000);
  expect(await regionPixels(page, WHOLE_PICTURE)).toEqual(atRest);
});

test("a picture with no lines to it is scribbled in from the top, and ends as it was", async ({
  page,
}) => {
  const dataUrl = await slopedPicture(page, { width: 600, height: 300 });
  await openBoard(page, "drawn", { scene: pictureScene(dataUrl, PICTURE_SCENE, PICTURE_BOX) });
  // Told a photograph: a plan that says so, and no lines in it.
  expect((await planOf(page)).length, "a plan with no lines").toBeLessThan(24);
  await rest(page);
  const atRest = await regionPixels(page, WHOLE_PICTURE);
  const top = inPicture(40, 8, 520, 24);
  const bottom = inPicture(40, 268, 520, 24);

  const draw = await drawMs(page);
  await showAt(page, "scene", draw * 0.45);
  const uncovered = await regionMarks(page, top);
  expect(uncovered.other, "the marker has been across the top: it is the picture").toBe(
    uncovered.all,
  );
  const covered = await regionMarks(page, bottom);
  expect(covered.paper, "and not yet across the bottom: it is paper").toBe(covered.all);

  await showAt(page, "scene", draw + 1000);
  expect(await regionPixels(page, WHOLE_PICTURE)).toEqual(atRest);
});

test("a traced picture — flat colours in a group — is scribbled in as one, not laid down patch by patch", async ({
  page,
}) => {
  const patch = (id: string, x: number, colour: string): SceneElement =>
    ({
      ...rectangleElement(id, x, 250),
      type: "line",
      width: 200,
      height: 260,
      points: [
        [0, 0],
        [200, 0],
        [200, 260],
        [0, 260],
        [0, 0],
      ],
      strokeColor: "transparent",
      backgroundColor: colour,
      fillStyle: "solid",
      roughness: 0,
      roundness: null,
      groupIds: ["traced"],
      frameId: "scene",
    }) as SceneElement;
  await openBoard(page, "drawn", {
    scene: [
      frame("scene", PICTURE_SCENE, 0),
      patch("a", 520, "#a5d8ff"),
      patch("b", 760, "#ffc9c9"),
    ],
  });
  const draw = await drawMs(page);
  // Half way, the marker has crossed the top of both and the foot of neither.
  await showAt(page, "scene", draw * 0.45);
  for (const [id, x] of [
    ["a", 520],
    ["b", 760],
  ] as const) {
    const head = await regionMarks(page, { x: x + 30, y: 256, width: 140, height: 20 });
    expect(head.other, `the top of ${id} is uncovered`).toBe(head.all);
    const foot = await regionMarks(page, { x: x + 30, y: 484, width: 140, height: 20 });
    expect(foot.paper, `the foot of ${id} is still covered`).toBe(foot.all);
  }
});

test("the Order row says which of a picture's lines is drawn first, and is not there for a scribbled one", async ({
  page,
}) => {
  // One line top right, one bottom left: as a page is read the top one comes first.
  const dataUrl = await drawnPicture(page, { width: 600, height: 300 }, [
    { from: [360, 60], to: [540, 60], width: 10 },
    { from: [60, 240], to: [240, 240], width: 10 },
  ]);
  const board = await openBoard(page, "drawn", {
    scene: pictureScene(dataUrl, PICTURE_SCENE, PICTURE_BOX),
  });
  await planOf(page);
  const topRight = inPicture(350, 40, 200, 40);
  const bottomLeft = inPicture(50, 220, 200, 40);
  const draw = await drawMs(page);
  await showAt(page, "scene", draw * 0.3);
  expect((await regionMarks(page, topRight)).dark, "as it comes: the top line").toBeGreaterThan(
    300,
  );
  expect((await regionMarks(page, bottomLeft)).dark).toBe(0);
  await rest(page);

  await clickElement(board, 1);
  const panel = page.getByRole("complementary", { name: "Style inspector" });
  const order = panel.getByRole("group", { name: "The order the picture is drawn in" });
  await expect(order.getByRole("button")).toHaveText([
    "As it comes",
    "Left to right",
    "Top to bottom",
    "Outside in",
  ]);
  await expect(order.getByRole("button", { name: "As it comes" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await order.getByRole("button", { name: "Left to right" }).click();
  await expect(order.getByRole("button", { name: "Left to right" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const stored = async () => (await sceneElements(page)).find((el) => el.id === "picture")!.enter;
  expect(await stored()).toEqual({ order: "across" });

  // And on the board: now the left line is first.
  await showAt(page, "scene", draw * 0.3);
  expect((await regionMarks(page, bottomLeft)).dark, "left to right").toBeGreaterThan(300);
  expect((await regionMarks(page, topRight)).dark).toBe(0);
  await rest(page);

  // Faded in, a picture is not drawn, and has no order to be drawn in.
  await panel
    .getByRole("group", { name: "How it enters" })
    .getByRole("button", { name: "Fade" })
    .click();
  await expect(order).toHaveCount(0);
  await panel
    .getByRole("group", { name: "How it enters" })
    .getByRole("button", { name: "Draw" })
    .click();
  await order.getByRole("button", { name: "As it comes" }).click();
  expect(await stored(), "as it comes is what nothing said means; Draw was chosen").toEqual({
    kind: "draw",
  });
});

test("a picture told to be drawn after it was brought in has its plan read then, and the panel says so", async ({
  page,
}) => {
  const dataUrl = await drawnPicture(page, { width: 600, height: 300 }, [
    { from: [60, 150], to: [540, 150], width: 10 },
  ]);
  // Brought in to fade: nothing is drawn, so nothing reads its lines.
  const board = await openBoard(page, "drawn", {
    scene: pictureScene(dataUrl, PICTURE_SCENE, PICTURE_BOX, { enter: { kind: "fade" } }),
  });
  await clickElement(board, 1);
  const panel = page.getByRole("complementary", { name: "Style inspector" });
  const enter = panel.getByRole("group", { name: "How it enters" });
  await expect(enter.getByRole("button", { name: "Fade" })).toHaveAttribute("aria-pressed", "true");
  await expect(panel.getByRole("group", { name: "The order the picture is drawn in" })).toHaveCount(
    0,
  );
  expect(
    (await sceneElements(page)).find((el) => el.id === "picture")!.drawPlan,
    "a picture that fades has no plan",
  ).toBeUndefined();

  await enter.getByRole("button", { name: "Draw" }).click();
  await planOf(page);
  await expect(panel).toContainText("The picture is drawn along its own lines");
  await expect(
    panel.getByRole("group", { name: "The order the picture is drawn in" }),
  ).toBeVisible();
});
