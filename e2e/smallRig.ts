import { expect, type Locator, type Page } from "@playwright/test";
import {
  rectangleElement,
  regionInk,
  sceneElements,
  selection,
  type SceneElement,
} from "./board.ts";

/**
 * What the phone's and the tablet's specs both ask of a leg that walks
 * (`docs/reference/mobile.md` › "Animate and Scene"): the same leg, the same looks at the
 * canvas and the same answers, whichever surface the rows are on.
 */

type Point = { x: number; y: number };

/**
 * A leg drawn with a finger, hanging under the body from its hip at (-75, 40): a line a
 * swing can bend, with its joint on the hip, and a second motion a small screen does not
 * show.
 */
export const WALKING_LEG = {
  ...rectangleElement("leg", -75, 40),
  type: "freedraw",
  width: 4,
  height: 48,
  strokeWidth: 4,
  points: Array.from({ length: 9 }, (_, index) => [Math.round(Math.sin(index) * 2), index * 6]),
  frameId: "scene",
  joint: { x: 0, y: 0 },
  motion: [{ kind: "swing" }, { kind: "bob", amount: "small" }],
} as SceneElement;

/** Where a point of the board is on the screen: the engine's camera, on the canvas's box. */
function onScreen(page: Page, world: Point): Promise<Point> {
  return page.evaluate((at) => {
    const engine = window.__drawEngine!;
    const canvas = document.querySelector("canvas")!.getBoundingClientRect();
    const { x, y, scale } = engine.camera;
    return { x: canvas.left + at.x * scale + x, y: canvas.top + at.y * scale + y };
  }, world);
}

/** How much of a strip of paper, 12 wide and 36 long under `hip`, is ink: the leg there. */
export async function legInk(page: Page, hip: Point): Promise<number> {
  const canvas = (await page.locator("canvas").first().boundingBox())!;
  const [a, b] = [
    await onScreen(page, { x: hip.x - 6, y: hip.y + 6 }),
    await onScreen(page, { x: hip.x + 6, y: hip.y + 42 }),
  ];
  return regionInk(page, {
    left: a.x - canvas.x,
    top: a.y - canvas.y,
    right: b.x - canvas.x,
    bottom: b.y - canvas.y,
  });
}

/**
 * The page in French. It is written and has no switch yet, so it is asked for before the
 * page loads, in development only (`draw-chrome/wordsFor.ts`).
 */
export async function inFrench(page: Page): Promise<void> {
  await page.addInitScript(() => ((window as { __words?: string }).__words = "fr"));
}

/** Nothing runs past `surface`, no word past its button, and no choice takes two lines. `name` is what it is called. */
export async function nothingIsCutOff(surface: Locator, name: string): Promise<void> {
  expect(
    await surface.evaluate((node) => node.scrollWidth - node.clientWidth),
    `no row is wider than the ${name}`,
  ).toBeLessThanOrEqual(0);
  const cut = await surface.evaluate((node) =>
    Array.from(node.querySelectorAll("button"))
      .filter((button) => button.scrollWidth > button.clientWidth)
      .map((button) => button.textContent?.trim()),
  );
  expect(cut, "a word wider than its button").toEqual([]);
  const twoLines = await surface.evaluate((node) =>
    Array.from(node.querySelectorAll('.seg button, [role="radio"]'))
      .filter((button) => {
        const words = document.createRange();
        words.selectNodeContents(button);
        return new Set(Array.from(words.getClientRects(), (rect) => Math.round(rect.top))).size > 1;
      })
      .map((button) => button.textContent?.trim()),
  );
  expect(twoLines, "a choice on two lines").toEqual([]);
}

/**
 * The tap wrote the leg's first act so that its hip lands under the finger, and did
 * nothing else: no pick left on, nothing else selected, nothing drawn.
 */
export async function theTapMovedTheAct(
  page: Page,
  { hip, there, bar, elements }: { hip: Point; there: Point; bar: Locator; elements: number },
): Promise<void> {
  const actsOf = async () =>
    (await sceneElements(page)).find((element) => element.id === "leg")!.acts;
  await expect
    .poll(async () => Math.round((await actsOf())?.[0]?.dx ?? 0), {
      message: "across: from its hip to the finger",
    })
    .toBe(there.x - hip.x);
  expect(Math.round((await actsOf())![0]!.dy!), "and up").toBe(there.y - hip.y);
  await expect(bar, "one tap, and it is over").toHaveCount(0);
  expect(await selection(page), "the tap selected nothing else").toEqual(["leg"]);
  expect((await sceneElements(page)).length, "and drew nothing").toBe(elements);
}

/** The board shows the leg where it was sent, with no pointer over the act's rows. */
export async function theLegIsShownWhereItWent(
  page: Page,
  hip: Point,
  there: Point,
): Promise<void> {
  await expect.poll(() => legInk(page, there), "the leg, where it was sent").toBeGreaterThan(0.15);
  expect(await legInk(page, hip), "and not where it was drawn").toBe(0);
}
