import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  openBoard,
  rectangleElement,
  sceneElements,
  type Board,
  type SceneElement,
} from "./board.ts";
import { planOf, regionMarks, showAt, type Box } from "./pictures.ts";
import {
  canvasPicture,
  compared,
  fileAt,
  HARBOUR,
  HARBOUR_SIZE,
  openSvgFile,
  pngUrl,
  svgScene,
  svgUrl,
} from "./svgPictures.ts";

/**
 * An SVG on the board: drawn in along its own paths, turned into the shapes it is made of,
 * and — the other way — a scene written out as an SVG that draws itself. See
 * `docs/reference/images.md` › "An SVG's own shapes" and `docs/reference/export.md` › "A
 * scene that draws itself".
 */

const FRAME: Box = { x: 440, y: 170, width: 680, height: 440 };
/** The picture on the board, twice its own size. */
const BOX: Box = { x: 450, y: 180, width: 640, height: 400 };

async function load(page: Page, elements: SceneElement[]): Promise<void> {
  expect(
    await page.evaluate(
      (json) => window.__drawEngine!.loadScene(json),
      JSON.stringify({ type: "osidraw", version: 1, source: "e2e", elements }),
    ),
  ).toBe(true);
}

const drawMs = (page: Page) =>
  page.evaluate(() => window.__drawEngine!.scenePlan()[0]!.drawMs as number);

/** The lines of a kept plan, in fractions of the picture (`scene/draw_plan.rs` › `decode`). */
function linesOf(plan: string): Array<Array<[number, number]>> {
  const bytes = Buffer.from(plan.slice("p1:".length), "base64");
  let at = 5;
  const word = () => bytes.readUInt16LE((at += 2) - 2);
  const run = () =>
    Array.from({ length: word() }, (): [number, number] => [word() / 65_535, word() / 65_535]);
  const lines: Array<Array<[number, number]>> = [];
  for (let objects = word(); objects > 0; objects -= 1) {
    const [strokes, areas] = [word(), word()];
    for (let stroke = 0; stroke < strokes; stroke += 1) {
      word();
      lines.push(run());
    }
    for (let area = 0; area < areas; area += 1) run();
  }
  return lines;
}

/** A region of the picture, said in its own numbers, where it is on the page. */
async function part(board: Board, own: Box): Promise<Box> {
  const camera = await board.page.evaluate(() => window.__drawEngine!.camera);
  const grown = (BOX.width / HARBOUR_SIZE.width) * camera.scale;
  return {
    x: board.box.x + BOX.x * camera.scale + camera.x + own.x * grown,
    y: board.box.y + BOX.y * camera.scale + camera.y + own.y * grown,
    width: own.width * grown,
    height: own.height * grown,
  };
}

const WHOLE: Box = { x: 0, y: 0, ...HARBOUR_SIZE };
/** Round the sun, round the house, and a piece of sky with nothing in it. */
const SUN: Box = { x: 236, y: 18, width: 52, height: 52 };
const HOUSE: Box = { x: 60, y: 70, width: 85, height: 90 };
const SKY: Box = { x: 20, y: 10, width: 120, height: 40 };

test("an SVG is drawn along its own paths: lines and colours in the order they are written, the sky last", async ({
  page,
}) => {
  const board = await openBoard(page);
  await load(page, svgScene(HARBOUR, FRAME, BOX));
  await planOf(page);
  await expect(page.locator("iframe[sandbox]"), "nothing left of reading it").toHaveCount(0);
  const [sun, house, sky, whole] = await Promise.all(
    [SUN, HOUSE, SKY, WHOLE].map((own) => part(board, own)),
  );
  const atRest = await canvasPicture(page, whole!);
  const total = await drawMs(page);

  await showAt(page, "scene", total * 0.09);
  const early = await regionMarks(page, sun!);
  expect(early.dark, "the sun's line is drawn first").toBeGreaterThan(300);
  expect((await regionMarks(page, house!)).dark, "and none of the house yet").toBe(0);

  await showAt(page, "scene", total * 0.45);
  expect((await regionMarks(page, house!)).dark, "then the house").toBeGreaterThan(1_500);
  const blank = await regionMarks(page, sky!);
  expect(blank.paper, "the sky waits: laid in it would show everything").toBe(blank.all);

  await showAt(page, "scene", total * 0.89);
  expect((await regionMarks(page, sky!)).paper, "and is laid in last").toBe(0);

  await showAt(page, "scene", total + 1);
  const ended = await compared(page, atRest, await canvasPicture(page, whole!));
  expect(ended.unlike, "it ends as it was").toBe(0);
});

test("reading an SVG runs nothing in it and loads nothing for it", async ({ page }) => {
  const asked: string[] = [];
  await page.route("**/tell-tale/**", (route) => {
    asked.push(route.request().url());
    return route.abort();
  });
  // The frame it is read in is gone within the same turn, too soon for anything in it to
  // happen: here it is left standing, so that what it cannot do is its own doing.
  await page.addInitScript(() => {
    HTMLIFrameElement.prototype.remove = () => undefined;
  });
  await openBoard(page);
  const outside = new URL("/tell-tale/", page.url()).href;
  const nasty = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"
    width="320" height="200" onload="top.__told = 1">
    <style>@import url(${outside}a.css); .far { fill: url(${outside}b.svg#c) }</style>
    <script>top.__told = 2</script>
    <image href="${outside}d.png" width="9" height="9" onerror="top.__told = 3"/>
    <foreignObject width="9" height="9"><iframe xmlns="http://www.w3.org/1999/xhtml" src="${outside}e.html"/></foreignObject>
    <path class="far" d="M20 20H300" stroke="#1e1e1e" stroke-width="6" onclick="top.__told = 4"/>
  </svg>`;
  await load(page, svgScene(nasty, FRAME, BOX));
  await planOf(page);
  await expect(page.locator("iframe[sandbox]"), "left standing").toHaveCount(1);
  // Long enough for a load that was asked for to be seen asking, and to fail.
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as { __told?: number }).__told)).toBeUndefined();
  expect(asked).toEqual([]);
});

test("line art written as outlines, by an SVG that says no size, is drawn down the middle of its lines", async ({
  page,
}) => {
  await openBoard(page);
  // Two bars, each a thin filled box: going round both edges is no way to draw them.
  const bars = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 120"><path d="M20 30h160v5h-160zM20 80h160v5h-160z"/></svg>`;
  await load(page, svgScene(bars, FRAME, { ...BOX, height: 384 }));
  const lines = linesOf(await planOf(page));
  expect(lines, "one for each bar").toHaveLength(2);
  for (const points of lines) {
    // A bar is eight tenths of the picture long: along it once, and not there and back.
    const across = points.slice(1).reduce((sum, [x], at) => sum + Math.abs(x - points[at]![0]), 0);
    expect(Math.abs(across - 0.8), "once along it").toBeLessThan(0.05);
  }
});

async function vectorize(board: Board): Promise<void> {
  const { x, y, width, height } = await part(board, WHOLE);
  await board.page.mouse.click(x + width / 2, y + height / 2, { button: "right" });
  await board.page.getByRole("menuitem", { name: /Vectorize image/ }).click();
}

test("Use its own shapes: an SVG becomes the board's own strokes and shapes, where it was", async ({
  page,
}) => {
  const board = await openBoard(page);
  await load(page, svgScene(HARBOUR, FRAME, BOX));
  await planOf(page);
  const whole = await part(board, WHOLE);
  const before = await canvasPicture(page, whole);

  await vectorize(board);
  const dialog = page.getByRole("dialog", { name: "Vectorize image" });
  await expect(
    dialog.getByRole("radio", { name: "Use its own shapes" }),
    "an SVG need not be traced",
  ).toBeChecked();
  await expect(dialog.getByRole("status")).toHaveText(/^11 lines · 7 filled shapes · \d+ points$/);
  await expect(
    dialog.getByRole("list", { name: "What is not kept" }),
    "all of it was understood",
  ).toHaveCount(0);
  await dialog.getByRole("button", { name: "Insert", exact: true }).click();
  await expect(dialog).toHaveCount(0);

  const made = (await sceneElements(page)).filter(({ type }) => type !== "frame");
  const named = (colour: string) => made.find((el) => el.backgroundColor === colour)!;
  expect(made.map(({ type }) => type)).toEqual([
    "line", // the sky
    "freedraw", // the sun, its line and its colour
    "line", // the hill
    ...Array<string>(3).fill("freedraw"), // the house
    "line", // the lifebelt
    ...Array<string>(11).fill("freedraw"), // the bird, and the water's dashes
  ]);
  const sun = named("#ffd43b");
  expect(sun.strokeWidth, "three wide, twice its size").toBe(6);
  expect(
    sun.pressures!.every((pressure) => pressure === 1),
    "one width",
  ).toBe(true);
  // Its places, within a pixel: the sun is 44 across, about 262, 44.
  expect(Math.abs(sun.width - 88)).toBeLessThan(1);
  const left = sun.x + Math.min(...sun.points!.map(([x]) => x));
  expect(Math.abs(left - (BOX.x + (262 - 22) * 2))).toBeLessThan(1);
  // The house is a group inside the group.
  const [wall, roof] = [named("#ffe3e3"), named("#e03131")];
  expect(wall.groupIds).toHaveLength(2);
  expect(roof.groupIds).toEqual(wall.groupIds);
  expect(sun.groupIds).toEqual(wall.groupIds!.slice(1));

  await page.evaluate(() => window.__drawEngine!.clearSelection());
  await showAt(page, "scene", 1e6);
  const after = await compared(page, before, await canvasPicture(page, whole));
  // Round ends to dashes that had flat ones, and corners a point sharper.
  expect(after.unlike, "it looks as it did").toBeLessThan(0.006);

  await page.evaluate(() => window.__drawEngine!.clearPlayback());
  await board.canvas.focus();
  await page.keyboard.press("Control+z");
  expect((await sceneElements(page)).map(({ type }) => type)).toEqual(["frame", "image"]);
});

test("Use its own shapes says what it did not understand, and how many", async ({ page }) => {
  const board = await openBoard(page);
  const mixed = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200">
    <style>.k { fill: #364fc7 } g.r * { stroke: #c2255c; stroke-width: 4; fill: none }</style>
    <defs><linearGradient id="g"><stop stop-color="#000"/><stop offset="1" stop-color="#c86432"/></linearGradient>
      <clipPath id="all"><rect width="320" height="200"/></clipPath>
      <clipPath id="some"><rect width="100" height="100"/></clipPath>
      <symbol id="s" viewBox="0 0 10 10"><path d="M0 0H10V10H0Z"/></symbol></defs>
    <g clip-path="url(#all)">
      <rect x="10" y="10" width="110" height="70" fill="url(#g)"/>
      <use href="#s" x="140" y="20" width="50" height="50" class="k"/>
      <g class="r" clip-path="url(#some)"><path d="M20 110h60"/></g>
      <text x="180" y="120">One</text><text x="180" y="150">Two</text>
      <rect x="200" y="20" width="50" height="50" style="display:none"/>
    </g></svg>`;
  await load(page, svgScene(mixed, FRAME, BOX));
  await vectorize(board);
  const dialog = page.getByRole("dialog", { name: "Vectorize image" });
  await expect(dialog.getByRole("status")).toHaveText(/^1 line · 2 filled shapes · /);
  await expect(
    dialog.getByRole("list", { name: "What is not kept" }).getByRole("listitem"),
  ).toHaveText([
    "1 blend of colours becomes one flat colour.",
    "1 cut-out is taken whole, not cut.",
    "2 lines of writing are left out.",
  ]);
  await dialog.getByRole("button", { name: "Insert", exact: true }).click();
  const made = (await sceneElements(page)).slice(1);
  expect(made.map((el) => [el.backgroundColor, el.strokeColor])).toEqual([
    ["#643219", "transparent"],
    ["#364fc7", "transparent"], // coloured by a rule of the file's own
    ["transparent", "#c2255c"],
  ]);
  // The copy a `<use>` makes, in the box it is given.
  expect([made[1]!.x, made[1]!.y, made[1]!.width]).toEqual([BOX.x + 280, BOX.y + 40, 100]);
});

/** A scene with one of each way of coming in that a file has to write differently. */
function manyWays(): SceneElement[] {
  const at = (id: string, x: number, y: number, more: object): SceneElement =>
    ({
      ...rectangleElement(id, FRAME.x + x, FRAME.y + y),
      frameId: "scene",
      roughness: 1,
      seed: 7,
      ...more,
    }) as SceneElement;
  const wave = Array.from({ length: 25 }, (_, i): [number, number] => [
    i * 6,
    14 * Math.sin((i / 24) * Math.PI * 3),
  ]);
  return [
    ...svgScene(HARBOUR, FRAME, { x: FRAME.x + 480, y: FRAME.y + 20, width: 160, height: 100 }),
    at("box", 20, 20, { backgroundColor: "#ffd8a8" }),
    at("hatched", 170, 20, { type: "ellipse", backgroundColor: "#a5d8ff", fillStyle: "hachure" }),
    at("words", 320, 40, {
      type: "text",
      text: "Written",
      fontSize: 28,
      fontFamily: 5,
      width: 120,
      height: 35,
    }),
    at("stroke", 20, 160, {
      type: "freedraw",
      points: wave,
      width: 144,
      height: 28,
      strokeWidth: 5,
    }),
    at("dashed", 200, 130, { strokeStyle: "dashed", enter: { kind: "slide" } }),
    at("swept", 350, 130, { backgroundColor: "#69db7c", enter: { kind: "wipe", from: "round" } }),
    at("popped", 500, 150, { backgroundColor: "#ffc9c9", enter: { kind: "pop" }, angle: 0.3 }),
    at("scratched", 20, 260, { backgroundColor: "#b197fc", enter: { kind: "scratch" } }),
    at("card", 200, 260, {
      backgroundColor: "#868e96",
      enter: { kind: "cut" },
      leave: { kind: "cut", stay: 200 },
    }),
  ];
}

/** Opens Export by its chord, and has the scene written out. */
async function exportScene(page: Page): Promise<{ name: string; svg: string }> {
  await page.keyboard.press("Control+Shift+E");
  const dialog = page.getByRole("dialog", { name: "Export Drawing" });
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("button", { name: /SVG that draws itself/ }).click(),
  ]);
  await expect(dialog).toHaveCount(0);
  return {
    name: download.suggestedFilename(),
    svg: readFileSync((await download.path())!, "utf8"),
  };
}

test("SVG that draws itself: the file shows, by its own clock, what the board shows by its", async ({
  page,
  context,
}) => {
  const board = await openBoard(page);
  await load(page, manyWays());
  await planOf(page);
  await board.canvas.focus();
  const { name, svg } = await exportScene(page);
  expect(name).toBe("one.svg");
  expect(svg).not.toContain("<script");

  const total = await drawMs(page);
  const camera = await page.evaluate(() => window.__drawEngine!.camera);
  expect(camera.scale, "a pixel of the board is a pixel of the file").toBe(1);
  const region = {
    x: board.box.x + FRAME.x + camera.x,
    y: board.box.y + FRAME.y + camera.y,
    width: FRAME.width,
    height: FRAME.height,
  };
  const reader = await context.newPage();
  await openSvgFile(reader, svg);
  let before = -1;
  for (const share of [0.15, 0.4, 0.8, 1.2]) {
    await showAt(page, "scene", total * share);
    const shown = await canvasPicture(page, region);
    const file = pngUrl(await fileAt(reader, total * share));
    const { ink, unlike } = await compared(reader, shown, file);
    expect(ink, "more of it than the moment before").toBeGreaterThan(before);
    expect(unlike, `at ${share} of the way`).toBeLessThan(0.004);
    before = ink;
  }
});

test("SVG that draws itself plays in an <img>, with no script to help it", async ({
  page,
  context,
}) => {
  const board = await openBoard(page);
  await load(page, manyWays());
  await planOf(page);
  await board.canvas.focus();
  const { svg } = await exportScene(page);
  const total = await drawMs(page);
  const reader = await context.newPage();
  await reader.setContent(`<body style="margin:0;background:#fff">`);
  const started = Date.now();
  await reader.evaluate(async (url) => {
    const image = document.createElement("img");
    image.src = url;
    document.body.append(image);
    await image.decode();
  }, svgUrl(svg));
  const ink = async () => {
    const shot = pngUrl(await reader.locator("img").screenshot());
    return (await compared(reader, shot, shot)).ink;
  };
  const first = await ink();
  const seen = Date.now() - started;
  // On a machine so slow that it had played before it could be looked at there is nothing
  // to tell; anywhere else its first moments are not its last.
  test.skip(seen > total * 0.6, "the file had nearly played before it was first seen");
  await expect
    .poll(ink, { message: "it goes on by itself", timeout: total + 20_000 })
    .toBeGreaterThan(first + 0.1);
});

test("Export asks which scene when there are several, starts on the one selected, and says so when there is none", async ({
  page,
}) => {
  const board = await openBoard(page);
  await load(page, [rectangleElement("alone", 500, 300)]);
  await board.canvas.focus();
  await page.keyboard.press("Control+Shift+E");
  const dialog = page.getByRole("dialog", { name: "Export Drawing" });
  const card = dialog.getByRole("button", { name: /SVG that draws itself/ });
  await expect(card).toBeDisabled();
  await expect(card).toContainText("Needs a scene");
  await page.keyboard.press("Escape");

  const frame = (id: string, name: string, x: number, pathStep: number): SceneElement =>
    ({
      ...rectangleElement(id, x, 200),
      width: 300,
      height: 200,
      type: "frame",
      name,
      pathStep,
    }) as SceneElement;
  await load(page, [
    frame("one", "Home", 460, 0),
    frame("two", "The harbour", 800, 1),
    { ...rectangleElement("in-two", 850, 250), backgroundColor: "#ffd8a8", frameId: "two" },
  ]);
  await page.mouse.click(board.box.x + 900, board.box.y + 290);
  await page.keyboard.press("Control+Shift+E");
  await expect(dialog.getByRole("combobox", { name: "Scene" })).toHaveValue("two");
  await expect(dialog.getByRole("combobox").getByRole("option")).toHaveText([
    "1. Home",
    "2. The harbour",
  ]);
  const [download] = await Promise.all([page.waitForEvent("download"), card.click()]);
  expect(download.suggestedFilename()).toBe("the-harbour.svg");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 700 }, hasTouch: true });

  test("a scene is written out by a tap, and the card says what is not in the file", async ({
    page,
  }) => {
    await openBoard(page);
    await load(page, [
      ...svgScene(
        HARBOUR,
        { x: 20, y: 120, width: 340, height: 240 },
        { x: 30, y: 130, width: 320, height: 200 },
      ),
    ]);
    await planOf(page);
    await page.locator("canvas").first().focus();
    await page.keyboard.press("Control+Shift+E");
    const dialog = page.getByRole("dialog", { name: "Export Drawing" });
    await expect(dialog).toContainText("it has no camera and no sound");
    const card = dialog.getByRole("button", { name: /SVG that draws itself/ });
    const [download] = await Promise.all([page.waitForEvent("download"), card.tap()]);
    expect(download.suggestedFilename()).toBe("one.svg");
  });
});
