import type { BrowserContext, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  openBoard,
  rectangleElement,
  sceneElements,
  type Board,
  type SceneElement,
} from "./board.ts";
import { exportedSceneSvg } from "./exports.ts";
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
  await expect(dialog.getByRole("status")).toHaveText(/^12 lines · 7 filled shapes · \d+ points$/);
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
    // The bird, and the water's dashes: the last is all the line has left, shorter than wide.
    ...Array<string>(12).fill("freedraw"),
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

test("a colour in another colour space is the colour it is seen as, and not black", async ({
  page,
}) => {
  const board = await openBoard(page);
  // Pure red and pure green, said the long way.
  const modern = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200">
    <linearGradient id="g"><stop stop-color="color(srgb 0 1 0)" stop-opacity="0.5"/></linearGradient>
    <rect x="10" y="10" width="90" height="70" fill="color(srgb 1 0 0)"/>
    <rect x="110" y="10" width="90" height="70" fill="url(#g)"/>
    <rect x="210" y="10" width="90" height="70" fill="oklch(0.628 0.2577 29.23 / 0.5)"/></svg>`;
  await load(page, svgScene(modern, FRAME, BOX));
  await vectorize(board);
  const dialog = page.getByRole("dialog", { name: "Vectorize image" });
  await expect(dialog.getByRole("status")).toHaveText(/^3 filled shapes · /);
  await dialog.getByRole("button", { name: "Insert", exact: true }).click();
  const made = (await sceneElements(page)).slice(1);
  const channels = (at: number) =>
    [1, 3, 5].map((from) => Number.parseInt(made[at]!.backgroundColor!.slice(from, from + 2), 16));
  for (const [at, seen] of [
    [0, [255, 0, 0]],
    [1, [0, 255, 0]],
    [2, [255, 0, 0]],
  ] as const) {
    const off = channels(at).map((channel, i) => Math.abs(channel - seen[i]!));
    expect(Math.max(...off), `shape ${at}: ${made[at]!.backgroundColor}`).toBeLessThan(4);
  }
  // Half as strong by its stop, and half as strong by itself.
  for (const at of [1, 2]) {
    expect(Math.abs((made[at]!.opacity as number) - 50), `shape ${at}`).toBeLessThan(1);
  }
});

/** What is asked here of a reading (`svgShapes.ts` › `SvgReading`). */
interface SvgRead {
  shapes: {
    shapes: { strokeWidth?: number; dashes?: number[]; dashFrom?: number; pathLength?: number }[];
  };
  unread: { clips: number };
}

/** What reading one SVG with `inside` it comes to, in the page: its shapes, its unread. */
async function readSvg(page: Page, inside: string, size = { width: 300, height: 200 }) {
  const { width, height } = size;
  return page.evaluate(
    async (url) => {
      const from = "/src/lib/draw-chrome/svgShapes.ts";
      const { readSvgShapes } = (await import(from)) as {
        readSvgShapes(url: string): Promise<SvgRead>;
      };
      return readSvgShapes(url);
    },
    svgUrl(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${inside}</svg>`,
    ),
  );
}

test("a line's width and its dashes may be shares of the picture, and a path may say its own length", async ({
  page,
}) => {
  await openBoard(page);
  // A hundredth of 300 by 200 is a hundredth of 255: √((300² + 200²) / 2).
  const { shapes } = await readSvg(
    page,
    `<rect x="20" y="20" width="200" height="100" fill="none" stroke="#000" stroke-width="2%"/>
     <path d="M20 150H280" stroke="#000" stroke-width="4" stroke-dasharray="4% 10" stroke-dashoffset="-1%"/>
     <svg x="0" y="0" width="100" height="100" viewBox="0 0 10 10" overflow="visible">
       <path d="M1 1H9" stroke="#000" stroke-width="10%"/>
     </svg>
     <path d="M20 180H280" stroke="#000" stroke-width="8" stroke-dasharray="1 1" pathLength="10"/>`,
  );
  const [box, dashed, nested, measured] = shapes.shapes;
  const hundredth = Math.hypot(300, 200) / Math.SQRT2 / 100;
  expect(box!.strokeWidth).toBeCloseTo(2 * hundredth, 3);
  expect(dashed!.dashes![0]).toBeCloseTo(4 * hundredth, 3);
  expect(dashed!.dashes![1], "a plain number is what it is").toBe(10);
  expect(dashed!.dashFrom).toBeCloseTo(-hundredth, 3);
  expect(nested!.strokeWidth, "a share of the picture it is in").toBeCloseTo(1, 3);
  expect([measured!.pathLength, box!.pathLength]).toEqual([10, undefined]);
});

test("what a picture inside an SVG cuts off is counted, and what it only holds is not", async ({
  page,
}) => {
  await openBoard(page);
  const inner = (more: string, bar: string) =>
    `<svg x="50" y="20" width="100" height="100" viewBox="0 0 10 10" ${more}><rect ${bar} y="2" height="4"/></svg>`;
  const out = 'x="-5" width="20"';
  const clips = async (inside: string) => (await readSvg(page, inside)).unread.clips;
  expect(await clips(inner("", out)), "it sticks out").toBe(1);
  expect(await clips(inner("", 'x="1" width="8"')), "all of it is in there").toBe(0);
  expect(await clips(inner('overflow="visible"', out)), "it cuts nothing").toBe(0);
  expect(
    await clips(
      `<symbol id="s" viewBox="0 0 10 10"><rect ${out} y="2" height="4"/></symbol><use href="#s" width="50" height="50"/>`,
    ),
    "a symbol is one too",
  ).toBe(1);
});

/** SVGs of a few lines that ask for a great deal, and how many shapes are read of each. */
const HOSTILE: ReadonlyArray<{ what: string; inside: () => string; read: number | null }> = [
  {
    what: "a hundred million copies of one shape",
    inside: () => {
      const tens = Array.from(
        { length: 8 },
        (_, i) => `<g id="n${i + 1}">${`<use href="#n${i}"/>`.repeat(10)}</g>`,
      ).join("");
      return `<defs><path id="n0" d="M0 0h9v9z"/>${tens}</defs><use href="#n8"/>`;
    },
    read: null,
  },
  {
    what: "a blend of five thousand colours on every shape",
    inside: () =>
      `<linearGradient id="b">${`<stop stop-color="#123456"/>`.repeat(5_000)}</linearGradient>` +
      `<path fill="url(#b)" d="M0 0h9v9z"/>`.repeat(400),
    read: 400,
  },
  {
    what: "ten thousand blends",
    inside: () =>
      Array.from(
        { length: 10_000 },
        (_, i) =>
          `<linearGradient id="b${i}"><stop stop-color="#123456"/></linearGradient>` +
          (i < 4_000 ? `<path fill="url(#b${i})" d="M0 0h9v9z"/>` : ""),
      ).join(""),
    read: 4_000,
  },
  {
    what: "sixty thousand colours, each in another colour space",
    inside: () =>
      `<linearGradient id="b">${Array.from(
        { length: 60_000 },
        (_, i) => `<stop stop-color="oklch(0.7 0.1 ${i / 200})"/>`,
      ).join("")}</linearGradient><path fill="url(#b)" d="M0 0h9v9z"/>`,
    read: 1,
  },
  {
    what: "groups thousands deep",
    inside: () =>
      `${"<g>".repeat(4_500)}${`<path d="M0 0h9v9z"/>`.repeat(3_000)}${"</g>".repeat(4_500)}`,
    read: null,
  },
];

for (const { what, inside, read } of HOSTILE) {
  test(`an SVG that asks for ${what} is read, or given up, at once`, async ({ page }) => {
    await openBoard(page);
    // Only read, and never shown, which saying no size leaves out: a browser asked to
    // show a hundred million shapes stops, whoever asks it.
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200">${inside()}</svg>`;
    const reading = await page.evaluate(async (url) => {
      const from = "/src/lib/draw-chrome/svgShapes.ts";
      const { readSvgShapes } = (await import(from)) as {
        readSvgShapes(url: string): Promise<{ shapes: { shapes: unknown[] } } | null>;
      };
      const began = performance.now();
      const found = await readSvgShapes(url);
      return { shapes: found?.shapes.shapes.length ?? null, took: performance.now() - began };
    }, svgUrl(svg));
    expect(reading.shapes).toBe(read);
    expect(reading.took, "in milliseconds").toBeLessThan(3_000);
    await expect(page.locator("iframe[sandbox]"), "nothing left of reading it").toHaveCount(0);
  });
}

/**
 * What a drawing program leaves in every file it writes, and what an animated SVG has
 * between its shapes: things that are no shape, among those that are.
 */
test("an SVG as Inkscape writes it, or with its own animation, is read as its shapes", async ({
  page,
}) => {
  await openBoard(page);
  const lines = `<path d="M20 100H280" stroke="#000"/><path d="M20 50H280" stroke="#000"/>`;
  const files = {
    plain: lines,
    inkscape: `<sodipodi:namedview xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd" pagecolor="#fff"/>${lines}`,
    animated: `<g>${lines}<animateTransform attributeName="transform" type="rotate" values="0;5" dur="1s"/></g>`,
    view: `<view id="near" viewBox="0 0 10 10"/>${lines}`,
  };
  const read = await page.evaluate(
    async (urls) => {
      const from = "/src/lib/draw-chrome/svgShapes.ts";
      const { readSvgShapes } = (await import(from)) as {
        readSvgShapes(url: string): Promise<{ shapes: { shapes: unknown[] } } | null>;
      };
      const count = async ([name, url]: [string, string]) => [
        name,
        await readSvgShapes(url).then(
          (found) => found?.shapes.shapes.length ?? null,
          (error: unknown) => String(error),
        ),
      ];
      return Object.fromEntries(await Promise.all(Object.entries(urls).map(count)));
    },
    Object.fromEntries(
      Object.entries(files).map(([name, inside]) => [
        name,
        svgUrl(
          `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200" viewBox="0 0 320 200">${inside}</svg>`,
        ),
      ]),
    ),
  );
  expect(read).toEqual({ plain: 2, inkscape: 2, animated: 2, view: 2 });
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

/**
 * What is easy to write one way and play another: in steps, things of a group whose turns
 * fall between two of them; a line that carries its own width round a sharp corner; two
 * things over one box, each uncovered from a side of its own.
 */
function onSteps(): SceneElement[] {
  const [frame] = svgScene(HARBOUR, FRAME, BOX);
  const at = (id: string, x: number, y: number, more: object): SceneElement =>
    ({
      ...rectangleElement(id, FRAME.x + x, FRAME.y + y),
      frameId: "scene",
      roughness: 0,
      ...more,
    }) as SceneElement;
  const run = Array.from({ length: 9 }, (_, i): [number, number] => [i * 10, 0]);
  const spike = [
    [0, 0],
    [60, 0],
    [120, 0],
    [60, 30],
    [0, 60],
  ];
  return [
    { ...frame!, scene: { step: 3 } } as SceneElement,
    ...[0, 1, 2, 3].map((i) =>
      at(`run-${i}`, 30 + i * 100, 40, {
        type: "freedraw",
        points: run,
        width: 80,
        height: 0,
        strokeWidth: 12,
        groupIds: ["runs"],
      }),
    ),
    at("spike", 40, 120, {
      type: "freedraw",
      points: spike,
      pressures: spike.map(() => 1),
      width: 120,
      height: 60,
      strokeWidth: 24,
    }),
    at("left", 260, 120, { backgroundColor: "#a5d8ff", enter: { kind: "wipe", from: "left" } }),
    at("top", 260, 120, {
      strokeColor: "#e03131",
      strokeWidth: 8,
      enter: { kind: "wipe", from: "top", with: true },
    }),
  ];
}

/** What a file shows at each of `moments`, shares of the scene's drawing, beside the board. */
async function fileBesideBoard(
  { page, context }: { page: Page; context: BrowserContext },
  scene: SceneElement[],
  moments: number[],
): Promise<void> {
  const board = await openBoard(page);
  await load(page, scene);
  if (scene.some(({ type }) => type === "image")) await planOf(page);
  await board.canvas.focus();
  const { name, svg } = await exportedSceneSvg(page);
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
  for (const share of moments) {
    await showAt(page, "scene", total * share);
    const shown = await canvasPicture(page, region);
    const file = pngUrl(await fileAt(reader, total * share));
    const { ink, unlike } = await compared(reader, shown, file);
    expect(ink, "more of it than the moment before").toBeGreaterThan(before);
    expect(unlike, `at ${share} of the way`).toBeLessThan(0.004);
    before = ink;
  }
}

test("SVG that draws itself: the file shows, by its own clock, what the board shows by its", async ({
  page,
  context,
}) => {
  await fileBesideBoard({ page, context }, manyWays(), [0.15, 0.4, 0.8, 1.2]);
});

test("SVG that draws itself: in a stepped scene too, round a sharp corner, and from two sides at once", async ({
  page,
  context,
}) => {
  await fileBesideBoard({ page, context }, onSteps(), [0.07, 0.17, 0.3, 0.55, 0.85, 1.2]);
});

test("SVG that draws itself plays in an <img>, with no script to help it", async ({
  page,
  context,
}) => {
  const board = await openBoard(page);
  // Sixteen tiles laid one after another, slowly: a machine that takes seconds to look at
  // the file for the first time still finds it at work.
  const tiles = Array.from({ length: 16 }, (_, at) => ({
    ...rectangleElement(
      `tile-${at}`,
      FRAME.x + 20 + (at % 4) * 160,
      FRAME.y + 20 + Math.floor(at / 4) * 100,
    ),
    width: 150,
    height: 90,
    backgroundColor: "#a5d8ff",
    fillStyle: "solid",
    frameId: "scene",
    enter: { kind: "wipe", speed: "slow" },
  }));
  await load(page, [...svgScene(HARBOUR, FRAME, BOX).slice(0, 1), ...tiles] as SceneElement[]);
  await board.canvas.focus();
  const { svg } = await exportedSceneSvg(page);
  const total = await drawMs(page);
  expect(total, "long enough to be caught at it").toBeGreaterThan(8000);
  const reader = await context.newPage();
  await reader.setContent(`<body style="margin:0;background:#fff">`);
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

test("the scene picker groups the scenes by presentation", async ({ page }) => {
  const board = await openBoard(page);
  const frame = (
    id: string,
    name: string,
    x: number,
    pathStep: number,
    film?: string,
  ): SceneElement =>
    ({
      ...rectangleElement(id, x, 200),
      width: 300,
      height: 200,
      type: "frame",
      name,
      pathStep,
      ...(film ? { film } : {}),
    }) as SceneElement;
  await load(page, [
    frame("l1", "Opening", 0, 0, "Launch"),
    frame("l2", "Closing", 340, 1, "Launch"),
    frame("p1", "Problem", 680, 0, "Pitch"),
    frame("p2", "Answer", 1020, 1, "Pitch"),
    frame("s1", "Scratch", 1360, 0),
  ]);
  await board.canvas.focus();
  await page.keyboard.press("Control+Shift+E");
  const select = page.getByRole("dialog", { name: "Export Drawing" }).getByRole("combobox", {
    name: "Scene",
  });
  await expect(select).toBeVisible();
  const groups = await select.evaluate((node) =>
    Array.from(node.querySelectorAll("optgroup"), (group) => ({
      label: group.label,
      options: Array.from(group.querySelectorAll("option"), (opt) => opt.textContent?.trim()),
    })),
  );
  expect(groups).toEqual([
    { label: "Launch", options: ["1. Opening", "2. Closing"] },
    { label: "Pitch", options: ["1. Problem", "2. Answer"] },
    { label: "Other scenes", options: ["1. Scratch"] },
  ]);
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

/**
 * A colour is uncovered through a clip, and a browser that gets that clip wrong leaves
 * stripes of the colour out of the finished picture, for good (`export/scene_svg.rs` ›
 * `bands`). It got it wrong for one box in twenty, so many are looked at, of the sizes the
 * first ones to go wrong were and of a hundred others.
 */
test("a scene that draws itself ends with all of every colour, whatever its size", async ({
  page,
}) => {
  await openBoard(page);
  const CELL = 460;
  const SIDE = 11;
  let seed = 11;
  const some = () => 40 + (380 * (seed = (seed * 16807) % 2147483647)) / 2147483647;
  const known = [
    [103, 344],
    [274, 49],
    [160, 283],
    [147, 130],
    [110, 255],
  ];
  const boxes: Box[] = Array.from({ length: SIDE * SIDE }, (_, i) => {
    const [width, height] = known[i] ?? [some(), some()];
    return {
      x: 20 + (i % SIDE) * CELL,
      y: 20 + Math.floor(i / SIDE) * CELL,
      width: width!,
      height: height!,
    };
  });
  await load(page, [
    {
      ...rectangleElement("scene", 0, 0),
      type: "frame",
      name: "Boxes",
      width: SIDE * CELL,
      height: SIDE * CELL,
      pathStep: 0,
    },
    ...boxes.map((box, i) => ({
      ...rectangleElement(`box-${i}`, box.x, box.y),
      ...box,
      frameId: "scene",
      roundness: null,
      roughness: 0,
      strokeColor: "transparent",
      backgroundColor: "#f3a158",
      fillStyle: "solid" as const,
    })),
  ]);
  const svg = await page.evaluate(() => window.__drawEngine!.exportSceneSvg("scene", {}));
  const size = 1210;
  await page.setViewportSize({ width: size, height: size });
  await openSvgFile(
    page,
    svg.replace(
      /<svg ([^>]*?)width="[^"]*" height="[^"]*"/,
      `<svg $1width="${size}" height="${size}"`,
    ),
  );
  const short = await page.evaluate(
    async ({ url, boxes, scale }) => {
      const image = new Image();
      image.src = url;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(image, 0, 0);
      return boxes.flatMap((box) => {
        const [x, y] = [Math.ceil(box.x * scale) + 1, Math.ceil(box.y * scale) + 1];
        const [w, h] = [Math.floor(box.width * scale) - 3, Math.floor(box.height * scale) - 3];
        const pixels = ctx.getImageData(x, y, w, h).data;
        let paper = 0;
        for (let at = 2; at < pixels.length; at += 4) if (pixels[at]! > 150) paper += 1;
        return paper > 0 ? [`${Math.round(box.width)} x ${Math.round(box.height)}: ${paper}`] : [];
      });
    },
    { url: pngUrl(await fileAt(page, 200_000)), boxes, scale: size / (SIDE * CELL) },
  );
  expect(short, "boxes with paper showing through their colour").toEqual([]);
});
