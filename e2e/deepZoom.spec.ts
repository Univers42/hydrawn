import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  camera,
  focusBoard,
  openBoard,
  rectangleElement,
  sceneElements,
  type Board,
  type SceneElement,
} from "./board.ts";

/**
 * Depth: the zoom goes from 1% to 10,000% (`docs/reference/camera.md` › "Limits"), so a
 * scene can sit inside a detail of a scene and a presentation can fly into it.
 *
 * The engine proves the rules (`ci_deep_zoom.rs`: what a hand does at either end is what it
 * does at 100%). This proves them through the chrome, with a real pointer and a real
 * keyboard: the pen is the same pen at both ends, a small box drawn deep is kept, a label
 * typed into it leaves it its size, and presenting lands on a frame past the old limit.
 */

async function zoomTo(page: Page, scale: number): Promise<void> {
  await page.evaluate((target) => {
    const engine = window.__drawEngine!;
    engine.zoomAt(0, 0, target / engine.camera.scale);
  }, scale);
}

/** A rectangle dragged out on the open canvas, `width` by `height` pixels. */
async function dragBox(
  board: Board,
  at: { x: number; y: number },
  size: { width: number; height: number },
): Promise<void> {
  const { page, box } = board;
  await focusBoard(board);
  await page.keyboard.press("r");
  await page.mouse.move(box.x + at.x, box.y + at.y);
  await page.mouse.down();
  for (let step = 1; step <= 5; step += 1) {
    await page.mouse.move(
      box.x + at.x + (size.width * step) / 5,
      box.y + at.y + (size.height * step) / 5,
    );
  }
  await page.mouse.up();
}

const rectangles = async (page: Page) =>
  (await sceneElements(page)).filter((element) => element.type === "rectangle");

test("the pen is the same pen at 1% and at 10,000%: a box is as big and as thick on screen", async ({
  page,
}) => {
  const board = await openBoard(page);
  const drawn: Array<{ zoom: number; width: number; height: number; stroke: number }> = [];
  for (const zoom of [1, 100, 0.01]) {
    await zoomTo(page, zoom);
    await dragBox(board, { x: 520, y: 260 }, { width: 160, height: 100 });
    const made = (await rectangles(page)).at(-1)!;
    expect(made.sizeScale, `the scale of a box drawn at ${zoom * 100}%`).toBe(
      zoom === 1 ? undefined : 1 / zoom,
    );
    drawn.push({
      zoom,
      width: made.width * zoom,
      height: made.height * zoom,
      stroke: (made.strokeWidth ?? 0) * zoom,
    });
  }
  expect(await rectangles(page), "all three were kept").toHaveLength(3);
  const [normal, near, far] = drawn as [(typeof drawn)[0], (typeof drawn)[0], (typeof drawn)[0]];
  for (const end of [near, far]) {
    expect(Math.abs(end.width - normal.width), `width at ${end.zoom * 100}%`).toBeLessThan(1);
    expect(Math.abs(end.height - normal.height), `height at ${end.zoom * 100}%`).toBeLessThan(1);
    expect(end.stroke, `thickness at ${end.zoom * 100}%`).toBeCloseTo(normal.stroke, 6);
  }
});

/**
 * Where the ink is in a region of the board, in canvas pixels: the box round every dark
 * pixel. Read off the canvas itself — what a person sees, which no scene field says.
 */
async function inkBox(
  page: Page,
  region: { x: number; y: number; width: number; height: number },
): Promise<{ width: number; height: number; pixels: number }> {
  return page.evaluate(({ x, y, width, height }) => {
    const canvas = document.querySelector("canvas")!;
    const ratio = canvas.width / canvas.getBoundingClientRect().width;
    const context = canvas.getContext("2d")!;
    const image = context.getImageData(x * ratio, y * ratio, width * ratio, height * ratio);
    let [left, top, right, bottom, pixels] = [Infinity, Infinity, -Infinity, -Infinity, 0];
    for (let row = 0; row < image.height; row += 1) {
      for (let column = 0; column < image.width; column += 1) {
        const at = (row * image.width + column) * 4;
        const dark =
          image.data[at]! < 110 && image.data[at + 1]! < 110 && image.data[at + 2]! < 110;
        if (!dark || image.data[at + 3]! < 128) continue;
        pixels += 1;
        left = Math.min(left, column);
        right = Math.max(right, column);
        top = Math.min(top, row);
        bottom = Math.max(bottom, row);
      }
    }
    if (pixels === 0) return { width: 0, height: 0, pixels };
    return { width: (right - left + 1) / ratio, height: (bottom - top + 1) / ratio, pixels };
  }, region);
}

test("at 10,000% a text and a freehand wave are painted as they are at 100%", async ({ page }) => {
  // The engine's tests measure with a stand-in. Only a browser shows what a canvas does
  // with a font of a fifth of a pixel — every glyph on one spot — or with a stroke whose
  // outline is simplified to a third of a unit: a wave came out a straight hairline.
  const board = await openBoard(page);
  const { box } = board;
  const text = { x: 760, y: 190, width: 260, height: 70 };
  const wave = { x: 430, y: 380, width: 300, height: 100 };
  const seen: Array<{ text: Awaited<ReturnType<typeof inkBox>>; wave: (typeof seen)[0]["text"] }> =
    [];
  for (const zoom of [1, 100]) {
    await zoomTo(page, zoom);
    await focusBoard(board);
    await page.keyboard.press("x");
    await page.mouse.move(box.x + 460, box.y + 420);
    await page.mouse.down();
    for (let step = 1; step <= 12; step += 1) {
      await page.mouse.move(box.x + 460 + step * 20, box.y + 420 + Math.sin(step) * 16);
    }
    await page.mouse.up();
    await page.keyboard.press("Escape");
    await page.keyboard.press("t");
    await page.mouse.click(box.x + 800, box.y + 220);
    await page.keyboard.type("Plain text");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect.poll(async () => (await inkBox(page, text)).pixels).toBeGreaterThan(0);
    seen.push({ text: await inkBox(page, text), wave: await inkBox(page, wave) });
  }
  const [normal, deep] = seen as [(typeof seen)[0], (typeof seen)[0]];
  // A line of text some ninety pixels long, and a wave some twenty high: both there.
  expect(normal.text.width).toBeGreaterThan(60);
  expect(normal.wave.height).toBeGreaterThan(12);
  for (const [what, a, b] of [
    ["the text's width", deep.text.width, normal.text.width],
    ["the text's height", deep.text.height, normal.text.height],
    ["the wave's width", deep.wave.width, normal.wave.width],
    ["the wave's height", deep.wave.height, normal.wave.height],
  ] as const) {
    expect(Math.abs(a - b), `${what}: ${a}px at 10,000%, ${b}px at 100%`).toBeLessThanOrEqual(3);
  }
});

test("at 10,000% a small box is kept, and a label typed into a box leaves it its size", async ({
  page,
}) => {
  const board = await openBoard(page);
  await zoomTo(page, 100);

  // Forty pixels across is four tenths of a drawing unit here. It is a box.
  await dragBox(board, { x: 500, y: 220 }, { width: 40, height: 30 });
  expect(await rectangles(page)).toHaveLength(1);

  await dragBox(board, { x: 500, y: 320 }, { width: 200, height: 120 });
  const before = (await rectangles(page)).at(-1)!;
  expect(before.width * 100).toBeCloseTo(200, 0);

  // Enter opens its label; the padding round it is five pixels here, not five units.
  await page.keyboard.press("Enter");
  await page.keyboard.type("hi");
  await page.keyboard.press("Escape");
  const elements = await sceneElements(page);
  const label = elements.find((element) => element.type === "text");
  const after = elements.find((element) => element.id === before.id)!;
  expect(label?.text).toBe("hi");
  expect(label?.containerId).toBe(before.id);
  expect(after.width, "the box is as wide as it was drawn").toBeCloseTo(before.width, 9);
  expect(after.height, "and as tall").toBeCloseTo(before.height, 9);
  // The label is the 100% label at the box's scale, and it is inside the box.
  expect(label!.sizeScale).toBe(0.01);
  expect(label!.fontSize! * 100).toBeGreaterThan(10);
  expect(label!.fontSize! * 100).toBeLessThan(40);
  expect(label!.x).toBeGreaterThan(after.x);
  expect(label!.x + label!.width).toBeLessThan(after.x + after.width);
  expect(label!.y).toBeGreaterThan(after.y);
  expect(label!.y + label!.height).toBeLessThan(after.y + after.height);
});

test("presenting flies into a frame eighty times smaller, past the old 3,000% limit", async ({
  page,
}) => {
  const frame = (id: string, name: string, x: number, y: number, width: number, height: number) =>
    ({ ...rectangleElement(id, x, y), type: "frame", name, width, height }) as SceneElement;
  // A scene, and a scene in a detail of it: sixteen units across, inside 1,280.
  const inner = { x: 632, y: 395, width: 16, height: 10 };
  const board = await openBoard(page, "depth", {
    scene: [
      frame("whole", "The whole", 0, 0, 1280, 800),
      frame("detail", "The detail", inner.x, inner.y, inner.width, inner.height),
      {
        ...rectangleElement("dot", inner.x + 4, inner.y + 3),
        width: 8,
        height: 4,
        backgroundColor: "#a5d8ff",
        frameId: "detail",
      } as SceneElement,
    ],
  });

  await focusBoard(board);
  await page.keyboard.press("Control+/");
  await page.keyboard.type("scenes");
  await page.keyboard.press("Enter");
  const panel = page.getByRole("dialog", { name: "Board" });
  await panel.getByRole("button", { name: "Present", exact: true }).click();
  await expect(page.getByText("1 / 2")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText("2 / 2")).toBeVisible();

  // It lands with the detail filling the screen: its four edges inside the view, and at
  // least two of them within the presenter's margin of the screen's own.
  const { width, height } = board.box;
  await expect
    .poll(
      async () => {
        const view = await camera(page);
        const left = inner.x * view.scale + view.x;
        const top = inner.y * view.scale + view.y;
        const right = (inner.x + inner.width) * view.scale + view.x;
        const bottom = (inner.y + inner.height) * view.scale + view.y;
        const inside = left >= 0 && top >= 0 && right <= width && bottom <= height;
        const fills = right - left >= width * 0.9 || bottom - top >= height * 0.9;
        return inside && fills ? view.scale : 0;
      },
      { timeout: 6_000 },
    )
    .toBeGreaterThan(30);
});
