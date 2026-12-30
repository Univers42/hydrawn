import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  activeTool,
  clickElement,
  focusBoard,
  openBoard,
  pickTool,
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
    page.getByRole("application"),
    "opened with the mouse, it leaves the keys on the board",
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(inspector(page)).toHaveCount(0);

  // From the keyboard it takes the focus, on its first scene: the next key is the tab's.
  await scenes.focus();
  await page.keyboard.press("Enter");
  await expect(boardTab(page).getByRole("button", { name: "Scene 1: Intro" })).toBeFocused();
  // One step a press: to the board, and then the panel is shut.
  await page.keyboard.press("Escape");
  await expect(page.getByRole("application")).toBeFocused();
  await expect(boardTab(page)).toBeVisible();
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

/**
 * Taking a tool shows its look (`panelTabs.ts` › `Look`). Making a film leaves the board
 * tab open, and with it open the pencil had no colour anywhere.
 */
const strokeRow = (page: Page) => inspector(page).getByText("Stroke", { exact: true });
const focusRole = (page: Page) =>
  page.evaluate(() => document.activeElement?.getAttribute("role") ?? null);
const drag = async (page: Page, from: [number, number], to: [number, number]): Promise<void> => {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to, { steps: 5 });
  await page.mouse.up();
};

test("with the board tab open, a rectangle shows its colours until it is let go", async ({
  page,
}) => {
  const board = await openBoard(page, "panel", { scene: SCENE });
  const { box } = board;
  await page.getByRole("button", { name: "Board panel", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(boardTab(page)).toBeVisible();

  await pickTool(page, "Rectangle");
  await expect(strokeRow(page), "a tool in hand shows its colours").toBeVisible();
  await expect(boardTab(page)).toHaveCount(0);

  expect(await focusRole(page), "the tab had the keys; the tool gives them to the board").toBe(
    "application",
  );

  // The tool ends by itself, with what it made selected: its colours are still what is up.
  await drag(page, [box.x + 440, box.y + 420], [box.x + 540, box.y + 500]);
  expect(await activeTool(page)).toBe("select");
  await expect(strokeRow(page)).toBeVisible();
  await expect(boardTab(page)).toHaveCount(0);

  await page.keyboard.press("Escape");
  await expect(boardTab(page), "let go, the scenes are back").toBeVisible();
  expect(await focusRole(page), "and the board kept the keys").toBe("application");
  await page.keyboard.press("r");
  expect(await activeTool(page)).toBe("rectangle");
  await expect(strokeRow(page)).toBeVisible();
});

test("the pencil shows its colours, Select brings the scenes back where they were rolled, and a click with it does not", async ({
  page,
}) => {
  const board = await openBoard(page, "panel", { scene: SCENE });
  await focusBoard(board);
  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  const rolled = (top?: number) =>
    inspector(page).evaluate((panel, to) => {
      if (to !== undefined) panel.scrollTop = to;
      return panel.scrollTop;
    }, top);
  expect(await rolled(60), "setup: there is something to roll").toBe(60);

  await pickTool(page, "Draw");
  await expect(strokeRow(page)).toBeVisible();
  expect(await rolled(), "the style rows begin at their top").toBe(0);
  await pickTool(page, "Select");
  await expect(boardTab(page)).toBeVisible();
  await expect.poll(() => rolled()).toBe(60);

  // A thing clicked with Select changes no tab, as before.
  await clickElement(board, 0);
  await expect(tab(page, "Rectangle")).toBeVisible();
  await expect(boardTab(page)).toBeVisible();
});

test("a tab she presses is the tab that shows, with the pencil in hand too", async ({ page }) => {
  await openBoard(page, "panel", { scene: SCENE });
  await pickTool(page, "Draw");
  await tab(page, "Board").click();
  await expect(boardTab(page)).toBeVisible();
  const button = page.getByRole("button", { name: "Board panel", exact: true });
  await expect(button).toHaveAttribute("aria-pressed", "true");

  // Another tool shows its own look, and the header's button brings the scenes back.
  await pickTool(page, "Ellipse");
  await expect(strokeRow(page)).toBeVisible();
  await expect(button).toHaveAttribute("aria-pressed", "false");
  await button.click();
  await expect(boardTab(page)).toBeVisible();
});

test("the eraser, the hand and the laser change nothing", async ({ page }) => {
  await openBoard(page, "panel", { scene: SCENE });
  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  for (const tool of ["Eraser", "Pan", "Laser pointer", "Lasso"]) {
    await pickTool(page, tool);
    await expect(boardTab(page), tool).toBeVisible();
  }
});

test("a text shows its rows while it is written and until it is let go", async ({ page }) => {
  const board = await openBoard(page, "panel", { scene: SCENE });
  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  await pickTool(page, "Text");
  await expect(strokeRow(page)).toBeVisible();
  await page.mouse.click(board.box.x + 480, board.box.y + 450);
  await page.keyboard.type("Hello");
  await expect(strokeRow(page), "while it is written").toBeVisible();
  await page.keyboard.press("Escape");
  await expect(strokeRow(page), "written, it is selected").toBeVisible();
  await page.keyboard.press("Escape");
  await expect(boardTab(page)).toBeVisible();
});

test("a show gives the panel back as it found it", async ({ page }) => {
  await openBoard(page, "panel", { scene: SCENE });
  await pickTool(page, "Draw");
  await tab(page, "Board").click();
  await boardTab(page).getByRole("button", { name: "Present", exact: true }).click();
  await expect(page.getByRole("group", { name: "Presentation controls" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(boardTab(page), "the pencil given back is not the pencil taken").toBeVisible();
  expect(await activeTool(page)).toBe("freedraw");
});

test.describe("phone 390×844", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("the board panel shuts for a drawing tool and for a scene, and its button brings it back", async ({
    page,
  }) => {
    await openBoard(page, "panel", { scene: SCENE });
    const button = page.getByRole("button", { name: "Board panel", exact: true });
    const tools = page.getByRole("toolbar", { name: "Drawing tools" });
    await button.tap();
    await expect(boardTab(page)).toBeVisible();
    await tools.getByRole("button", { name: "Draw", exact: true }).tap();
    await expect(boardTab(page), "it was over the drawing").toHaveCount(0);

    // The eraser too, which has no look of its own: what it rubs out was under the panel.
    await button.tap();
    await tools.getByRole("button", { name: /^Eraser/ }).tap();
    await expect(boardTab(page)).toHaveCount(0);

    await button.tap();
    await boardTab(page).getByRole("button", { name: "Scene 1: Intro" }).tap();
    await expect(boardTab(page), "and over the scene she asked to see").toHaveCount(0);
    await button.tap();
    await expect(boardTab(page)).toBeVisible();
  });

  test("over the board panel there is one undo and one redo, the panel's own", async ({ page }) => {
    await openBoard(page, "panel", { scene: SCENE });
    await page.evaluate(() => window.__drawEngine!.select(["box"]));
    const strip = page.getByRole("toolbar", { name: "Shape actions" });
    await expect(strip).toBeVisible();
    await page.getByRole("button", { name: "Board panel", exact: true }).tap();
    await expect(boardTab(page)).toBeVisible();
    await expect(page.getByRole("button", { name: "Undo", exact: true })).toHaveCount(1);
    await expect(strip, "it lay over the panel's foot").toHaveCount(0);
  });

  test("rolled down, nothing of the panel shows round the row that stays", async ({ page }) => {
    await openBoard(page, "panel", { scene: SCENE });
    await page.getByRole("button", { name: "Board panel", exact: true }).tap();
    await expect(boardTab(page)).toBeVisible();
    const over = await inspector(page).evaluate((panel) => {
      panel.scrollTop = 150;
      const [box, row] = [panel, panel.querySelector(".tabs")!].map((each) =>
        each!.getBoundingClientRect(),
      );
      const [left, right] = [box!.left + 6, box!.right - 6];
      const middle = (row!.top + row!.bottom) / 2;
      const at = [
        [box!.left + 60, box!.top + 4],
        [box!.left + 60, row!.bottom - 4],
        [left, middle],
        [right, middle],
      ];
      return {
        rolled: panel.scrollTop > 60,
        stays: row!.top - box!.top,
        by: at.map(([x, y]) => document.elementFromPoint(x!, y!)?.closest(".tabs") !== null),
        clear: getComputedStyle(panel.querySelector(".tabs")!).backgroundColor,
      };
    });
    expect(over.rolled).toBe(true);
    expect(over.stays, "to the panel's very edge").toBeLessThanOrEqual(1);
    expect(over.by, "above it, under it and on both sides").toEqual([true, true, true, true]);
    expect(over.clear, "and nothing shows through").toMatch(/^rgb\(/);
  });
});

test("over something drawn by hand the tab says Drawing", async ({ page }) => {
  await openBoard(page, "panel", {
    scene: [
      {
        ...SCENE.at(-1)!,
        id: "ink",
        type: "freedraw",
        frameId: null,
        points: [
          [0, 0],
          [90, 60],
        ],
      },
    ],
  });
  await page.evaluate(() => window.__drawEngine!.select(["ink"]));
  await expect(inspector(page).getByRole("tab").first()).toHaveText("Drawing");
});
