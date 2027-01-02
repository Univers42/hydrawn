import type { Browser, Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  focusBoard,
  openBoard,
  OPEN_CANVAS,
  patchedElements,
  rectangleElement,
  relay,
  sceneElements,
  selection,
  type SceneElement,
  type SelectHandle,
  waitForCameraLanded,
} from "./board.ts";
import { colourFilm, openDownload, type FilmScene } from "./film.ts";
import { regionMarks } from "./pictures.ts";

/**
 * The timeline along the bottom of the board (`docs/reference/band.md`): the film's scenes
 * as blocks as wide as they last, picked, moved, stretched and looked into from there.
 *
 * What it says is measured against the engine (`scenePlan`) and against what is stored, not
 * against itself. No oracle: Excalidraw makes no film.
 */

const band = (page: Page): Locator => page.getByRole("region", { name: "Timeline" });
const zoomBar = (page: Page): Locator =>
  page.getByRole("group", { name: "Zoom and history controls" });
const button = (page: Page): Locator =>
  zoomBar(page).getByRole("button", { name: /^(Show|Close) the timeline/ });
const blocks = (page: Page): Locator => band(page).getByRole("button", { name: /^Scene \d+: / });
const block = (page: Page, number: number): Locator =>
  band(page).getByRole("button", { name: new RegExp(`^Scene ${number}: `) });
const seam = (page: Page, number: number): Locator =>
  band(page).getByRole("button", { name: new RegExp(`^After scene ${number} `) });
const mark = (page: Page): Locator => band(page).getByRole("slider", { name: "Moment shown" });
const ruler = (page: Page): Locator => band(page).locator(".ruler");
const scroller = (page: Page): Locator => band(page).locator(".scroll");
const said = (page: Page): Locator => band(page).getByRole("status");
const inspector = (page: Page): Locator =>
  page.getByRole("complementary", { name: "Style inspector" });

/** A line drawn in as the scene is played: what no dragged end can cut. */
const LINE = {
  ...rectangleElement("line", 200, 300),
  type: "line",
  width: 1200,
  height: 0,
  points: [
    [0, 0],
    [1200, 0],
  ],
} as unknown as SceneElement;

/** A stored loudness curve of a two-second take: it swells and dies four times. */
const CURVE = Buffer.from(
  Array.from({ length: 100 }, (_, at) => Math.round(120 * Math.abs(Math.sin((at * Math.PI) / 25)))),
).toString("base64");

/** Three scenes: a voiced one that glides on, one that is silent, one with a drawing in it. */
const FILM: FilmScene[] = [
  { holdMs: 4000, voiced: true, transition: "fly" },
  { holdMs: 3000 },
  { holdMs: 2500, holds: [LINE] },
];

function filmed(scenes: readonly FilmScene[]): SceneElement[] {
  return colourFilm(scenes).map((element) => {
    const { scene } = element as { scene?: { voice?: object } };
    return scene?.voice
      ? ({ ...element, scene: { ...scene, voice: { ...scene.voice, env: CURVE } } } as SceneElement)
      : element;
  });
}

async function openBand(page: Page, scenes: readonly FilmScene[] = FILM) {
  const board = await openBoard(page, "film", { scene: filmed(scenes) });
  await button(page).click();
  await expect(band(page)).toBeVisible();
  if (scenes.length > 0) await expect(blocks(page)).toHaveCount(scenes.length);
  return board;
}

const plan = (page: Page) => page.evaluate(() => window.__drawEngine!.scenePlan());
/** How long each scene lasts, by its id. */
async function lengths(page: Page): Promise<Record<string, number>> {
  return Object.fromEntries(
    (await plan(page)).map((scene) => [scene.frameId, scene.drawMs + scene.holdMs]),
  );
}
/** The frames in the order they are played. */
async function order(page: Page): Promise<string[]> {
  const frames = (await sceneElements(page)).filter((element) => element.type === "frame");
  const step = (frame: SceneElement) => (frame as { pathStep?: number }).pathStep ?? Infinity;
  return frames.sort((a, b) => step(a) - step(b)).map((frame) => frame.id);
}
const drawing = (page: Page): Promise<string> =>
  page.evaluate(() => window.__drawEngine!.exportJson());
const select = (page: Page, ids: string[]): Promise<void> =>
  page.evaluate((which) => (window.__drawEngine as unknown as SelectHandle).select(which), ids);
const undo = (page: Page): Promise<void> => page.evaluate(() => window.__drawEngine!.undo());

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error(`${String(locator)} has no box`);
  return { ...box, right: box.x + box.width, bottom: box.y + box.height };
}
const middle = async (locator: Locator) => {
  const { x, y, width, height } = await boxOf(locator);
  return { x: x + width / 2, y: y + height / 2 };
};

async function drag(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y?: number },
  { lift = true } = {},
): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y ?? from.y, { steps: 8 });
  if (lift) await page.mouse.up();
}
/** Where a block is taken by its end. */
async function endOf(page: Page, number: number) {
  const { right, y, height } = await boxOf(block(page, number));
  return { x: right - 4, y: y + height / 2 };
}
/** Pixels a second, read off a block and the engine's own length for it. */
async function scale(page: Page): Promise<number> {
  const [first] = await order(page);
  return (await boxOf(block(page, 1))).width / ((await lengths(page))[first!]! / 1000);
}

/** Every moment the engine is shown from here on, and every time the board is put back. */
async function watchMoments(page: Page) {
  await page.evaluate(() => {
    const engine = window.__drawEngine as unknown as Record<string, (...args: unknown[]) => void>;
    const seen: string[] = [];
    Object.assign(window, { __moments: seen });
    const [show, clear] = [engine.setPlayback!.bind(engine), engine.clearPlayback!.bind(engine)];
    engine.setPlayback = (frameId, tMs, showMs) => {
      seen.push(`${String(frameId)} ${String(tMs)}`);
      show(frameId, tMs, showMs);
    };
    engine.clearPlayback = () => {
      seen.push("as drawn");
      clear();
    };
  });
  const last = (): Promise<string | undefined> =>
    page.evaluate(() => (window as unknown as { __moments: string[] }).__moments.at(-1));
  return {
    /** The last of them: to be polled, since a scene with a voice waits for its decoding. */
    last,
    /** The last of them, once the board shows what the mark says. */
    settled: async (): Promise<string> => {
      const said = await mark(page).getAttribute("aria-valuetext");
      await expect(band(page).locator(".mark.up"), `the board is at ${said}`).toBeVisible();
      await expect
        .poll(async () => {
          const [frame] = ((await last()) ?? "").split(" ");
          return (await order(page)).indexOf(frame!) + 1;
        })
        .toBe(Number(/scene (\d+):/.exec(said!)![1]));
      return (await last())!;
    },
  };
}

const apart = (
  a: Awaited<ReturnType<typeof boxOf>>,
  b: Awaited<ReturnType<typeof boxOf>>,
): boolean => a.right <= b.x || b.right <= a.x || a.bottom <= b.y || b.bottom <= a.y;

test("closed, nothing of the board's chrome has moved", async ({ page }) => {
  await openBoard(page, "film", { scene: filmed(FILM) });
  await page.evaluate(() => window.__drawEngine!.setTool("rectangle"));
  await expect(band(page)).toHaveCount(0);
  await expect(button(page)).toHaveAttribute("aria-expanded", "false");
  const bar = await boxOf(zoomBar(page));
  expect([bar.x, bar.bottom]).toEqual([14, 786]);
  const link = await boxOf(page.getByRole("link", { name: "Hydrawn on GitHub" }));
  expect([link.right, link.bottom]).toEqual([1258, 736]);
  await expect(inspector(page)).toHaveCSS("max-height", "calc(100% - 134px)");
});

test("Alt+B and its button open it and close it, and the keys come back to the board", async ({
  page,
}) => {
  const board = await openBoard(page, "film", { scene: filmed(FILM) });
  await focusBoard(board);
  const onBoard = page.getByRole("application");
  await expect(onBoard).toBeFocused();

  await page.keyboard.press("Alt+KeyB");
  await expect(block(page, 1), "opened by a key, it has the keys").toBeFocused();
  await page.keyboard.press("Alt+KeyB");
  await expect(band(page)).toHaveCount(0);
  await expect(onBoard, "and gives them back").toBeFocused();

  await button(page).click();
  await expect(band(page)).toBeVisible();
  await expect(button(page)).toHaveAttribute("aria-expanded", "true");
  await expect(onBoard, "a mouse leaves the keys where they were").toBeFocused();
  await band(page).getByRole("button", { name: "Close the timeline" }).click();
  await expect(band(page)).toHaveCount(0);
  await button(page).click();
  await button(page).click();
  await expect(band(page)).toHaveCount(0);

  // A person who had tabbed into it and shuts it from there is not left nowhere.
  await button(page).click();
  await mark(page).focus();
  await page.keyboard.press("Alt+KeyB");
  await expect(band(page)).toHaveCount(0);
  await expect(onBoard).toBeFocused();
});

test("the palette opens it too", async ({ page }) => {
  const board = await openBoard(page, "film", { scene: filmed(FILM) });
  await focusBoard(board);
  await page.keyboard.press("Control+/");
  await page.keyboard.type("timeline");
  await page.keyboard.press("Enter");
  await expect(band(page)).toBeVisible();
  await expect(block(page, 1)).toBeFocused();
});

test("open, it covers nothing of the chrome, nor of where the board is drawn on", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "drawnosaurus:collabProfile",
      JSON.stringify({ name: "Hana Sato", color: "#1971c2", shape: "arrow" }),
    );
  });
  const board = await openBoard(page, "film", { scene: filmed(FILM), live: relay().join });
  await button(page).click();
  // The board tab, the panel at its tallest.
  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  await expect(band(page)).toBeVisible();
  const strip = await boxOf(band(page));
  for (const [name, part] of [
    ["the zoom bar", zoomBar(page)],
    ["the panel", inspector(page)],
    ["the name chip", page.getByRole("button", { name: /^Your name and cursor/ })],
    ["the GitHub link", page.getByRole("link", { name: "Hydrawn on GitHub" })],
  ] as const) {
    await expect(part).toBeVisible();
    expect(apart(strip, await boxOf(part)), `${name} is under the timeline`).toBe(true);
  }
  expect(strip.y, "and OPEN_CANVAS is still open").toBeGreaterThanOrEqual(
    board.box.y + OPEN_CANVAS.bottom,
  );
  expect(strip.bottom).toBeLessThanOrEqual(800);
  // The panel's foot is reached by its own scroll, not hidden under the band.
  expect((await boxOf(inspector(page))).bottom).toBeLessThanOrEqual((await boxOf(zoomBar(page))).y);
});

test("a block is as wide as its scene lasts, and the total is the Download line's", async ({
  page,
}) => {
  await openBand(page);
  const last = await lengths(page);
  const widths = [];
  for (const [at, id] of (await order(page)).entries()) {
    widths.push((await boxOf(block(page, at + 1))).width / last[id]!);
  }
  for (const [at, wide] of widths.entries()) {
    const ms = last[`scene-${at}`]!;
    expect(Math.abs(wide - widths[0]!) * ms, `scene ${at + 1}, to a pixel`).toBeLessThan(1);
  }
  await expect(block(page, 1)).toHaveAccessibleName("Scene 1: Scene 1, 4.0 s, with a voice");
  await expect(block(page, 2)).toHaveAccessibleName("Scene 2: Scene 2, 3.0 s");

  // The first glides into the second: a gap as wide as the glide lasts.
  const glide =
    ((await boxOf(block(page, 2))).x - (await boxOf(block(page, 1))).right) / widths[0]!;
  expect(glide).toBeGreaterThan(300);
  const scenes = Object.values(last).reduce((sum, ms) => sum + ms, 0);
  const shown = /\/ (\d+):(\d+\.\d)/.exec((await band(page).locator(".time").textContent())!)!;
  const total = (Number(shown[1]) * 60 + Number(shown[2])) * 1000;
  expect(Math.abs(total - scenes - glide), "the glides are in the total").toBeLessThan(120);

  await openDownload(page);
  const line = await inspector(page)
    .getByText(/\d+ × \d+, \d+:\d\d/)
    .first()
    .textContent();
  const [, minutes, seconds] = /, (\d+):(\d\d)/.exec(line!)!;
  expect(Number(minutes) * 60 + Number(seconds)).toBe(Math.round(total / 1000));
});

test("a click picks that scene and writes nothing", async ({ page }) => {
  await openBand(page);
  const before = await drawing(page);
  await block(page, 2).click();
  await expect.poll(() => selection(page)).toEqual(["scene-1"]);
  await expect(block(page, 2)).toHaveAttribute("aria-pressed", "true");
  await expect(block(page, 1)).toHaveAttribute("aria-pressed", "false");
  await undo(page);
  expect(await drawing(page), "no step of undo").toBe(before);
  expect(await patchedElements(page), "nothing saved").toEqual([]);
});

test("the mark dragged along shows each moment, and changes nothing", async ({ page }) => {
  await openBand(page);
  await select(page, ["sheet-0"]);
  const before = await drawing(page);
  const moments = await watchMoments(page);
  const px = await scale(page);
  const first = await boxOf(block(page, 1));
  const second = await boxOf(block(page, 2));
  const y = (await middle(ruler(page))).y;

  await drag(page, { x: first.x + px, y }, { x: first.x + 2 * px });
  const [frame, at] = (await moments.settled()).split(" ");
  expect(frame).toBe("scene-0");
  expect(Math.abs(Number(at) - 2000), "two seconds in").toBeLessThan(30);
  await expect(band(page).locator(".time")).toContainText(/^0:0[12]\.\d \//);

  // And on into the next scene.
  await page.mouse.move(second.x + 1.5 * px, y);
  await page.mouse.down();
  await page.mouse.up();
  const [then, late] = (await moments.settled()).split(" ");
  expect(then).toBe("scene-1");
  expect(Math.abs(Number(late) - 1500)).toBeLessThan(30);

  expect(await drawing(page)).toBe(before);
  expect(await selection(page), "what was selected still is").toEqual(["sheet-0"]);
  expect(await patchedElements(page)).toEqual([]);

  // Escape lets the moment go, and the board is as it is drawn.
  await mark(page).focus();
  await page.keyboard.press("Escape");
  await expect.poll(moments.last).toBe("as drawn");
});

test("a block dragged past another moves its scene, in one step of undo", async ({ page }) => {
  await openBand(page);
  expect(await order(page)).toEqual(["scene-0", "scene-1", "scene-2"]);
  const third = await boxOf(block(page, 3));
  await drag(
    page,
    await middle(block(page, 1)),
    { x: third.x + third.width * 0.8 },
    { lift: false },
  );
  await expect(band(page).locator(".drop"), "where it will land").toBeVisible();
  expect(await order(page), "nothing yet").toEqual(["scene-0", "scene-1", "scene-2"]);
  await page.mouse.up();
  await expect.poll(() => order(page)).toEqual(["scene-1", "scene-2", "scene-0"]);
  await expect(block(page, 3)).toHaveAccessibleName(/^Scene 3: Scene 1,/);
  await expect(said(page)).toHaveText("Now scene 3 of 3");
  expect(await selection(page), "and picks nothing").toEqual([]);
  await undo(page);
  await expect.poll(() => order(page)).toEqual(["scene-0", "scene-1", "scene-2"]);
  await expect(block(page, 1)).toHaveAccessibleName(/^Scene 1: Scene 1,/);
});

test("an end dragged out makes its scene longer, in one step of undo", async ({ page }) => {
  await openBand(page);
  const px = await scale(page);
  const end = await endOf(page, 2);
  await drag(page, end, { x: end.x + 1.5 * px }, { lift: false });
  await expect(band(page).locator(".asked")).toHaveText(/Asks for 4\.[45] s/);
  expect((await lengths(page))["scene-1"], "nothing yet").toBe(3000);
  await page.mouse.up();
  await expect.poll(async () => (await lengths(page))["scene-1"]).toBeGreaterThan(4400);
  expect((await lengths(page))["scene-1"]).toBeLessThan(4600);
  await expect.poll(async () => (await boxOf(block(page, 2))).width / px).toBeGreaterThan(4.4);
  expect(await selection(page), "what is touched is what is selected").toEqual(["scene-1"]);
  await undo(page);
  await expect.poll(async () => (await lengths(page))["scene-1"]).toBe(3000);

  // Brushed and let go where it was, an end writes nothing.
  const before = await drawing(page);
  const again = await endOf(page, 1);
  await drag(page, again, { x: again.x + 2 });
  expect(await drawing(page)).toBe(before);
});

test("an end dragged into the drawing stops at it, and says why", async ({ page }) => {
  await openBand(page);
  const draws = (await plan(page)).find((scene) => scene.frameId === "scene-2")!.drawMs;
  expect(draws, "there is a drawing to stop at").toBeGreaterThan(300);
  await drag(page, await endOf(page, 3), { x: (await boxOf(block(page, 3))).x + 5 });
  await expect.poll(async () => (await lengths(page))["scene-2"]).toBe(draws);
  const px = await scale(page);
  await expect
    .poll(async () => Math.abs((await boxOf(block(page, 3))).width - (draws / 1000) * px))
    .toBeLessThan(1);
  await expect(said(page)).toHaveText(
    `Kept at ${(draws / 1000).toFixed(1)} s: it takes that to draw.`,
  );
});

test("with two scenes selected, only the one whose end is dragged changes", async ({ page }) => {
  await openBand(page);
  await select(page, ["scene-0", "scene-1"]);
  const end = await endOf(page, 2);
  await drag(page, end, { x: end.x + (await scale(page)) });
  await expect.poll(async () => (await lengths(page))["scene-1"]).toBeGreaterThan(3900);
  expect((await lengths(page))["scene-0"]).toBe(4000);
  expect(await selection(page)).toEqual(["scene-1"]);
});

test("the button on a seam turns a cut into a glide and back", async ({ page }) => {
  await openBand(page);
  const total = async (): Promise<number> => {
    const text = (await band(page).locator(".time").textContent())!;
    return Number(/\/ 0:(\d+\.\d)/.exec(text)![1]);
  };
  const cut = await total();
  await seam(page, 2).click();
  await expect(seam(page, 2)).toHaveAccessibleName(
    "After scene 2 the camera glides. Press to cut.",
  );
  const how = async () => (await plan(page)).map((scene) => scene.transition);
  expect(await how()).toEqual(["fly", "fly", "cut"]);
  expect(await total(), "the glide is time").toBeGreaterThan(cut + 0.2);
  await seam(page, 2).click();
  await expect(seam(page, 2)).toHaveAccessibleName("After scene 2 it cuts. Press to glide.");
  expect(await how()).toEqual(["fly", "cut", "cut"]);
  expect(await total()).toBe(cut);
  await undo(page);
  await expect.poll(how).toEqual(["fly", "fly", "cut"]);
});

test("a length changed with a moment up leaves the moment up", async ({ page }) => {
  await openBand(page);
  const px = await scale(page);
  const { x } = await boxOf(block(page, 2));
  const { y } = await middle(ruler(page));
  await page.mouse.click(x + 2 * px, y);
  const moments = await watchMoments(page);
  await seam(page, 2).click();
  const end = await endOf(page, 2);
  await drag(page, end, { x: end.x + px });
  await expect.poll(async () => (await lengths(page))["scene-1"]).toBeGreaterThan(3900);
  const [frame, at] = (await moments.settled()).split(" ");
  expect(frame).toBe("scene-1");
  expect(Math.abs(Number(at) - 2000)).toBeLessThan(30);
  await expect(mark(page)).toHaveAttribute("aria-valuetext", /, scene 2: Scene 2$/);
  // An undo is the board's own write, and leaves the same scene selected: the moment is up
  // still, of the scene as it is now.
  for (const undone of [
    async () => (await lengths(page))["scene-1"] === 3000,
    async () => (await plan(page))[1]!.transition === "cut",
  ]) {
    await undo(page);
    await expect.poll(undone).toBe(true);
    expect(await moments.settled()).toBe(`${frame} ${at}`);
  }

  // Past the end of what the undo leaves, it is the scene's last moment.
  await block(page, 2).focus();
  await page.keyboard.press("Shift+ArrowRight");
  await expect.poll(async () => (await lengths(page))["scene-1"]).toBe(3500);
  await page.mouse.click(x + 3.3 * px, y);
  expect(await moments.settled()).toMatch(/^scene-1 3[23]\d\d$/);
  await undo(page);
  await expect.poll(moments.last).toBe("scene-1 3000");
  await expect(band(page).locator(".mark.up")).toBeVisible();
});

test("an undo that selects something else lets the moment go", async ({ page }) => {
  await openBand(page);
  const px = await scale(page);
  await block(page, 2).click();
  const end = await endOf(page, 2);
  await drag(page, end, { x: end.x + px });
  await select(page, ["sheet-0"]);
  await page.mouse.click((await boxOf(block(page, 2))).x + px, (await middle(ruler(page))).y);
  await expect(band(page).locator(".mark.up")).toBeVisible();
  await undo(page);
  await expect.poll(async () => (await lengths(page))["scene-1"]).toBe(3000);
  await expect(band(page).locator(".mark.up")).toHaveCount(0);
});

/** Where scene `id` is on the screen, across. */
async function across(page: Page, id: string): Promise<{ left: number; right: number }> {
  const { x, scale: zoom } = await waitForCameraLanded(page);
  const frame = (await sceneElements(page)).find((element) => element.id === id)!;
  return { left: frame.x * zoom + x, right: (frame.x + frame.width) * zoom + x };
}

test("the mark dragged out of the scene in hand and back brings the board back with it", async ({
  page,
}) => {
  await openBand(page);
  await block(page, 1).click();
  const [first, third] = [await boxOf(block(page, 1)), await boxOf(block(page, 3))];
  const { y } = await middle(ruler(page));
  await waitForCameraLanded(page);
  await page.mouse.move(first.x + 20, y);
  await page.mouse.down();
  await page.mouse.move(third.x + 40, y, { steps: 6 });
  const away = await across(page, "scene-2");
  expect(away.left, "the third scene is in sight").toBeGreaterThanOrEqual(0);
  expect(away.right).toBeLessThanOrEqual(1280);
  await page.mouse.move(first.x + 60, y, { steps: 6 });
  await page.mouse.up();
  await expect(mark(page)).toHaveAttribute("aria-valuetext", /, scene 1: Scene 1$/);
  const back = await across(page, "scene-0");
  expect(back.left, "and the first again").toBeGreaterThanOrEqual(0);
  expect(back.right).toBeLessThanOrEqual(1280);

  // Picked, and looked at from close by: it is hers to look at a corner of.
  await block(page, 1).click();
  await waitForCameraLanded(page);
  await page.evaluate(() => window.__drawEngine!.zoomAt(700, 300, 4));
  const close = await waitForCameraLanded(page);
  await drag(page, { x: first.x + 20, y }, { x: first.x + 90 });
  await expect(band(page).locator(".mark.up")).toBeVisible();
  expect(await waitForCameraLanded(page)).toEqual(close);
});

/** Counts every sound the page starts from here on. */
async function countSounds(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const count = { started: 0 };
    Object.assign(window, { __sounds: count });
    const { prototype } = AudioBufferSourceNode;
    const real = Object.getOwnPropertyDescriptor(prototype, "start")!.value as (
      ...args: number[]
    ) => void;
    prototype.start = function (this: AudioBufferSourceNode, ...args: number[]) {
      count.started += 1;
      real.apply(this, args);
    };
  });
}
const sounds = (page: Page): Promise<number> =>
  page.evaluate(() => (window as unknown as { __sounds: { started: number } }).__sounds.started);

test("the same moment asked for twice is heard twice, and a write is not heard", async ({
  page,
}) => {
  await countSounds(page);
  await openBoard(page, "film", { scene: filmed(FILM) });
  await select(page, ["scene-0"]);
  await page.getByRole("tab", { name: "Frame" }).click();
  const slider = inspector(page).getByRole("slider", { name: "A moment of the scene" });
  // The timeline has not been opened: this is the panel's own slider.
  await slider.fill("1000");
  await expect.poll(() => sounds(page)).toBe(1);
  await page.keyboard.press("Escape");
  await expect(slider).toHaveValue("4000");
  await slider.fill("1000");
  await expect.poll(() => sounds(page), "the same moment again").toBe(2);

  await button(page).click();
  await expect(band(page).locator(".mark.up")).toBeVisible();
  await seam(page, 1).click();
  await expect(seam(page, 1)).toHaveAccessibleName(/ it cuts\./);
  await expect(band(page).locator(".mark.up")).toBeVisible();
  expect(await sounds(page), "a write says nothing over again").toBe(2);
  const px = await scale(page);
  const at = { x: (await boxOf(block(page, 1))).x + px, y: (await middle(ruler(page))).y };
  await page.mouse.click(at.x, at.y);
  await expect.poll(() => sounds(page)).toBe(3);
  await page.mouse.click(at.x, at.y);
  await expect.poll(() => sounds(page), "nor is a press on the same place silent").toBe(4);
});

/** Something there at once that turns for three seconds: the scene waits for it. */
const TURNING = {
  ...rectangleElement("turning", 300, 300),
  enter: { kind: "none" },
  acts: [{ at: 0, over: 3000, turn: 90 }],
} as unknown as SceneElement;

test("a scene kept long by what still moves in it says that, and is written to once", async ({
  page,
}) => {
  await openBand(page, [{ holdMs: 5000, holds: [TURNING] }]);
  expect((await plan(page))[0]!.drawMs, "nothing is drawn in").toBe(0);
  await drag(page, await endOf(page, 1), { x: (await boxOf(block(page, 1))).x + 40 });
  const kept = await lengths(page).then((all) => all["scene-0"]!);
  expect(kept).toBeGreaterThan(3000);
  await expect(said(page)).toHaveText(
    `Kept at ${(kept / 1000).toFixed(1)} s: something still moves.`,
  );
  // At its floor, a shorter length would change what is stored and nothing that is seen.
  const before = await drawing(page);
  await drag(page, await endOf(page, 1), { x: (await boxOf(block(page, 1))).x + 40 });
  await expect(said(page)).toHaveText(/^Kept at /);
  expect(await drawing(page)).toBe(before);
});

test("a scene kept for the hand that draws it says that, and is written to once", async ({
  page,
}) => {
  await openBand(page, [{ holdMs: 3000, holds: [LINE], timing: { pen: "right" } }]);
  const { drawMs } = (await plan(page))[0]!;
  await drag(page, await endOf(page, 1), { x: (await boxOf(block(page, 1))).x + 5 });
  const kept = (await lengths(page))["scene-0"]!;
  expect(kept, "the hand leaves after the drawing is done").toBeGreaterThan(drawMs + 50);
  await expect(said(page)).toHaveText(
    `Kept at ${(kept / 1000).toFixed(1)} s: the pen is still leaving.`,
  );
  const before = await drawing(page);
  await drag(page, await endOf(page, 1), { x: (await boxOf(block(page, 1))).x + 5 });
  await expect(said(page)).toHaveText(/^Kept at /);
  expect(await drawing(page), "at its floor, nothing is typed").toBe(before);
});

test("a hand picked in the panel makes the blocks longer, and is seen as the mark is dragged", async ({
  page,
}) => {
  // The line alone, on the board's own paper: what is under it is the hand's.
  const film = filmed([{ holdMs: 2500, holds: [LINE] }, { holdMs: 2500 }]).filter(
    (element) => element.id !== "sheet-0",
  );
  const board = await openBoard(page, "film", { scene: film });
  await button(page).click();
  await block(page, 1).click();
  await waitForCameraLanded(page);
  const px = await scale(page);
  const without = (await lengths(page))["scene-0"]!;

  /** The most that is under the line at any moment as the mark goes through the drawing. */
  const seenUnder = async (): Promise<number> => {
    const frame = await page.evaluate(() => {
      const { x, y, scale: by } = window.__drawEngine!.camera;
      return { x, y, by };
    });
    const region = {
      x: board.box.x + frame.x + 200 * frame.by,
      y: board.box.y + frame.y + 400 * frame.by,
      width: 1200 * frame.by,
      height: 500 * frame.by,
    };
    const from = await middle(mark(page));
    const { x } = await boxOf(block(page, 1));
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    let most = 0;
    for (const ms of [300, 500, 700]) {
      await page.mouse.move(x + (ms / 1000) * px, from.y);
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      );
      const { all, paper } = await regionMarks(page, region);
      most = Math.max(most, all - paper);
    }
    await page.mouse.up();
    await page.keyboard.press("Escape");
    return most;
  };
  expect(await seenUnder(), "no hand was asked for").toBe(0);

  await block(page, 1).click();
  await inspector(page)
    .getByRole("group", { name: "What the whole video is seen drawn with" })
    .getByRole("button", { name: "Right hand" })
    .click();
  await expect.poll(async () => (await lengths(page))["scene-0"]).toBeGreaterThan(without + 100);
  const now = (await lengths(page))["scene-0"]!;
  await expect
    .poll(async () => Math.abs((await boxOf(block(page, 1))).width - (now / 1000) * px))
    .toBeLessThan(1);
  await waitForCameraLanded(page);
  expect(await seenUnder(), "an arm under the line").toBeGreaterThan(300);
});

test("an end held at the timeline's edge stops, with its scene still in sight", async ({
  page,
}) => {
  await openBand(page);
  const strip = await boxOf(scroller(page));
  await drag(page, await endOf(page, 3), { x: strip.right + 7 }, { lift: false });
  const left = () => scroller(page).evaluate((el) => el.scrollLeft);
  let before = -1;
  await expect
    .poll(
      async () => {
        const [was, now] = [before, await left()];
        before = now;
        return now > 0 && now === was;
      },
      { timeout: 8000, intervals: [500] },
    )
    .toBe(true);
  const held = await boxOf(block(page, 3));
  expect(held.right, "the scene is still there to be seen").toBeGreaterThan(strip.x);
  await expect(band(page).locator(".asked")).toBeVisible();
  await page.mouse.up();
  const px = (await boxOf(block(page, 3))).width / ((await lengths(page))["scene-2"]! / 1000);
  expect(
    ((await lengths(page))["scene-2"]! / 1000) * px,
    "no longer than what it was and one view more",
  ).toBeLessThan(held.width + strip.width + 20);
});

test("a scene of no length is still clicked and still stretched, and its neighbour too", async ({
  page,
}) => {
  await openBand(page);
  await drag(page, await endOf(page, 2), { x: (await boxOf(block(page, 2))).x - 30 });
  await expect.poll(async () => (await lengths(page))["scene-1"]).toBe(0);
  await expect(said(page), "nothing is drawn in it to keep it").not.toContainText(/Kept|shorter/);

  await block(page, 1).click();
  await block(page, 2).click();
  await expect.poll(() => selection(page)).toEqual(["scene-1"]);
  // The end of the scene before it is that scene's own. A cut between them: they touch.
  await seam(page, 1).click();
  const px = (await boxOf(block(page, 1))).width / 4;
  await block(page, 2).click();
  const first = await endOf(page, 1);
  await drag(page, first, { x: first.x + px });
  await expect.poll(async () => (await lengths(page))["scene-0"]).toBeGreaterThan(4500);
  expect((await lengths(page))["scene-1"]).toBe(0);

  await block(page, 2).click();
  const its = await middle(band(page).locator("[aria-pressed=true] + .end"));
  await drag(page, its, { x: its.x + 2 * px });
  await expect.poll(async () => (await lengths(page))["scene-1"]).toBeGreaterThan(1500);
});

for (const lang of ["en", "fr"]) {
  test(`what it says fits a narrow tablet, in ${lang}`, async ({ page }) => {
    await page.setViewportSize({ width: 620, height: 800 });
    await page.addInitScript((which) => Object.assign(window, { __words: which }), lang);
    // The film is seen drawn by a hand: the first is kept for it, the second for its turning.
    const film = [LINE, TURNING].map((thing) => ({
      holdMs: 5000,
      holds: [thing],
      timing: { pen: "right" },
    }));
    await openBoard(page, "film", { scene: filmed(film) });
    await page.locator(".timeline").click();
    const strip = page.locator("#timeline");
    for (const at of [1, 0]) {
      const scene = strip.locator(".block").nth(at);
      await scene.scrollIntoViewIfNeeded();
      await scene.click();
      const box = await boxOf(scene);
      await drag(page, await middle(strip.locator("[aria-pressed=true] + .end")), { x: box.x + 5 });
      const line = strip.getByRole("status");
      await expect(line).toHaveText(/^(Kept|Reste) .*\d[.,]\d s/);
      const [needs, has] = await line.evaluate((el) => [el.scrollWidth, el.clientWidth]);
      expect(needs!, `"${await line.textContent()}"`).toBeLessThanOrEqual(has!);
    }
  });
}

test("a wheel turned over it goes along the film", async ({ page }) => {
  await openBand(
    page,
    Array.from({ length: 24 }, () => ({ holdMs: 3000 })),
  );
  const { x, y } = await middle(block(page, 2));
  const camera = await waitForCameraLanded(page);
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, 300);
  const left = () => scroller(page).evaluate((el) => el.scrollLeft);
  await expect.poll(left).toBeGreaterThan(200);
  await page.mouse.wheel(0, -600);
  await expect.poll(left).toBe(0);
  expect(await waitForCameraLanded(page), "and the board stays").toEqual(camera);
});

test("a drag let go far from the timeline is given up", async ({ page }) => {
  await openBand(page);
  const before = await drawing(page);
  const line = band(page).locator(".drop");
  const third = await boxOf(block(page, 3));
  for (const from of [await middle(block(page, 1)), await endOf(page, 1)]) {
    await drag(page, from, { x: third.x + 100 }, { lift: false });
    await expect(line).toBeVisible();
    await page.mouse.move(third.x + 100, 300, { steps: 4 });
    await expect(line, "it says so before it is let go").toHaveCount(0);
    await page.mouse.up();
    expect(await drawing(page)).toBe(before);
  }
  // A hand that wanders a little above it has not left it.
  const [first, top] = [await middle(block(page, 1)), (await boxOf(band(page))).y];
  await drag(page, first, { x: third.x + third.width * 0.8, y: top - 20 });
  await expect.poll(() => order(page)).toEqual(["scene-1", "scene-2", "scene-0"]);
});

test("what was done is said, and not once it is no longer so", async ({ page }) => {
  await openBand(page);
  await expect(block(page, 1)).toHaveAttribute("title", "Scene 1: Scene 1, 4.0 s, with a voice");
  await expect(block(page, 1)).toHaveAttribute(
    "aria-keyshortcuts",
    "Alt+ArrowLeft Alt+ArrowRight Shift+ArrowLeft Shift+ArrowRight",
  );
  await block(page, 2).focus();
  await page.keyboard.press("Shift+ArrowRight");
  await expect(said(page)).toHaveText("Scene 2 now lasts 3.5 s");
  await undo(page);
  await expect(said(page)).toHaveText("");
  await seam(page, 2).click();
  await expect(said(page)).toHaveText("The camera now glides after scene 2");
  await seam(page, 2).click();
  await expect(said(page)).toHaveText("It now cuts after scene 2");
  await block(page, 2).focus();
  await page.keyboard.press("Alt+ArrowRight");
  await expect(said(page)).toHaveText("Now scene 3 of 3");
  await undo(page);
  await expect(said(page)).toHaveText("");
});

test("the keys go back to what opened it, and are never nobody's", async ({ page }) => {
  await openBoard(page, "film", { scene: filmed(FILM) });
  await button(page).focus();
  await page.keyboard.press("Enter");
  await expect(band(page)).toBeVisible();
  await band(page).getByRole("button", { name: "Close the timeline" }).focus();
  await page.keyboard.press("Enter");
  await expect(band(page)).toHaveCount(0);
  await expect(button(page)).toBeFocused();

  await page.keyboard.press("Enter");
  await mark(page).focus();
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(band(page)).toHaveCount(0);
  await expect(page.getByRole("application"), "a phone has no timeline").toBeFocused();
});

/** The film open by two people, the second of whom has taken scene 2. */
async function together(page: Page, browser: Browser) {
  const live = relay();
  const scene = filmed(FILM);
  await openBoard(page, "film", { scene, live: live.join });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const other = await context.newPage();
  await openBoard(other, "film", { scene, live: live.join, hash: new URL(page.url()).hash });
  await button(page).click();
  await expect(blocks(page)).toHaveCount(3);
  await select(page, ["sheet-0"]);
  await select(other, ["scene-1"]);
  return { other, close: () => context.close() };
}

test("a scene somebody else has is shown and said to be theirs, and not taken", async ({
  page,
  browser,
}) => {
  const { other, close } = await together(page, browser);
  const notice = page.getByText(/ is working on this/);
  await expect(async () => {
    await seam(page, 2).click();
    await expect(notice).toBeVisible({ timeout: 500 });
  }).toPass();
  await select(page, ["sheet-0"]);
  const before = await drawing(page);
  const third = await boxOf(block(page, 3));
  await block(page, 2).click();
  expect(await selection(page), "what she had is hers still").toEqual(["sheet-0"]);
  await expect(notice).toBeVisible();
  const shown = await across(page, "scene-1");
  expect(shown.left, "it can be looked at").toBeGreaterThanOrEqual(0);
  expect(shown.right).toBeLessThanOrEqual(1280);
  await drag(page, await middle(block(page, 2)), { x: third.x + third.width * 0.8 });
  expect(await drawing(page)).toBe(before);

  // Another scene is moved past it: the film's order is everybody's, and both see it.
  await drag(page, await middle(block(page, 1)), { x: third.x + 5 });
  await expect.poll(() => order(page)).toEqual(["scene-1", "scene-0", "scene-2"]);
  await expect.poll(() => order(other)).toEqual(["scene-1", "scene-0", "scene-2"]);
  expect(await selection(other), "who holds it holds it still").toEqual(["scene-1"]);

  // Made shorter by who holds it while it is looked at, it is looked at still, cut to that.
  const moments = await watchMoments(page);
  const theirs = await boxOf(block(page, 1));
  await page.mouse.click(theirs.x + theirs.width * 0.8, (await middle(ruler(page))).y);
  expect(await moments.settled()).toMatch(/^scene-1 2[34]\d\d$/);
  await other.evaluate(() =>
    (window.__drawEngine as unknown as { setSceneTiming(patch: object): void }).setSceneTiming({
      hold: 1000,
    }),
  );
  await expect.poll(moments.last).toBe("scene-1 1000");
  await expect(band(page).locator(".mark.up")).toBeVisible();
  await close();
});

// The keys are nobody's here: the board has just been opened and only the timeline touched.
for (const what of ["end", "block"] as const) {
  test(`Escape while ${what === "end" ? "an end" : "a block"} is dragged writes nothing and keeps the selection`, async ({
    page,
  }) => {
    await openBand(page);
    await block(page, 1).click();
    const before = await drawing(page);
    const from = what === "end" ? await endOf(page, 1) : await middle(block(page, 1));
    const line = band(page).locator(".drop");
    await drag(page, from, { x: (await boxOf(block(page, 3))).x + 100 }, { lift: false });
    await expect(line).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(line).toHaveCount(0);
    await page.mouse.move(from.x + 200, from.y);
    await page.mouse.up();
    expect(await drawing(page)).toBe(before);
    expect(await selection(page)).toEqual(["scene-0"]);
  });
}

test("thirty scenes scroll inside it, the page does not, and a drag to its edge pulls it", async ({
  page,
}) => {
  const long = Array.from({ length: 30 }, (_, at) => ({ holdMs: 2000 + (at % 4) * 500 }));
  await openBand(page, long);
  const inside = await scroller(page).evaluate((el) => [el.scrollWidth, el.clientWidth]);
  expect(inside[0]!).toBeGreaterThan(inside[1]! * 1.2);
  const page_ = () =>
    page.evaluate(() => {
      const root = document.querySelector(".draw-chrome")!;
      return [document.documentElement.scrollWidth, root.scrollWidth, root.scrollLeft];
    });
  expect(await page_()).toEqual([1280, 1280, 0]);

  const strip = await boxOf(scroller(page));
  await drag(page, await middle(block(page, 1)), { x: strip.right - 6 }, { lift: false });
  await expect
    .poll(() => scroller(page).evaluate((el) => el.scrollLeft), { timeout: 10_000 })
    .toBeGreaterThan(400);
  await page.keyboard.press("Escape");
  await page.mouse.up();

  // Fit shows all of it, and its buttons zoom about what is in view.
  await band(page).getByRole("button", { name: "Show the whole film" }).click();
  await expect
    .poll(() => scroller(page).evaluate((el) => el.scrollWidth - el.clientWidth))
    .toBeLessThanOrEqual(1);
  const narrow = (await boxOf(block(page, 1))).width;
  await band(page).getByRole("button", { name: "Zoom in on the timeline" }).click();
  await expect.poll(async () => (await boxOf(block(page, 1))).width / narrow).toBeCloseTo(1.5, 1);
  await band(page).getByRole("button", { name: "Zoom out on the timeline" }).click();
  await expect.poll(async () => (await boxOf(block(page, 1))).width / narrow).toBeCloseTo(1, 1);
});

test("Ctrl and the wheel zoom it where the pointer is, and not the page", async ({ page }) => {
  // Longer than the band is wide: a film that fits has nowhere to scroll to.
  await openBand(
    page,
    Array.from({ length: 24 }, () => ({ holdMs: 3000 })),
  );
  const second = await middle(block(page, 2));
  const wide = (await boxOf(block(page, 2))).width;
  await page.mouse.move(second.x, second.y);
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -240);
  await page.keyboard.up("Control");
  await expect.poll(async () => (await boxOf(block(page, 2))).width).toBeGreaterThan(wide * 1.2);
  expect(Math.abs((await middle(block(page, 2))).x - second.x)).toBeLessThan(3);
});

test("with no scene it says how to make one, and with one there is no seam", async ({ page }) => {
  await openBand(page, []);
  await expect(band(page)).toContainText("No scenes yet. Each frame you draw (F) becomes a scene.");
  await expect(band(page).getByRole("button", { name: "Show the whole film" })).toHaveCount(0);
  await band(page).getByRole("button", { name: "New presentation…" }).click();
  await expect(page.getByRole("dialog", { name: "New presentation" })).toBeVisible();
  await page.keyboard.press("Escape");

  // A frame drawn with it open is a scene in it.
  const { x, y } = (await page.locator("canvas").first().boundingBox())!;
  await page.evaluate(() => window.__drawEngine!.setTool("frame"));
  await drag(page, { x: x + 520, y: y + 240 }, { x: x + 900, y: y + 460 });
  await expect(blocks(page)).toHaveCount(1);
  await expect(band(page).getByRole("button", { name: /^After scene/ })).toHaveCount(0);
  await block(page, 1).focus();
  for (const key of ["ArrowRight", "ArrowLeft", "Alt+ArrowRight"]) await page.keyboard.press(key);
  await expect(block(page, 1)).toBeFocused();
});

test("a scene's voice is a wave under it, and a scene without one has none", async ({ page }) => {
  await openBand(page);
  const waves = band(page).locator("svg.wave");
  await expect(waves).toHaveCount(1);
  const under = await boxOf(block(page, 1));
  const wave = await boxOf(waves.first());
  expect(Math.abs(wave.x - under.x)).toBeLessThan(3);
  expect(wave.y).toBeGreaterThanOrEqual(under.bottom - 1);
  // Two seconds of voice under four of scene.
  expect(Math.abs(wave.width - under.width / 2)).toBeLessThan(3);
  const bars = await waves.locator("path").getAttribute("d");
  expect(bars!.split("M").length, "the stored curve, a bar every few pixels").toBeGreaterThan(20);
});

test("by its keys alone: open, choose, move, lengthen, and back to the board", async ({ page }) => {
  const board = await openBoard(page, "film", { scene: filmed(FILM) });
  await focusBoard(board);
  await page.keyboard.press("Alt+KeyB");
  await expect(block(page, 1)).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(block(page, 2)).toBeFocused();

  // Its letters are nobody's: from the board, S and G open the pickers of what is selected.
  await select(page, ["sheet-1"]);
  await expect(inspector(page)).toBeVisible();
  await expect(block(page, 2), "a selection made elsewhere leaves the keys").toBeFocused();
  for (const letter of ["s", "g"]) {
    await page.keyboard.press(letter);
    await expect(page.locator(".picker[popover]")).toHaveCount(0);
  }

  await page.keyboard.press("Enter");
  await expect.poll(() => selection(page)).toEqual(["scene-1"]);

  await page.keyboard.press("Alt+ArrowRight");
  await expect.poll(() => order(page)).toEqual(["scene-0", "scene-2", "scene-1"]);
  await expect(block(page, 3), "the focus goes with the scene").toBeFocused();
  await expect(block(page, 3)).toHaveAccessibleName(/: Scene 2,/);
  await page.keyboard.press("Shift+ArrowRight");
  await expect.poll(async () => (await lengths(page))["scene-1"]).toBe(3500);
  await page.keyboard.press("Shift+ArrowLeft");
  await page.keyboard.press("Shift+ArrowLeft");
  await expect.poll(async () => (await lengths(page))["scene-1"]).toBe(2500);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await lengths(page))["scene-1"]).toBe(3000);

  // The focus can be seen, on the block and on what has the keys.
  await expect(block(page, 3)).toHaveCSS("outline-style", "solid");

  const moments = await watchMoments(page);
  await mark(page).focus();
  await page.keyboard.press("Home");
  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect.poll(moments.last).toBe("scene-0 1100");
  await page.keyboard.press("PageDown");
  await expect.poll(moments.last).toBe("scene-2 0");
  await page.keyboard.press("End");
  await expect.poll(moments.last).toBe("scene-1 3000");
  await page.keyboard.press("Escape");
  await expect.poll(moments.last, "first the moment").toBe("as drawn");
  await expect(mark(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("application"), "then the keys").toBeFocused();
  await expect(band(page), "and it stays open").toBeVisible();
  expect(await selection(page), "with what was selected").toEqual(["scene-1"]);
});

test("a press on it, M and Alt+P leave the keys in it, and only Escape takes them home", async ({
  page,
}) => {
  const board = await openBoard(page, "film", { scene: filmed(FILM) });
  await focusBoard(board);
  await page.keyboard.press("Alt+KeyB");
  await expect(block(page, 1)).toBeFocused();

  await band(page).getByRole("button", { name: "Zoom in on the timeline" }).click();
  await expect(block(page, 1), "a press beside it").toBeFocused();
  // On the board M goes to how the selection appears, or says that nothing is selected.
  await page.keyboard.press("m");
  await expect(page.locator(".image-notice")).toHaveCount(0);
  await expect(block(page, 1)).toBeFocused();

  const moments = await watchMoments(page);
  await select(page, ["scene-1"]);
  await page.keyboard.press("Alt+KeyP");
  await expect.poll(moments.last).toMatch(/^scene-1 /);
  await page.keyboard.press("Escape");
  await expect.poll(moments.last, "first the scene being played").toBe("as drawn");
  await expect(band(page).locator(":focus")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("application")).toBeFocused();
  await expect(band(page)).toBeVisible();
  await page.keyboard.press("Alt+KeyB");
  await expect(band(page), "from the board, the same key closes it").toHaveCount(0);
  await expect(page.getByRole("application")).toBeFocused();
});

test("Alt+P plays the scene picked here while the camera was on its way to another", async ({
  page,
}) => {
  await openBand(page);
  await block(page, 1).click();
  await expect.poll(() => selection(page)).toEqual(["scene-0"]);
  await waitForCameraLanded(page);
  const moments = await watchMoments(page);
  const first = await middle(block(page, 1));
  await page.mouse.move(first.x, first.y);
  // To scene 2, with scene 1 still selected; and back to scene 1 before the camera is there.
  await page.keyboard.press("Alt+PageDown");
  await page.mouse.down();
  await page.mouse.up();
  await page.keyboard.press("Alt+KeyP");
  await expect.poll(moments.last).toMatch(/^scene-/);
  expect(await moments.last()).toMatch(/^scene-0 /);
});

test("a scene left by Alt+Page Down or Up is brought back by a look here, and is the one Alt+P plays", async ({
  page,
}) => {
  await openBand(page);
  await block(page, 1).click();
  await expect.poll(() => selection(page)).toEqual(["scene-0"]);
  await waitForCameraLanded(page);
  const moments = await watchMoments(page);
  const { y } = await middle(ruler(page));
  const lookInto = async (number: number, along: number): Promise<void> => {
    await page.mouse.click((await boxOf(block(page, number))).x + along, y);
    await expect(mark(page)).toHaveAttribute(
      "aria-valuetext",
      new RegExp(`, scene ${number}: Scene ${number}$`),
    );
  };
  const inSight = async (id: string): Promise<void> => {
    const at = await across(page, id);
    expect(at.left, `${id} is in sight`).toBeGreaterThanOrEqual(0);
    expect(at.right, `${id} is in sight`).toBeLessThanOrEqual(1280);
  };

  // The scene still selected, from the one the keys went to.
  await page.keyboard.press("Alt+PageDown");
  expect((await across(page, "scene-0")).left, "gone from the first").toBeLessThan(0);
  await lookInto(1, 40);
  await inSight("scene-0");
  await page.keyboard.press("Alt+KeyP");
  await expect(band(page).locator(".mark.up")).toBeVisible();
  await expect.poll(moments.last).toMatch(/^scene-0 /);
  await page.keyboard.press("Alt+KeyP");
  await expect.poll(moments.last).toBe("as drawn");

  // The scene still shown, which is not the one selected.
  await lookInto(2, 40);
  await inSight("scene-1");
  await page.keyboard.press("Alt+PageUp");
  expect((await across(page, "scene-1")).right, "gone from the second").toBeGreaterThan(1280);
  await lookInto(2, 60);
  await inSight("scene-1");
  await page.keyboard.press("Alt+KeyP");
  await expect.poll(moments.last).toMatch(/^scene-1 /);
});

test("Escape lets a moment go from a sentence the cursor was left in, which keeps it", async ({
  page,
}) => {
  const said = filmed(FILM).map((element) =>
    element.id === "scene-0"
      ? ({ ...element, scene: { holdMs: 4000, note: "Once there was a map." } } as SceneElement)
      : element,
  );
  await openBoard(page, "film", { scene: said });
  await button(page).click();
  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  const sentence = inspector(page).getByRole("textbox", { name: "What is said in scene 1" });
  await sentence.click();
  await expect(sentence).toBeFocused();
  const moments = await watchMoments(page);
  const { x } = await boxOf(block(page, 1));
  await page.mouse.click(x + 40, (await middle(ruler(page))).y);
  await expect(band(page).locator(".mark.up")).toBeVisible();
  await expect(sentence, "the timeline takes no focus").toBeFocused();
  await page.keyboard.press("Escape");
  await expect.poll(moments.last).toBe("as drawn");
  await expect(sentence, "one step a press").toBeFocused();
});

test("Tab passes through it: the mark, one scene, its seam, and out", async ({ page }) => {
  await openBand(page);
  await mark(page).focus();
  await page.keyboard.press("Tab");
  await expect(block(page, 1)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(seam(page, 1)).toBeFocused();
  await page.keyboard.press("Tab");
  expect(
    await band(page).evaluate((el) => el.contains(document.activeElement)),
    "thirty scenes are one stop, not thirty",
  ).toBe(false);
});

test("it is gone while presenting and in zen mode, and back after", async ({ page }) => {
  const board = await openBand(page);
  await focusBoard(board);
  await page.keyboard.press("Alt+KeyZ");
  await expect(band(page)).toHaveCount(0);
  await expect(button(page)).toHaveCount(0);
  await page.keyboard.press("Alt+KeyB");
  await expect(band(page), "nor opened from there").toHaveCount(0);
  expect((await boxOf(zoomBar(page))).bottom, "the zoom bar is back down").toBe(786);
  await page.keyboard.press("Alt+KeyZ");
  await expect(band(page)).toBeVisible();

  await page.keyboard.press("Control+Alt+KeyP");
  await expect(page.getByRole("group", { name: "Presentation controls" })).toBeVisible();
  await expect(band(page)).toHaveCount(0);
  await page.getByRole("button", { name: /^Exit/ }).click();
  await expect(band(page)).toBeVisible();
});

for (const theme of ["light", "dark"] as const) {
  test(`it can be read in the ${theme} theme`, async ({ page }) => {
    // What she picked, not the system's: the app is light until she says otherwise.
    await page.addInitScript((mode) => localStorage.setItem("drawnosaurus:theme", mode), theme);
    await openBand(page);
    await expect(page.locator("html.dark")).toHaveCount(theme === "dark" ? 1 : 0);
    await block(page, 1).click();
    const worst = await band(page).evaluate((root) => {
      const canvas = new OffscreenCanvas(1, 1);
      const pen = canvas.getContext("2d", { willReadFrequently: true })!;
      /** The colours laid one over another, from the page up, as what is seen. */
      const seen = (layers: string[]): number[] => {
        pen.clearRect(0, 0, 1, 1);
        for (const layer of layers) {
          pen.fillStyle = layer;
          pen.fillRect(0, 0, 1, 1);
        }
        return [...pen.getImageData(0, 0, 1, 1).data].slice(0, 3);
      };
      const light = (rgb: number[]): number => {
        const [r, g, b] = rgb.map((value) => {
          const share = value / 255;
          return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      };
      const ratio = (a: number[], b: number[]): number => {
        const [high, low] = [light(a), light(b)].sort((x, y) => y - x);
        return (high! + 0.05) / (low! + 0.05);
      };
      const under = (el: Element): string[] => {
        const layers: string[] = [];
        for (let at: Element | null = el; at; at = at.parentElement) {
          layers.unshift(getComputedStyle(at).backgroundColor);
          // What lies under a block's words is also its drawing's tint.
          const tint = at.querySelector(":scope > .drawn");
          if (tint) layers.push(getComputedStyle(tint).backgroundColor);
        }
        return layers;
      };
      const text: [string, number][] = [];
      for (const el of root.querySelectorAll("*")) {
        const own = [...el.childNodes].some(
          (node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim() !== "",
        );
        if (!own || el.closest("svg")) continue;
        const back = under(el);
        text.push([
          `${el.className} ${el.textContent!.trim()}`,
          ratio(seen([...back, getComputedStyle(el).color]), seen(back)),
        ]);
      }
      const edges = [...root.querySelectorAll(".block")].map((el): [string, number] => {
        const outside = seen(under(el.parentElement!));
        const edge = seen([...under(el.parentElement!), getComputedStyle(el).borderTopColor]);
        return [el.getAttribute("aria-label")!, ratio(edge, outside)];
      });
      return { text, edges };
    });
    expect(worst.text.length).toBeGreaterThan(6);
    for (const [what, contrast] of worst.text) {
      expect(contrast, `the words "${what}"`).toBeGreaterThanOrEqual(4.5);
    }
    for (const [what, contrast] of worst.edges) {
      expect(contrast, `the edge of ${what}`).toBeGreaterThanOrEqual(3);
    }
  });
}
