import type { Locator, Page } from "@playwright/test";
import { expect } from "./fixtures.ts";
import { rectangleElement, sceneElements, type SceneElement } from "./board.ts";

/**
 * Pictures for the specs that bring one in: made by the browser, of marks that are known,
 * so that "its left line is drawn and its right one is not" is ink at a known place.
 * Neutral, and the project's own (`docs/reference/playback.md` › "A picture is drawn in",
 * `vectorize.md` › "Drawn lines").
 */

export type Box = { x: number; y: number; width: number; height: number };

/** A straight mark on a picture, in the picture's own pixels. */
export interface Mark {
  from: [number, number];
  to: [number, number];
  width: number;
  colour?: string;
}

/** A filled disc with a dark ring round it. */
export interface Disc {
  at: [number, number];
  radius: number;
  colour: string;
}

export const INK = "#1e1e1e";

/**
 * A sheet `width` by `height` — white, or `paper` — with `marks` on it, round at their
 * ends, and `discs`: as a PNG `data:` URL. Drawn by a canvas, so every edge is soft as a real picture's is.
 * Works on any page, a blank one included, so a scene can be made before a board opens.
 */
export function drawnPicture(
  page: Page,
  size: { width: number; height: number },
  marks: readonly Mark[],
  discs: readonly Disc[] = [],
  paper = "#ffffff",
): Promise<string> {
  return page.evaluate(
    ({ size, marks, discs, ink, paper }) => {
      const canvas = document.createElement("canvas");
      canvas.width = size.width;
      canvas.height = size.height;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = paper;
      ctx.fillRect(0, 0, size.width, size.height);
      ctx.lineCap = "round";
      for (const disc of discs) {
        ctx.beginPath();
        ctx.arc(disc.at[0], disc.at[1], disc.radius, 0, Math.PI * 2);
        ctx.fillStyle = disc.colour;
        ctx.fill();
        ctx.strokeStyle = ink;
        ctx.lineWidth = 4;
        ctx.stroke();
      }
      for (const mark of marks) {
        ctx.beginPath();
        ctx.moveTo(mark.from[0], mark.from[1]);
        ctx.lineTo(mark.to[0], mark.to[1]);
        ctx.strokeStyle = mark.colour ?? ink;
        ctx.lineWidth = mark.width;
        ctx.stroke();
      }
      return canvas.toDataURL("image/png");
    },
    { size, marks, discs, ink: INK, paper },
  );
}

/**
 * A picture with no paper and no line: a slope from one colour to another, as a sky is.
 * What the plan calls a photograph, and scribbles in.
 */
export function slopedPicture(
  page: Page,
  size: { width: number; height: number },
): Promise<string> {
  return page.evaluate((size) => {
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext("2d")!;
    const slope = ctx.createLinearGradient(0, 0, size.width, size.height);
    slope.addColorStop(0, "#1f3a6e");
    slope.addColorStop(0.5, "#c9703a");
    slope.addColorStop(1, "#3a2a55");
    ctx.fillStyle = slope;
    ctx.fillRect(0, 0, size.width, size.height);
    return canvas.toDataURL("image/png");
  }, size);
}

/** A scene `frame` wide with one picture `id` in it at `box`. */
export function pictureScene(
  dataUrl: string,
  frame: Box,
  box: Box,
  more: Partial<SceneElement> = {},
): SceneElement[] {
  return [
    {
      ...rectangleElement("scene", frame.x, frame.y),
      ...frame,
      type: "frame",
      name: "One",
      pathStep: 0,
    },
    {
      ...rectangleElement("picture", box.x, box.y),
      ...box,
      type: "image",
      roundness: null,
      frameId: "scene",
      dataUrl,
      ...more,
    },
  ] as SceneElement[];
}

/**
 * The plan the engine packs for a picture twice as wide as it is tall with a line across
 * its top left (a tenth to six tenths of the way across, a fifth of the way down) and a
 * line down its right (nine tenths across, a tenth to nine tenths down) — two things, in
 * that order. For a spec that is about what is done with a plan and not about reading one.
 */
export const TWO_LINES_PLAN = "p1:AAAAQAACAAEAAADlAAIAmhkzM5mZMzMBAAAATAECAGbmmhlm5mbm";

/** The smallest picture there is: one white pixel. For a spec that never looks at it. */
export const ONE_PIXEL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

/**
 * A scene with a picture that already has its plan ({@link TWO_LINES_PLAN}), for the rows
 * of a drawn picture on a small screen: the frame the phone and the tablet specs use.
 */
export function plannedPictureScene(): SceneElement[] {
  return pictureScene(
    ONE_PIXEL,
    { x: -160, y: -200, width: 320, height: 300 },
    { x: -120, y: -120, width: 240, height: 120 },
    { drawPlan: TWO_LINES_PLAN },
  );
}

/**
 * Sets the order a planned picture is drawn in from a small screen's rows, and checks
 * what both small screens must: the row is there with its four choices, the tap writes
 * the engine's word, the choice reads back pressed, every button is inside `rows`, and
 * the row goes when the picture is not drawn any more.
 */
export async function setsTheOrderByATap(page: Page, rows: Locator): Promise<void> {
  const order = rows.getByRole("group", { name: "The order the picture is drawn in" });
  await expect(order.getByRole("button")).toHaveText([
    "As it comes",
    "Left to right",
    "Top to bottom",
    "Outside in",
  ]);
  await expect(rows).toContainText("The picture is drawn along its own lines");
  await order.getByRole("button", { name: "Top to bottom" }).tap();
  await expect(order.getByRole("button", { name: "Top to bottom" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const picture = async () => (await sceneElements(page)).find((el) => el.id === "picture")!;
  expect((await picture()).enter).toEqual({ order: "down" });
  // No word of it runs past its button, and no button past the rows it is in.
  const within = (await rows.boundingBox())!;
  for (const button of await order.getByRole("button").all()) {
    const box = (await button.boundingBox())!;
    expect(box.x, "a choice runs off the left").toBeGreaterThanOrEqual(within.x);
    expect(box.x + box.width, "a choice runs off the right").toBeLessThanOrEqual(
      within.x + within.width + 0.5,
    );
    expect(
      await button.evaluate((el) => el.scrollWidth <= el.clientWidth),
      "a word is cut off",
    ).toBe(true);
  }
  await rows
    .getByRole("group", { name: "How it enters" })
    .getByRole("button", { name: "Fade", exact: true })
    .tap();
  await expect(order, "a picture that fades in is not drawn in any order").toHaveCount(0);
  expect((await picture()).enter, "its order is kept for when it is drawn").toEqual({
    kind: "fade",
    order: "down",
  });
}

/** Waits for the picture `id` to have been given its plan, and returns it. */
export async function planOf(page: Page, id = "picture"): Promise<string> {
  await expect
    .poll(async () => (await sceneElements(page)).find((el) => el.id === id)?.drawPlan, {
      message: "the picture's plan is read and kept",
      timeout: 20_000,
    })
    .toBeDefined();
  return (await sceneElements(page)).find((el) => el.id === id)!.drawPlan!;
}

/** Shows a scene `t` ms after it began, and waits for the picture of it. */
export async function showAt(page: Page, scene: string, t: number): Promise<void> {
  await page.evaluate(([id, at]) => window.__drawEngine!.setPlayback(id, at), [scene, t] as const);
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
}

/**
 * What the canvas shows in `region` (CSS pixels of the page): how many pixels are paper,
 * how many are dark ink, and how many are anything else.
 */
export function regionMarks(
  page: Page,
  region: Box,
): Promise<{ paper: number; dark: number; other: number; all: number }> {
  return page.evaluate(({ x, y, width, height }) => {
    const canvas = document.querySelector("canvas")!;
    const rect = canvas.getBoundingClientRect();
    const ratio = canvas.width / rect.width;
    const image = canvas
      .getContext("2d")!
      .getImageData((x - rect.left) * ratio, (y - rect.top) * ratio, width * ratio, height * ratio);
    const count = { paper: 0, dark: 0, other: 0, all: 0 };
    for (let at = 0; at < image.data.length; at += 4) {
      const [r, g, b, a] = [
        image.data[at]!,
        image.data[at + 1]!,
        image.data[at + 2]!,
        image.data[at + 3]!,
      ];
      count.all += 1;
      if (a < 16 || (r > 244 && g > 244 && b > 244)) count.paper += 1;
      else if (r < 90 && g < 90 && b < 90) count.dark += 1;
      else count.other += 1;
    }
    return count;
  }, region);
}

/** Every pixel of `region` as the canvas has it now, to compare two moments by. */
export function regionPixels(page: Page, region: Box): Promise<number[]> {
  return page.evaluate(({ x, y, width, height }) => {
    const canvas = document.querySelector("canvas")!;
    const rect = canvas.getBoundingClientRect();
    const ratio = canvas.width / rect.width;
    return Array.from(
      canvas
        .getContext("2d")!
        .getImageData(
          (x - rect.left) * ratio,
          (y - rect.top) * ratio,
          width * ratio,
          height * ratio,
        ).data,
    );
  }, region);
}
