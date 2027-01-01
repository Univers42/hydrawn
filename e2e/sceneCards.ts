import type { Browser, Locator, Page } from "@playwright/test";
import { openBoard, relay, sceneElements, type Board, type SceneElement } from "./board.ts";

/** Scenes as cards (`docs/reference/flip.md`): what the specs about them share. */

const STYLE = {
  angle: 0,
  strokeColor: "#1e1e1e",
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
};

export const SAID = "A little girl asks why the sea is blue.";

export const frame = (id: string, name: string, x: number, more: Partial<SceneElement> = {}) =>
  ({
    ...STYLE,
    id,
    type: "frame",
    name,
    x,
    y: 240,
    width: 320,
    height: 200,
    ...more,
  }) as SceneElement;

/** Its drawing: a red sheet as big as the scene, so that a press on it is a press on a drawing. */
export const picture = (id: string, x: number) =>
  ({
    ...STYLE,
    id: `drawing-${id}`,
    type: "rectangle",
    x,
    y: 240,
    width: 320,
    height: 200,
    backgroundColor: "#ff0000",
    frameId: id,
  }) as SceneElement;

/** Two scenes side by side: the first says something, the second nothing yet. */
export const board = (): SceneElement[] => [
  frame("one", "Intro", 460, { scene: { note: SAID, target: 3600 } }),
  picture("one", 460),
  frame("two", "Beach", 820),
  picture("two", 820),
];

export const turner = (page: Page, name: string): Locator =>
  page.getByRole("button", { name: `Show the back of “${name}”` });
export const back = (page: Page, name: string): Locator =>
  page.getByRole("group", { name: `The back of ${name}` });
export const words = (page: Page, name: string): Locator =>
  back(page, name).getByRole("textbox", { name: /^What is said/ });

/** What the scene shows, in her words: the second part of its back. */
export const about = (page: Page, name: string): Locator =>
  back(page, name).getByRole("textbox", { name: /^What scene \d+ shows/ });

/** Presses the middle of scene `id`, where the engine has it now. */
export async function pressMiddle(page: Page, id: string, options = {}): Promise<void> {
  const { x, y, width, height, left, top } = await placeOf(page, id);
  await page.mouse.click(left + x + width / 2, top + y + height / 2, options);
}

/** The panel's board tab, where the scenes are listed. */
export async function openScenes(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Open main menu" }).click();
  await page.getByRole("menuitem", { name: "Scenes…" }).click();
}

/** Where the engine paints scene `id`, and where the canvas is in the page. */
export function placeOf(page: Page, id: string) {
  return page.evaluate((id) => {
    const place = window.__drawEngine!.sceneBoxes().find((each) => each.id === id)!;
    const { left, top } = document.querySelector("canvas")!.getBoundingClientRect();
    return { ...place, left, top };
  }, id);
}

/** How far the back of `id` is from where the engine paints its frame: its worst side. */
export function astray(page: Page, id: string): Promise<number> {
  return page.evaluate((id) => {
    const place = window.__drawEngine!.sceneBoxes().find((each) => each.id === id)!;
    const canvas = document.querySelector("canvas")!.getBoundingClientRect();
    const card = document.querySelector(`[data-back="${id}"]`)?.getBoundingClientRect();
    if (!card) return Infinity;
    return Math.max(
      Math.abs(card.left - canvas.left - place.x),
      Math.abs(card.top - canvas.top - place.y),
      Math.abs(card.width - place.width),
      Math.abs(card.height - place.height),
    );
  }, id);
}

export const noteOf = async (page: Page, id: string) =>
  (await sceneElements(page)).find((element) => element.id === id)?.scene?.note ?? "";

export const aboutOf = async (page: Page, id: string) =>
  (await sceneElements(page)).find((element) => element.id === id)?.text ?? "";

export const selection = (page: Page) => page.evaluate(() => window.__drawEngine!.getSelection());

const HOST = { name: "Ana", color: "#e03131" };

export async function together(page: Page, browser: Browser) {
  const live = relay();
  await page.addInitScript((profile) => {
    localStorage.setItem("drawnosaurus:collabProfile", JSON.stringify(profile));
  }, HOST);
  const host: Board = await openBoard(page, "e2e", { live: live.join, scene: board() });
  const hash = new URL(page.url()).hash;
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const colleague: Board = await openBoard(await context.newPage(), "e2e", {
    live: live.join,
    hash,
    scene: board(),
  });
  return { host, colleague, close: () => context.close() };
}
