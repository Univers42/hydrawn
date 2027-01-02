import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  clickElement,
  focusBoard,
  openBoard,
  rectangleElement,
  regionInk,
  sceneElements,
  selection,
  type SceneElement,
  pickWay,
  wayChoice,
  wayRow,
  waitForCameraLanded,
} from "./board.ts";

/**
 * Playback: a board played as a video, scene by scene, each element coming in in the
 * order it was drawn (`docs/reference/playback.md`). The engine decides what a scene looks
 * like at a moment; the panel sets how an element enters and how long a scene stays; the
 * presentation plays it.
 */

const inspector = (page: Page) => page.getByRole("complementary", { name: "Style inspector" });
const bar = (page: Page) => page.getByRole("group", { name: "Presentation controls" });

const FRAME = {
  ...rectangleElement("scene", 420, 200),
  type: "frame",
  width: 640,
  height: 320,
  name: "One",
} as SceneElement;

/** A filled box inside the scene: there is ink in its middle only once it is drawn. */
const filled = (id: string, x: number, more: Partial<SceneElement> = {}): SceneElement =>
  ({
    ...rectangleElement(id, x, 300),
    width: 160,
    height: 120,
    backgroundColor: "#a5d8ff",
    frameId: "scene",
    ...more,
  }) as SceneElement;

/** The middle of an element, on the canvas, wherever the camera has put it. */
function middleOf(page: Page, id: string) {
  return page.evaluate((which) => {
    const engine = window.__drawEngine!;
    const element = JSON.parse(engine.exportJson()).elements.find(
      (each: { id: string }) => each.id === which,
    );
    const { x, y, scale } = engine.camera;
    const cx = (element.x + element.width / 2) * scale + x;
    const cy = (element.y + element.height / 2) * scale + y;
    const half = (Math.min(element.width, element.height) * scale) / 4;
    return { left: cx - half, top: cy - half, right: cx + half, bottom: cy + half };
  }, id);
}

const byId = async (page: Page, id: string) =>
  (await sceneElements(page)).find((element) => element.id === id)!;

/**
 * The show's clock, on the canvas (`docs/reference/playback.md` › "Playing"): a small
 * scene inside a large one, so what the first scene holds is still on screen while the
 * second is flown to and played. In the first, a red cloud that drifts and two dots that
 * do not. Where the cloud is, is read off the picture alone — its place between the two
 * dots, in board units — so it does not matter where the camera is or how far it has got.
 */
const part = (
  id: string,
  type: string,
  at: { x: number; y: number; width: number; height: number },
  more: Partial<SceneElement> = {},
): SceneElement => ({ ...rectangleElement(id, at.x, at.y), type, ...at, ...more }) as SceneElement;

const DOTS_APART = 300;
const dot = (id: string, x: number, colour: string) =>
  part(
    id,
    "rectangle",
    { x, y: 440, width: 16, height: 16 },
    { strokeColor: colour, backgroundColor: colour, frameId: "one", enter: { kind: "none" } },
  );

/** How far the cloud goes each way, and how long there and back takes: Big, and Fast. */
const DRIFT = { reach: 80, cycleMs: 4500 };
const DRIFT_FASTEST = (DRIFT.reach * 2 * Math.PI) / DRIFT.cycleMs;

const twoScenes = (holdOne: number, holdTwo: number): SceneElement[] => [
  part("one", "frame", { x: 500, y: 300, width: 400, height: 200 }, { scene: { hold: holdOne } }),
  part("two", "frame", { x: 300, y: 150, width: 800, height: 500 }, { scene: { hold: holdTwo } }),
  dot("left", 540, "#2f9e44"),
  dot("right", 540 + DOTS_APART, "#1971c2"),
  part(
    "cloud",
    "ellipse",
    { x: 670, y: 360, width: 60, height: 36 },
    {
      strokeColor: "#e03131",
      backgroundColor: "#e03131",
      frameId: "one",
      enter: { kind: "none" },
      motion: [{ kind: "drift", speed: "fast", amount: "big" }],
    },
  ),
  // Something for the second scene to draw, so it is a scene and not an empty frame.
  part(
    "later",
    "rectangle",
    { x: 400, y: 560, width: 80, height: 50 },
    { backgroundColor: "#ffec99", frameId: "two" },
  ),
];

/** What the engine was told, and where the cloud was, frame by frame. */
interface ClockWatch {
  /** Every `setPlayback` the page made: when, and its arguments as they were given. */
  calls: Array<[at: number, frameId: string, tMs: number, showMs: number | undefined]>;
  /** Each frame: how many calls had been made by then, and where the cloud was. */
  samples: Array<{ at: number; calls: number; cloud: number | null }>;
}

/**
 * Watches from now on. `setPlayback` is wrapped where the app calls it — the only place a
 * dropped argument can be seen, since the engine keeps no clock a page can read — and the
 * cloud is found by its colour in each frame's picture.
 */
async function watchTheClock(page: Page): Promise<void> {
  await page.evaluate((apart) => {
    const engine = window.__drawEngine! as unknown as {
      setPlayback: (...said: unknown[]) => void;
    };
    const watch = { calls: [] as unknown[], samples: [] as unknown[] };
    const real = engine.setPlayback.bind(engine);
    engine.setPlayback = (...said) => {
      watch.calls.push([performance.now(), ...said]);
      real(...said);
    };
    const canvas = document.querySelector("canvas")!;
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    /** The cloud's place along the line from the green dot to the blue, in board units. */
    const cloud = (): number | null => {
      const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
      const sums = { red: [0, 0, 0], green: [0, 0, 0], blue: [0, 0, 0] };
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const i = (y * width + x) * 4;
          const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!];
          const which =
            r > 190 && g < 90 && b < 90
              ? sums.red
              : g > 130 && r < 90 && b < 110
                ? sums.green
                : b > 160 && r < 70 && g < 150
                  ? sums.blue
                  : null;
          if (!which) continue;
          which[0]! += x;
          which[1]! += y;
          which[2]! += 1;
        }
      }
      if (!sums.red[2] || !sums.green[2] || !sums.blue[2]) return null;
      const at = (sum: number[]) => [sum[0]! / sum[2]!, sum[1]! / sum[2]!] as const;
      const [red, green, blue] = [at(sums.red), at(sums.green), at(sums.blue)];
      const along = [blue[0] - green[0], blue[1] - green[1]] as const;
      const from = [red[0] - green[0], red[1] - green[1]] as const;
      const share =
        (from[0] * along[0] + from[1] * along[1]) / (along[0] * along[0] + along[1] * along[1]);
      return share * apart;
    };
    const sample = () => {
      watch.samples.push({ at: performance.now(), calls: watch.calls.length, cloud: cloud() });
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
    Object.assign(window, { __clockWatch: watch, __cloudNow: cloud });
  }, DOTS_APART);
}

const watched = (page: Page): Promise<ClockWatch> =>
  page.evaluate(() => (window as unknown as { __clockWatch: ClockWatch }).__clockWatch);

/** Where the cloud is in the picture now on the canvas, once what was asked has been painted. */
const cloudNow = (page: Page): Promise<number | null> =>
  page.evaluate(
    () =>
      new Promise<number | null>((done) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() =>
            done((window as unknown as { __cloudNow: () => number | null }).__cloudNow()),
          ),
        ),
      ),
  );

/** A box of the board on the canvas, wherever the camera has put it. */
function onCanvas(page: Page, box: { x: number; y: number; width: number; height: number }) {
  return page.evaluate((world) => {
    const { x, y, scale } = window.__drawEngine!.camera;
    return {
      left: world.x * scale + x,
      top: world.y * scale + y,
      right: (world.x + world.width) * scale + x,
      bottom: (world.y + world.height) * scale + y,
    };
  }, box);
}

test("the Animate rows set how an element enters, one step each, and read it back", async ({
  page,
}) => {
  const board = await openBoard(page, "play", { scene: [FRAME, filled("a", 460)] });
  await clickElement(board, 1);

  const enter = wayRow(inspector(page), "enter");
  await expect(wayChoice(enter, "draw"), "what nothing set means").toHaveAttribute(
    "aria-checked",
    "true",
  );
  expect((await byId(page, "a")).enter, "and nothing is stored for it").toBeUndefined();

  await wayChoice(enter, "fade").click();
  await expect(wayChoice(enter, "fade")).toHaveAttribute("aria-checked", "true");
  expect((await byId(page, "a")).enter).toEqual({ kind: "fade" });

  await inspector(page)
    .getByRole("group", { name: "When it starts" })
    .getByRole("button", { name: "Together with the one before" })
    .click();
  await pickWay(inspector(page), "speed", "slow");
  expect((await byId(page, "a")).enter).toEqual({ kind: "fade", speed: "slow", with: true });

  await focusBoard(board);
  await page.keyboard.press("Control+z");
  await expect
    .poll(async () => (await byId(page, "a")).enter)
    .toEqual({ kind: "fade", with: true });
});

/** The line over the rows of how it enters: what is tried, what was kept, and its Undo. */
const line = (page: Page) => inspector(page).locator('[data-preview-line="enter"]');

/**
 * How much of the middle of `id` is ink, in every frame the page paints from now on until
 * asked: what a hand moved over the panel, or a key, made of the drawing.
 */
async function watchInk(page: Page, id: string): Promise<() => Promise<number[]>> {
  const at = await middleOf(page, id);
  await page.evaluate((box) => {
    const seen: number[] = [];
    const canvas = document.querySelector("canvas")!;
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    const dpr = canvas.width / canvas.getBoundingClientRect().width;
    const paper = context
      .getImageData(2, canvas.height - 2, 1, 1)
      .data.slice(0, 3)
      .join();
    const sample = () => {
      const width = Math.round((box.right - box.left) * dpr);
      const height = Math.round((box.bottom - box.top) * dpr);
      const { data } = context.getImageData(box.left * dpr, box.top * dpr, width, height);
      let ink = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data.slice(i, i + 3).join() !== paper) ink += 1;
      }
      seen.push(ink / (width * height));
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
    Object.assign(window, { __inkSeen: seen });
  }, at);
  return () => page.evaluate(() => [...(window as unknown as { __inkSeen: number[] }).__inkSeen]);
}

const boardJson = (page: Page): Promise<string> =>
  page.evaluate(() => window.__drawEngine!.exportJson());

const least = (seen: readonly number[]): number => Math.min(...seen);

test("a pick is seen on the board", async ({ page }) => {
  const board = await openBoard(page, "play", {
    scene: [FRAME, filled("a", 460), filled("b", 780)],
  });
  await clickElement(board, 1);
  await expect(line(page)).toHaveText("Point at one to see it.");
  const height = (await line(page).boundingBox())!.height;

  const thing = await watchInk(page, "a");
  const box = await middleOf(page, "b");
  await pickWay(inspector(page), "enter", "slide");
  // It is kept, and it is not where it was drawn yet: it comes in from the side.
  await expect.poll(async () => least(await thing()), "it plays").toBeLessThan(0.2);
  expect(await regionInk(page, box), "and everything else stands still").toBeGreaterThan(0.9);
  await expect
    .poll(async () => (await thing()).at(-1), "and comes to rest where it is")
    .toBeGreaterThan(0.9);
  expect((await byId(page, "a")).enter).toEqual({ kind: "slide" });

  // The line says so, as tall as it was, and undoes that and nothing else.
  await expect(line(page)).toContainText("Slides in: kept.");
  expect((await line(page).boundingBox())!.height, "nothing under it moved").toBe(height);
  await line(page).getByRole("button", { name: "Undo" }).click();
  await expect.poll(async () => (await byId(page, "a")).enter).toBeUndefined();
  await expect(line(page)).toHaveText("Point at one to see it.");

  // The Undo is that pick's: an edit made after it takes the offer away.
  await pickWay(inspector(page), "enter", "pop");
  await expect(line(page).getByRole("button", { name: "Undo" })).toBeVisible();
  await page.evaluate(() => window.__drawEngine!.applyStyle({ opacity: 50 }));
  await expect(line(page).getByRole("button", { name: "Undo" })).toHaveCount(0);
});

test("pointing shows it and writes nothing", async ({ page }) => {
  const board = await openBoard(page, "play", { scene: [FRAME, filled("a", 460)] });
  await clickElement(board, 1);
  const before = await boardJson(page);
  const thing = await watchInk(page, "a");

  const enter = wayRow(inspector(page), "enter");
  await wayChoice(enter, "slide").hover();
  await expect.poll(async () => least(await thing()), "it plays").toBeLessThan(0.2);
  await expect(line(page)).toHaveText("Trying Slides in. Click to keep it.");
  await expect(wayChoice(enter, "slide"), "a dashed edge").toHaveCSS("border-top-style", "dashed");
  await expect(wayChoice(enter, "draw"), "what it does is still said").toHaveAttribute(
    "aria-checked",
    "true",
  );
  // The one beside it at once, and what it does already says so.
  await wayChoice(enter, "draw").hover();
  await expect(line(page)).toHaveText("Drawn: what it does now.");
  await line(page).hover();
  await page.mouse.move(700, 800);
  await expect(line(page)).toHaveText("Point at one to see it.");
  await expect.poll(async () => (await thing()).at(-1), "and it is back").toBeGreaterThan(0.9);

  // Left while it is still coming in, it is put back then and not when it would have ended.
  const slow = wayChoice(wayRow(inspector(page), "speed"), "slow");
  await slow.hover();
  await expect.poll(async () => (await thing()).at(-1), "it is on its way").toBeLessThan(0.2);
  const leftAt = (await thing()).length;
  await page.mouse.move(700, 800);
  await expect(line(page)).toHaveText("Point at one to see it.");
  await expect.poll(async () => (await thing()).at(-1)).toBeGreaterThan(0.9);
  const after = (await thing()).slice(leftAt);
  expect(
    after.findIndex((ink) => ink > 0.9),
    "within a few frames",
  ).toBeLessThan(20);
  expect(await boardJson(page), "nothing was written").toBe(before);
});

test("looking at a choice leaves her view where she put it, by the mouse and by the arrows", async ({
  page,
}) => {
  const board = await openBoard(page, "play", { scene: [FRAME, filled("a", 460)] });
  await clickElement(board, 1);
  // Close up on a part of it: it is not all in sight.
  await page.evaluate(() => {
    const engine = window.__drawEngine!;
    engine.zoomAt(700, 400, 6);
  });
  const camera = () => page.evaluate(() => window.__drawEngine!.camera);
  const put = await camera();
  const enter = wayRow(inspector(page), "enter");
  await wayChoice(enter, "pop").hover();
  await expect(line(page)).toHaveText("Trying Pops up. Click to keep it.");
  await page.waitForTimeout(400);
  expect(await camera(), "the mouse only rested there").toEqual(put);
  await wayChoice(enter, "draw").focus();
  await page.keyboard.press("ArrowRight");
  await expect(line(page)).toContainText("Enter keeps it.");
  await page.waitForTimeout(400);
  expect(await camera(), "nor did an arrow move it").toEqual(put);
});

/** The ink of each of the board's two colours: how much, and from where to where, in CSS px. */
const inkOf = (page: Page) =>
  page.evaluate(() => {
    const canvas = document.querySelector("canvas")!;
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    const { data, width } = context.getImageData(0, 0, canvas.width, canvas.height);
    const dpr = width / canvas.getBoundingClientRect().width;
    const { x, y, scale } = window.__drawEngine!.camera;
    return ["224,49,49", "25,113,194"].map((colour) => {
      let [count, left, top, right, bottom] = [0, Infinity, Infinity, -1, -1];
      for (let i = 0; i < data.length; i += 4) {
        if (data.slice(i, i + 3).join() !== colour) continue;
        const [px, py] = [(i / 4) % width, Math.floor(i / 4 / width)];
        count += 1;
        [left, right] = [Math.min(left, px), Math.max(right, px + 1)];
        [top, bottom] = [Math.min(top, py), Math.max(bottom, py + 1)];
      }
      const world = (edge: number, from: number) => Math.round((edge / dpr - from) / scale);
      const edges = [world(left, x), world(top, y), world(right, x), world(bottom, y)];
      return { edges, count };
    });
  });

test("a board with none of the new things is painted as it was, a look at a choice between or not", async ({
  page,
}) => {
  const old = {
    ...filled("old", 500),
    ...{ x: 500, y: 300, width: 200, height: 100, frameId: null, roughness: 0, roundness: 0 },
    ...{ strokeColor: "#e03131", strokeWidth: 8, backgroundColor: "#1971c2" },
  };
  const board = await openBoard(page, "play", { scene: [old] });
  const before = await inkOf(page);
  // The line is 8 wide, half of it each side of the shape's edge; the paint is what it leaves.
  expect(before.map((each) => each.edges)).toEqual([
    [496, 296, 704, 404],
    [504, 304, 696, 396],
  ]);
  await clickElement(board, 0);
  await wayChoice(wayRow(inspector(page), "enter"), "pop").hover();
  await expect(line(page)).toContainText("Trying Pops up.");
  await page.mouse.move(board.box.x + 900, board.box.y + 600);
  await expect(line(page)).not.toContainText("Trying");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  expect(await selection(page)).toEqual([]);
  await expect.poll(() => inkOf(page)).toEqual(before);
});

test("arrows try, Enter keeps", async ({ page }) => {
  const board = await openBoard(page, "play", { scene: [FRAME, filled("a", 460)] });
  await clickElement(board, 1);
  const before = await boardJson(page);
  const thing = await watchInk(page, "a");

  const enter = wayRow(inspector(page), "enter");
  await wayChoice(enter, "draw").focus();
  await page.keyboard.press("s");
  await expect(
    wayChoice(enter, "slide"),
    "a letter goes to the next that begins with it",
  ).toBeFocused();
  await expect(line(page)).toHaveText("Trying Slides in. Enter keeps it.");
  await expect.poll(async () => least(await thing()), "it plays").toBeLessThan(0.2);
  await page.keyboard.press("ArrowRight");
  await expect(wayChoice(enter, "grow")).toBeFocused();
  // Said once the arrows have rested, for who hears the page.
  await expect(inspector(page).locator('p[aria-live="polite"]').first()).toHaveText("Trying Grows");
  expect(await boardJson(page), "nothing is written by an arrow").toBe(before);

  // Escape goes back to the choice in force, and again to the board with what is selected.
  await page.keyboard.press("Escape");
  await expect(wayChoice(enter, "draw")).toBeFocused();
  await expect(line(page)).toHaveText("Point at one to see it.");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("application")).toBeFocused();
  expect(await page.evaluate(() => window.__drawEngine!.getSelection())).toEqual(["a"]);

  await wayChoice(enter, "draw").focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(line(page)).toContainText("Fades in: kept.");
  await expect(wayChoice(enter, "fade"), "the focus is still there").toBeFocused();
  expect((await byId(page, "a")).enter).toEqual({ kind: "fade" });
  await page.keyboard.press("Space");
  expect((await byId(page, "a")).enter, "again is the same").toEqual({ kind: "fade" });
  await focusBoard(board);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await byId(page, "a")).enter, "one step").toBeUndefined();
});

test("asked for less motion, a pick shows one still moment, and Show it plays it", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const board = await openBoard(page, "play", { scene: [FRAME, filled("a", 460)] });
  await clickElement(board, 1);
  await expect(line(page)).toHaveText("Choose one: a still picture shows it.");
  const thing = await watchInk(page, "a");

  const enter = wayRow(inspector(page), "enter");
  await wayChoice(enter, "wipe").hover();
  await expect(line(page)).toContainText("Trying Uncovered. Click to keep it.");
  // Half of it, and it stays half.
  const middle = (seen: readonly number[]) => seen.at(-1)!;
  await expect.poll(async () => middle(await thing())).toBeLessThan(0.7);
  const still = (await thing()).length;
  await expect.poll(async () => (await thing()).length).toBeGreaterThan(still + 20);
  const held = (await thing()).slice(still);
  expect(Math.max(...held) - least(held), "nothing moves").toBe(0);
  expect(least(held)).toBeGreaterThan(0.3);

  // The mouse can get to the button, and it plays.
  const show = line(page).getByRole("button", { name: "Show it" });
  await show.hover();
  await expect(show, "it waits for the mouse on it").toBeVisible();
  const from = (await thing()).length;
  await show.click();
  await expect
    .poll(async () => least((await thing()).slice(from)), "from nothing")
    .toBeLessThan(0.1);
  await expect.poll(async () => middle(await thing()), "to all of it").toBeGreaterThan(0.9);
  await expect(show).toHaveCount(0);
});

test("a preview is let go by a press on the board, and brings what is out of sight", async ({
  page,
}) => {
  // Under the panel, where a play could not be seen.
  await openBoard(page, "play", {
    scene: [filled("a", 40, { frameId: null }), FRAME],
  });
  await page.evaluate(() => window.__drawEngine!.select(["a"]));
  const panel = (await inspector(page).boundingBox())!;
  const leftOf = async () => {
    const at = await middleOf(page, "a");
    const canvas = (await page.locator("canvas").first().boundingBox())!;
    return canvas.x + at.left;
  };
  expect(await leftOf(), "it starts under the panel").toBeLessThan(panel.x + panel.width);
  await pickWay(inspector(page), "moves", "bob");
  await expect.poll(leftOf, "it was brought out").toBeGreaterThan(panel.x + panel.width);

  const camera = await waitForCameraLanded(page);
  await pickWay(inspector(page), "moves", "spin");
  expect(await page.evaluate(() => window.__drawEngine!.camera), "in sight: it stays").toEqual(
    camera,
  );
  await page.mouse.click(900, 760);
  await expect(inspector(page).getByRole("radiogroup")).toHaveCount(0);
});

test("a frame is a scene: how long it stays and how it gives way are its own", async ({ page }) => {
  const board = await openBoard(page, "play", { scene: [FRAME, filled("a", 460)] });
  await clickElement(board, 0);

  const hold = inspector(page).getByLabel("How long the finished scene stays, in seconds");
  await expect(hold, "the default it is played with").toHaveValue("1.2");
  await expect(
    wayRow(inspector(page), "enter"),
    "a scene does not enter; its children do",
  ).toHaveCount(0);

  await hold.fill("3");
  await hold.blur();
  await expect.poll(async () => (await byId(page, "scene")).scene).toEqual({ hold: 3000 });

  await inspector(page)
    .getByRole("group", { name: "To go to the next scene" })
    .getByRole("button", { name: "Cut" })
    .click();
  expect((await byId(page, "scene")).scene).toEqual({ hold: 3000, transition: "cut" });
});

test("an uncover has its From row and no other entrance has; Stays writes how long and reads it back to the hundredth, one step each", async ({
  page,
}) => {
  const board = await openBoard(page, "play", { scene: [FRAME, filled("a", 460)] });
  await clickElement(board, 1);
  const enter = wayRow(inspector(page), "enter");
  const from = wayRow(inspector(page), "from");
  await expect(from, "a thing that is drawn comes from no side").toHaveCount(0);

  await wayChoice(enter, "wipe").click();
  expect((await byId(page, "a")).enter).toEqual({ kind: "wipe" });
  await expect(from.getByRole("radio")).toHaveText(["Left", "Right", "Top", "Bottom", "Round"]);
  await from.getByRole("radio", { name: "Bottom" }).click();
  await expect(from.getByRole("radio", { name: "Bottom" })).toHaveAttribute("aria-checked", "true");
  expect((await byId(page, "a")).enter).toEqual({ kind: "wipe", from: "bottom" });
  await focusBoard(board);
  await page.keyboard.press("Control+z");
  await expect
    .poll(async () => (await byId(page, "a")).enter, "the side is one step of undo")
    .toEqual({ kind: "wipe" });
  await clickElement(board, 1);
  await wayChoice(enter, "fade").click();
  await expect(from, "nor does a thing that fades").toHaveCount(0);

  // Stays: to the end until told otherwise, and then for a time a person can read.
  const stays = inspector(page).getByRole("group", { name: "How long it stays" });
  const seconds = inspector(page).getByLabel("How long it stays, in seconds");
  await expect(stays.getByRole("button", { name: "Stays" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(seconds, "no seconds to say for what stays").toHaveCount(0);
  await stays.getByRole("button", { name: "Leaves after" }).click();
  expect((await byId(page, "a")).leave, "the stay nothing said means is not stored").toEqual({
    kind: "cut",
  });
  await expect(seconds).toHaveValue("1.2");
  await seconds.fill("0.12");
  await seconds.blur();
  await expect.poll(async () => (await byId(page, "a")).leave).toEqual({ kind: "cut", stay: 120 });
  await expect(seconds, "0.12 is shown as 0.12").toHaveValue("0.12");
  // Emptied, it is no time at all: nothing changes, and the field says what is kept.
  await seconds.fill("");
  await seconds.blur();
  await expect(seconds).toHaveValue("0.12");
  expect((await byId(page, "a")).leave).toEqual({ kind: "cut", stay: 120 });
  await focusBoard(board);
  await page.keyboard.press("Control+z");
  await expect
    .poll(async () => (await byId(page, "a")).leave, "the typed time is one step of undo")
    .toEqual({ kind: "cut" });
  await clickElement(board, 1);
  await stays.getByRole("button", { name: "Stays" }).click();
  expect((await byId(page, "a")).leave).toBeUndefined();
  await expect(seconds).toHaveCount(0);
});

test("a scene has a rhythm and says how everything in it enters: smooth or so many pictures a step, and a thing in it shows what the scene says until it says otherwise", async ({
  page,
}) => {
  const board = await openBoard(page, "play", { scene: [FRAME, filled("a", 460)] });
  await clickElement(board, 0);
  const rhythm = inspector(page).getByRole("group", { name: "The rhythm of the scene" });
  const pictures = inspector(page).getByLabel("How many pictures of the video a step lasts");
  const all = inspector(page).getByRole("group", { name: "How everything here appears" });
  await expect(rhythm.getByRole("button", { name: "Smooth" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(pictures, "a smooth scene has no step to count").toHaveCount(0);

  await rhythm.getByRole("button", { name: "In steps" }).click();
  expect((await byId(page, "scene")).scene, "on twos").toEqual({ step: 2 });
  await expect(pictures).toHaveValue("2");
  // What a step comes to is the engine's to say: the line shows its milliseconds.
  const step = await page.evaluate(() => window.__drawEngine!.selectionStyle().scene!.stepMs!);
  await expect(inspector(page)).toContainText(
    `2 pictures of the video to a step: ${Math.round(step)} ms.`,
  );
  await pictures.fill("3");
  await pictures.blur();
  await expect.poll(async () => (await byId(page, "scene")).scene).toEqual({ step: 3 });
  await pictures.fill("400");
  await pictures.blur();
  await expect
    .poll(async () => (await byId(page, "scene")).scene, "held to the longest step there is")
    .toEqual({ step: 12 });
  await expect(pictures).toHaveValue("12");
  // Typed past the end again, nothing changes — and the field goes back to what is kept.
  await pictures.fill("400");
  await pictures.blur();
  await expect(pictures, "the field says what is kept, not what was typed").toHaveValue("12");
  await rhythm.getByRole("button", { name: "Smooth" }).click();
  expect((await byId(page, "scene")).scene, "smooth is what nothing said means").toBeUndefined();
  await expect(pictures).toHaveCount(0);

  // What everything in it enters as: the same twelve, and Draw when nothing is said.
  await expect(all.getByRole("button", { name: "Drawn" })).toHaveAttribute("aria-pressed", "true");
  await expect(all.getByRole("button")).toHaveCount(12);
  await all.getByRole("button", { name: "At once" }).click();
  expect((await byId(page, "scene")).scene).toEqual({ enter: "cut" });
  await focusBoard(board);
  await page.keyboard.press("Control+z");
  await expect
    .poll(async () => (await byId(page, "scene")).scene, "one step of undo")
    .toBeUndefined();
  await page.keyboard.press("Control+Shift+z");
  await expect.poll(async () => (await byId(page, "scene")).scene).toEqual({ enter: "cut" });

  // The box says nothing, so its row shows what its scene says; told to be drawn, it
  // keeps the word, which in a scene that says nothing it never did.
  await clickElement(board, 1);
  const enter = wayRow(inspector(page), "enter");
  await expect(wayChoice(enter, "cut")).toHaveAttribute("aria-checked", "true");
  expect((await byId(page, "a")).enter).toBeUndefined();
  await wayChoice(enter, "draw").click();
  expect((await byId(page, "a")).enter).toEqual({ kind: "draw" });

  // A scene whose things are all there at once has neither to say.
  await clickElement(board, 0);
  await inspector(page)
    .getByRole("group", { name: "When it shows what it holds" })
    .getByRole("button", { name: "Everything from the start" })
    .click();
  await expect(rhythm).toHaveCount(0);
  await expect(all).toHaveCount(0);
});

test("playing draws a scene in: what has not begun is not there, and at the end all of it is", async ({
  page,
}) => {
  // No flight: what is under test is the drawing, and the camera is where it lands.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openBoard(page, "play", {
    // The first is slow, so the second has not begun for well over a second.
    scene: [FRAME, filled("a", 460, { enter: { speed: "slow" } }), filled("b", 760)],
  });
  const untouched = JSON.stringify(await sceneElements(page));

  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  await inspector(page).getByRole("button", { name: "▶ Play" }).click();
  await expect(bar(page)).toBeVisible();

  // Held still, so there is time to look: the second box has not begun.
  await bar(page).getByRole("button", { name: "Pause the video" }).click();
  await expect(bar(page).getByRole("button", { name: "Play the video" })).toBeVisible();
  expect(await regionInk(page, await middleOf(page, "b")), "not begun: not drawn").toBe(0);

  await bar(page).getByRole("button", { name: "Play the video" }).click();
  await expect
    .poll(async () => regionInk(page, await middleOf(page, "b")), {
      message: "the second box never came in",
      timeout: 10_000,
    })
    .toBeGreaterThan(0.5);
  await expect.poll(async () => regionInk(page, await middleOf(page, "a"))).toBeGreaterThan(0.5);

  // Playing is a way of looking: the drawing is what it was.
  expect(JSON.stringify(await sceneElements(page))).toBe(untouched);

  // A step by hand takes the show back, and the scene is whole at once.
  await bar(page).getByRole("button", { name: "Exit presentation" }).click();
  // Polled: the camera goes back where it was, and the board repaints on its next frame.
  await expect.poll(async () => regionInk(page, await middleOf(page, "a"))).toBeGreaterThan(0.5);
});

test("Record the video plays every scene and stops by itself, with the take kept", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openBoard(page, "play", { scene: [FRAME, filled("a", 460)] });

  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  await inspector(page).getByRole("button", { name: "Record the video" }).click();
  await expect(bar(page), "it presents while it records").toBeVisible();
  await expect(page.getByRole("status", { name: /^Recording, / })).toBeVisible();

  // One box (0.45 s) and the scene's hold (1.2 s): then the recording and the show end.
  await expect(bar(page)).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByRole("status", { name: /^Recording, / })).toHaveCount(0);
  const takes = inspector(page).getByRole("list", { name: "Recordings" });
  await expect(takes.getByRole("listitem")).toHaveCount(1);
  await expect(takes.getByRole("listitem"), "as long as the scene, not longer").toContainText(
    /0:0[1-4] · /,
  );
});

test("the show has one clock: a cloud of the first scene drifts on through the flight and the next scene, never jumps, and stands still while paused", async ({
  page,
}) => {
  // A real flight: this is about what happens while the camera is on its way.
  await openBoard(page, "play", { scene: twoScenes(1200, 6000) });
  await watchTheClock(page);

  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  await inspector(page).getByRole("button", { name: "▶ Play" }).click();
  await expect(bar(page)).toBeVisible();

  // Through the first scene, the flight and well into the second: then held still.
  await expect
    .poll(
      async () => {
        const last = (await watched(page)).calls.at(-1);
        return last?.[1] === "two" ? last[2] : 0;
      },
      { message: "the second scene never got going", timeout: 20_000 },
    )
    .toBeGreaterThan(1800);
  // The bar is out of the picture by now, and back when the pointer moves.
  await page.mouse.move(600, 300);
  await bar(page).getByRole("button", { name: "Pause the video" }).click();
  await expect(bar(page).getByRole("button", { name: "Play the video" })).toBeVisible();

  // Paused: nothing is asked of the engine, and the cloud stands where it is.
  const heldAt = await cloudNow(page);
  const askedBy = (await watched(page)).calls.length;
  await page.waitForTimeout(600);
  expect((await watched(page)).calls.length, "paused: the engine is told nothing more").toBe(
    askedBy,
  );
  expect(
    Math.abs((await cloudNow(page))! - heldAt!),
    "paused: the cloud has not moved",
  ).toBeLessThan(0.5);

  const { calls, samples } = await watched(page);

  // The clock itself, as the engine was given it: there, never going back, and not the
  // scene's — it is well on when the second scene starts at its own 0.
  expect(
    calls.filter((call) => typeof call[3] !== "number").length,
    "calls that did not say what time of the show it was",
  ).toBe(0);
  const backwards = calls.filter((call, index) => index > 0 && call[3]! < calls[index - 1]![3]!);
  expect(backwards, "the show's clock went back").toEqual([]);
  const flight = calls.filter((call) => call[1] === "two" && call[2] === 0);
  expect(flight.length, "frames shown on the way to the second scene").toBeGreaterThan(8);
  expect(
    flight[0]![3],
    "the show is over a second in when the first scene is over",
  ).toBeGreaterThan(1200);
  expect(
    flight.at(-1)![3]! - flight[0]![3]!,
    "and its clock ran on through the flight",
  ).toBeGreaterThan(200);

  // On the canvas. From the landing on the first scene to the pause, frame by frame:
  const seen = samples.filter((sample) => sample.calls > 0 && sample.cloud !== null);
  const sceneOf = (sample: (typeof seen)[number]) => calls[sample.calls - 1]!;
  const there = seen.map((sample) => sample.cloud!);
  expect(Math.max(...there) - Math.min(...there), "the cloud drifted at all").toBeGreaterThan(
    DRIFT.reach,
  );

  // It never jumps: no frame has it further from where the last one had it than the
  // fastest a drift goes, with half as much again and two frames' worth for a late paint.
  // A clock that started again with the second scene puts it back where its drift
  // begins, most of its reach away, in one frame.
  const jumps = seen.slice(1).flatMap((sample, index) => {
    const before = seen[index]!;
    const moved = Math.abs(sample.cloud! - before.cloud!);
    const may = DRIFT_FASTEST * (sample.at - before.at) * 1.5 + 6;
    return moved > may
      ? [
          `${moved.toFixed(1)} units in ${(sample.at - before.at).toFixed(0)} ms, into ${sceneOf(sample)[1]} at ${sceneOf(sample)[2]}`,
        ]
      : [];
  });
  expect(jumps, "the cloud jumped").toEqual([]);

  // It keeps moving while the camera flies.
  const flying = seen.filter((sample) => sceneOf(sample)[1] === "two" && sceneOf(sample)[2] === 0);
  const travelled = flying
    .slice(1)
    .reduce((sum, sample, index) => sum + Math.abs(sample.cloud! - flying[index]!.cloud!), 0);
  expect(flying.length, "pictures taken during the flight").toBeGreaterThan(8);
  expect(travelled, "how far the cloud went during the flight, in units").toBeGreaterThan(10);

  // And through the second scene it is somewhere other than where a clock started again
  // there would have it. Five moments of the scene as they were played, each against the
  // engine's own picture of that scene moment with no show behind it.
  const inTwo = seen.filter((sample) => sceneOf(sample)[1] === "two" && sceneOf(sample)[2] > 100);
  const chosen = [0.1, 0.3, 0.5, 0.7, 0.9].map((share) => inTwo[Math.floor(share * inTwo.length)]!);
  const apart: number[] = [];
  for (const sample of chosen) {
    await page.evaluate((tMs) => window.__drawEngine!.setPlayback("two", tMs), sceneOf(sample)[2]);
    apart.push(Math.abs((await cloudNow(page))! - sample.cloud!));
  }
  expect(
    Math.max(...apart),
    `how far from a clock started again, at five moments: ${apart.map((d) => d.toFixed(0)).join(", ")}`,
  ).toBeGreaterThan(40);

  // The same two clocks again are the picture it was paused on.
  const last = calls.at(-1)!;
  await page.evaluate(
    ([frameId, tMs, showMs]) => window.__drawEngine!.setPlayback(frameId!, tMs!, showMs!),
    [last[1], last[2], last[3]!] as const,
  );
  expect(Math.abs((await cloudNow(page))! - heldAt!), "back where it was paused").toBeLessThan(0.5);
});

/** Which scene the engine was last told to show, and how far into it. */
const shownNow = async (page: Page): Promise<{ frameId: string; tMs: number; calls: number }> => {
  const { calls } = await watched(page);
  const last = calls.at(-1);
  return { frameId: last?.[1] ?? "", tMs: last?.[2] ?? 0, calls: calls.length };
};

/** Plays the two scenes from the panel, and waits until the first is under way. */
async function playTwo(page: Page): Promise<void> {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openBoard(page, "play", { scene: twoScenes(9000, 9000) });
  await watchTheClock(page);
  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  await inspector(page).getByRole("button", { name: "▶ Play" }).click();
  await expect.poll(async () => (await shownNow(page)).tMs).toBeGreaterThan(200);
}

test("Space stops the clock and starts it again on the same scene", async ({ page }) => {
  await playTwo(page);
  const pause = bar(page).getByRole("button", { name: "Pause the video" });
  await expect(pause, "the key is said where the button is").toHaveAttribute(
    "title",
    "Pause: Space",
  );
  await page.keyboard.press("Space");
  const play = bar(page).getByRole("button", { name: "Play the video" });
  await expect(play).toBeVisible();
  await expect(bar(page)).toContainText("1 / 2");
  const held = await shownNow(page);
  await page.waitForTimeout(400);
  expect(await shownNow(page), "paused: the engine is told nothing more").toEqual(held);

  await page.keyboard.press("Space");
  await expect(pause).toBeVisible();
  await expect.poll(async () => (await shownNow(page)).tMs).toBeGreaterThan(held.tMs);
  const on = await shownNow(page);
  expect(on.frameId, "the same scene, from where it was").toBe("one");
  expect(on.tMs).toBeLessThan(held.tMs + 2000);

  // Pressed with the mouse, the button does not keep the keys: Space is still the film's.
  await pause.click();
  await expect(play).toBeVisible();
  await page.keyboard.press("Space");
  await expect(pause).toBeVisible();
});

test("the arrows go to the scene before or after and the film plays on, or stays paused", async ({
  page,
}) => {
  await playTwo(page);
  await page.keyboard.press("ArrowRight");
  await expect(bar(page)).toContainText("2 / 2");
  await expect(bar(page).getByRole("button", { name: "Pause the video" })).toBeVisible();
  await expect
    .poll(async () => shownNow(page), "the second scene is playing")
    .toMatchObject({ frameId: "two" });
  await expect.poll(async () => (await shownNow(page)).tMs).toBeGreaterThan(200);

  // Nothing after the last: it plays on, from where it is.
  const before = (await shownNow(page)).tMs;
  await page.keyboard.press("ArrowRight");
  await expect.poll(async () => (await shownNow(page)).tMs).toBeGreaterThan(before);

  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowLeft");
  await expect(bar(page)).toContainText("1 / 2");
  await expect(
    bar(page).getByRole("button", { name: "Play the video" }),
    "still paused",
  ).toBeVisible();
  const still = await shownNow(page);
  expect(still).toMatchObject({ frameId: "one", tMs: 0 });
  await page.waitForTimeout(300);
  expect((await shownNow(page)).calls).toBe(still.calls);

  // The buttons a finger has do what the arrows do.
  await page.keyboard.press("Space");
  await bar(page).getByRole("button", { name: "Next slide" }).click();
  await expect(bar(page)).toContainText("2 / 2");
  await expect(bar(page).getByRole("button", { name: "Pause the video" })).toBeVisible();
  await page.keyboard.press("Home");
  await expect(bar(page)).toContainText("1 / 2");
  await expect(bar(page).getByRole("button", { name: "Pause the video" })).toBeVisible();
});

test("paused, a scene gone to is seen drawn, and not as empty paper; Space draws it from its start", async ({
  page,
}) => {
  await playTwo(page);
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowRight");
  await expect(bar(page)).toContainText("2 / 2");
  const later = await middleOf(page, "later");
  await expect
    .poll(() => regionInk(page, later), "what the scene has is there")
    .toBeGreaterThan(0.9);
  const still = await shownNow(page);
  const drawMs = await page.evaluate(() => window.__drawEngine!.scenePlan()[1]!.drawMs);
  expect(drawMs, "setup: it takes a while to draw").toBeGreaterThan(200);
  expect(still).toMatchObject({ frameId: "two", tMs: drawMs });
  await page.waitForTimeout(300);
  expect((await shownNow(page)).calls, "and it stands still").toBe(still.calls);
  await page.keyboard.press("Space");
  await expect
    .poll(async () => (await watched(page)).calls.at(still.calls)?.[2] ?? drawMs)
    .toBeLessThan(200);
});

test("at the end of the film, Space plays it again from the start", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openBoard(page, "play", { scene: twoScenes(300, 300) });
  await watchTheClock(page);
  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  await inspector(page).getByRole("button", { name: "▶ Play" }).click();
  const play = bar(page).getByRole("button", { name: "Play the video" });
  await expect(bar(page)).toContainText("2 / 2");
  await expect(play).toBeVisible();
  const told = (await shownNow(page)).calls;
  await page.keyboard.press("Space");
  await expect
    .poll(async () => (await watched(page)).calls.slice(told).some((call) => call[1] === "one"))
    .toBe(true);
  await expect(play, "and it ends again").toBeVisible();
  await expect(bar(page)).toContainText("2 / 2");
});

test("a show is not stranded: a window resized while the camera flies lands it, and a slide asked for by its number takes it back", async ({
  page,
}) => {
  // The first scene is cut to (Play opens on it) and gives way by flying, 600 ms later.
  await openBoard(page, "play", { scene: twoScenes(600, 4000) });
  await watchTheClock(page);
  // Eight frames into the flight to the second scene, the window is resized. That puts
  // the camera straight on the slide and cancels the flight, which then never says it
  // landed.
  await page.evaluate(() => {
    const watch = (
      window as unknown as { __clockWatch: { calls: unknown[][]; resizedAt?: number } }
    ).__clockWatch;
    const wait = () => {
      if (watch.calls.filter((call) => call[1] === "two").length < 8) {
        return void requestAnimationFrame(wait);
      }
      watch.resizedAt = performance.now();
      window.dispatchEvent(new Event("resize"));
    };
    requestAnimationFrame(wait);
  });

  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  await inspector(page).getByRole("button", { name: "▶ Play" }).click();
  await expect(bar(page)).toBeVisible();

  // The scene's clock starts all the same, and at once: not after a flight nobody is on.
  await expect
    .poll(
      async () => {
        const last = (await watched(page)).calls.at(-1);
        return last?.[1] === "two" ? last[2] : 0;
      },
      { message: "the scene never started: the player is still waiting for a landing" },
    )
    .toBeGreaterThan(300);
  const calls = (await watched(page)).calls.filter((call) => call[1] === "two");
  const resizedAt = await page.evaluate(
    () => (window as unknown as { __clockWatch: { resizedAt: number } }).__clockWatch.resizedAt,
  );
  const started = calls.find((call) => call[2] > 0)!;
  expect(
    calls.filter((call) => call[2] === 0).length,
    "frames of a flight that would have been thirty or more",
  ).toBeLessThan(14);
  expect(started[0] - resizedAt, "ms from the resize to the scene starting").toBeLessThan(150);
  // Eight frames of flight are in the show's clock and none in the scene's.
  expect(
    started[3]! - started[2] - calls[0]![3]!,
    "the show's clock kept the time of the flight",
  ).toBeGreaterThan(60);

  // A slide's number and Enter is a step by hand: the show is the presenter's again, the
  // board is as it is drawn — the second scene's box, not yet told, is there.
  await page.keyboard.type("2");
  await page.keyboard.press("Enter");
  await expect(bar(page).getByRole("button", { name: "Play the video" })).toBeVisible();
  await expect(bar(page)).toContainText("2 / 2");
  const askedBy = (await watched(page)).calls.length;
  await page.waitForTimeout(500);
  expect((await watched(page)).calls.length, "taken back: the engine is told nothing more").toBe(
    askedBy,
  );
  await expect
    .poll(async () => regionInk(page, await middleOf(page, "later")), {
      message: "the board as it is drawn",
    })
    .toBeGreaterThan(0.5);
});

test("the end of a show keeps its last moment: an arm that an act raised is still up after the hold is over, until the show is left", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const arm = {
    ...filled("arm", 640, {
      y: 340,
      width: 120,
      height: 24,
      backgroundColor: "#ffec99",
      enter: { kind: "none" },
      // Its shoulder at its left end; once it has arrived it rises a quarter turn.
      joint: { x: 10, y: 12 },
      acts: [{ at: 0, over: 200, turn: -90 }],
    }),
  } as SceneElement;
  await openBoard(page, "play", {
    scene: [{ ...FRAME, scene: { hold: 600 } } as SceneElement, arm],
  });
  const untouched = JSON.stringify(await sceneElements(page));
  await watchTheClock(page);
  // Where the arm is when it is up, and where its far half lies as it is drawn.
  const up = { x: 643, y: 250, width: 14, height: 70 };
  const out = { x: 700, y: 344, width: 50, height: 16 };
  const inkAt = async (box: typeof up) => regionInk(page, await onCanvas(page, box));
  expect(await inkAt(up), "as drawn: nothing above the shoulder").toBe(0);
  expect(await inkAt(out), "as drawn: the arm lies out to the side").toBeGreaterThan(0.9);

  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  await inspector(page).getByRole("button", { name: "▶ Play" }).click();
  await expect(bar(page)).toBeVisible();
  // The one scene: 200 ms for the arm to rise, 600 held, and the show is over.
  const played = async () => {
    await expect
      .poll(async () => (await watched(page)).calls.at(-1)?.[2] ?? 0, {
        message: "the scene never reached the end of its hold",
        timeout: 15_000,
      })
      .toBe(600);
    await expect(bar(page).getByRole("button", { name: "Play the video" })).toBeVisible();
  };
  await played();

  // Long after the hold: nothing ticks, and the arm is still up.
  const askedBy = (await watched(page)).calls.length;
  await page.waitForTimeout(700);
  expect((await watched(page)).calls.length, "ended: the engine is told nothing more").toBe(
    askedBy,
  );
  expect(await inkAt(up), "ended: the arm is still up").toBeGreaterThan(0.9);
  expect(await inkAt(out), "ended: and not back where it was drawn").toBe(0);

  // Played again from the end, it ends the same way.
  await bar(page).getByRole("button", { name: "Play the video" }).click();
  await expect
    .poll(async () => (await watched(page)).calls.length, { message: "it did not play again" })
    .toBeGreaterThan(askedBy + 5);
  await played();
  expect(await inkAt(up), "ended again: still up").toBeGreaterThan(0.9);

  // Leaving the show is what puts the board back as it is drawn.
  await bar(page).getByRole("button", { name: "Exit presentation" }).click();
  await expect(bar(page)).toHaveCount(0);
  await expect.poll(() => inkAt(out), "left: the arm lies as it is drawn").toBeGreaterThan(0.9);
  expect(await inkAt(up)).toBe(0);
  expect(JSON.stringify(await sceneElements(page)), "and nothing was written").toBe(untouched);
});
