import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  clickElement,
  focusBoard,
  openBoard,
  rectangleElement,
  type SceneElement,
} from "./board.ts";

/**
 * The one panel (`panelTabs.ts`): the selection's tab and the board's, in the same box.
 * What used to open a sidebar of its own — the presentation path — is a section of the
 * board tab, and there is no second panel on the board to open.
 */

const inspector = (page: Page) => page.getByRole("complementary", { name: "Style inspector" });
const boardTab = (page: Page) => page.getByRole("dialog", { name: "Board" });
const tab = (page: Page, name: string) => inspector(page).getByRole("tab", { name });

const FRAME = {
  ...rectangleElement("intro", 760, 380),
  type: "frame",
  width: 260,
  height: 180,
  name: "Intro",
} as SceneElement;

const SCENE: SceneElement[] = [rectangleElement("box", 560, 240), FRAME];

test("a selection's panel offers the board tab, and the board tab outlives the selection", async ({
  page,
}) => {
  const board = await openBoard(page, "panel", { scene: SCENE });
  await expect(inspector(page), "nothing selected, nothing asked for").toHaveCount(0);

  await clickElement(board, 0);
  await expect(tab(page, "Rectangle")).toHaveAttribute("aria-selected", "true");
  await expect(tab(page, "Board")).toHaveAttribute("aria-selected", "false");
  await expect(inspector(page).getByText("Stroke", { exact: true })).toBeVisible();

  await tab(page, "Board").click();
  await expect(boardTab(page)).toBeVisible();
  await expect(boardTab(page).getByRole("button", { name: "Scene 1: Intro" })).toBeVisible();
  await expect(inspector(page).getByText("Stroke", { exact: true })).toHaveCount(0);
  await expect(page.locator(".path-badge"), "the scene wears its number").toHaveCount(1);

  // The board tab is sticky: clearing the selection leaves it up, now the only tab.
  await focusBoard(board);
  await expect(boardTab(page)).toBeVisible();
  await expect(inspector(page).getByRole("tab")).toHaveCount(1);

  await inspector(page).getByRole("button", { name: "Close the board panel" }).click();
  await expect(inspector(page)).toHaveCount(0);
  await expect(page.locator(".path-badge")).toHaveCount(0);
  await expect(page.locator('[class*="path-panel"]'), "no second panel exists").toHaveCount(0);
});

test("the top bar's Board panel button and the canvas menu both open the board tab", async ({
  page,
}) => {
  const board = await openBoard(page, "panel", { scene: SCENE });
  const scenes = page.getByRole("button", { name: "Board panel", exact: true });

  await expect(scenes).toHaveAttribute("aria-pressed", "false");
  await scenes.click();
  await expect(boardTab(page)).toBeVisible();
  await expect(scenes).toHaveAttribute("aria-pressed", "true");
  await scenes.click();
  await expect(inspector(page)).toHaveCount(0);

  const { box } = board;
  await page.mouse.click(box.x + 1100, box.y + 600, { button: "right" });
  await page.getByRole("menuitem", { name: "Scenes…" }).click();
  await expect(boardTab(page)).toBeVisible();
  await expect(
    boardTab(page).getByRole("button", { name: "Scene 1: Intro" }),
    "it takes the focus as the sidebar did",
  ).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(inspector(page)).toHaveCount(0);
});

test("a folded section stays folded when the panel comes back", async ({ page }) => {
  const board = await openBoard(page, "panel", { scene: SCENE });
  await clickElement(board, 0);

  const arrange = inspector(page).getByRole("button", { name: "Arrange", exact: true });
  await expect(arrange).toHaveAttribute("aria-expanded", "true");
  await expect(inspector(page).getByText("Layers", { exact: true })).toBeVisible();

  await arrange.click();
  await expect(arrange).toHaveAttribute("aria-expanded", "false");
  await expect(inspector(page).getByText("Layers", { exact: true })).toBeHidden();
  await expect(
    inspector(page).getByText("Stroke", { exact: true }),
    "only the one section folds",
  ).toBeVisible();

  await focusBoard(board);
  await expect(inspector(page)).toHaveCount(0);
  await clickElement(board, 0);
  await expect(arrange).toHaveAttribute("aria-expanded", "false");
});
