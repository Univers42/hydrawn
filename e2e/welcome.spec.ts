import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { openBoard, pickTool, sceneElements, type SceneElement } from "./board.ts";

/**
 * An empty board's welcome: grey, hand-written hints that say where to start, and that
 * get out of the way the moment someone does. Excalidraw's welcome screen and its rule
 * (`App.tsx@1118751f:2511-2518`): an empty scene, the selection tool, no zen mode.
 *
 * And the project's GitHub, a small mark in a corner: there to be found, not in the way.
 */

const welcome = (page: Page) => page.getByTestId("welcome");
const github = (page: Page) => page.getByRole("link", { name: "Hydrawn on GitHub" });

const rectangle = (id: string): SceneElement & Record<string, unknown> => ({
  id,
  type: "rectangle",
  x: -400,
  y: -300,
  width: 120,
  height: 80,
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
  groupIds: [],
  version: 1,
  versionNonce: 1,
  updated: 0,
  isDeleted: false,
});

test("an empty board greets with hints, which a tool hides and the first drawing ends", async ({
  page,
}) => {
  const { box } = await openBoard(page, "welcome");
  await expect(welcome(page), "an empty board says nothing").toBeVisible();
  await expect(welcome(page)).toContainText("Pick a tool & start drawing!");
  await expect(welcome(page)).toContainText("Shortcuts & help");
  await expect(welcome(page)).toContainText("Double-click anywhere to write");

  // A tool in hand: the hints step aside, and come back with the selection tool.
  await pickTool(page, "Rectangle");
  await expect(welcome(page), "still there with a tool in hand").toBeHidden();
  await page.keyboard.press("Escape");
  await pickTool(page, "Select");
  await expect(welcome(page)).toBeVisible();

  // Drawn right through the words in the middle: they take no clicks.
  await pickTool(page, "Rectangle");
  await page.mouse.move(box.x + box.width / 2 - 80, box.y + box.height / 2 - 40);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2 + 40, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await sceneElements(page)).length).toBe(1);

  // Gone for good: not back with the selection tool, nor once the drawing is undone.
  await pickTool(page, "Select");
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await sceneElements(page)).length).toBe(0);
  await expect(welcome(page), "came back after the first drawing").toBeHidden();
});

test("a board that already has a drawing shows no welcome", async ({ page }) => {
  await openBoard(page, "welcomeful", { scene: [rectangle("r1")] });
  await expect.poll(async () => (await sceneElements(page)).length).toBe(1);
  await expect(welcome(page)).toBeHidden();
});

test("the project's GitHub is a quiet link in a corner, and opens in a new tab", async ({
  page,
}) => {
  await openBoard(page, "github");
  const link = github(page);
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", "https://github.com/Univers42/hydrawn");
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", /noopener/);

  // In the bottom-right corner, small.
  const viewport = page.viewportSize()!;
  const at = (await link.boundingBox())!;
  expect(at.x, "not at the right edge").toBeGreaterThan(viewport.width - 80);
  expect(at.y, "not near the bottom").toBeGreaterThan(viewport.height - 140);
  expect(at.width).toBeLessThanOrEqual(32);

  // Zen mode is the drawing alone.
  await page.keyboard.press("Alt+z");
  await expect(link, "still there in zen mode").toBeHidden();
});
