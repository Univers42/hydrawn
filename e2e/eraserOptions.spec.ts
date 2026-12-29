import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { openBoard, pickTool, regionInk, sceneElements, type Board } from "./board.ts";

/**
 * The eraser's options: a size, picked in a panel that is there while the eraser is.
 *
 * What a size reaches is the engine's (`ci_eraser_size.rs`). What is held here is the
 * part a person sees: the panel comes and goes with the tool, a pick reaches the engine,
 * the ring on the canvas is as wide as the pick, and what is inside the ring is what goes.
 */

/** The one panel (`panelTabs.ts`): on a desktop the eraser's options are a section of it. */
const onePanel = (page: Page) => page.getByRole("complementary", { name: "Style inspector" });
const sizes = (page: Page) => page.getByRole("group", { name: "Eraser size" });
const sizeButton = (page: Page, label: string) =>
  page
    .getByRole("group", { name: "Eraser size" })
    .getByRole("button", { name: label, exact: true });
const engineSize = (page: Page) => page.evaluate(() => window.__drawEngine!.eraserSize());
const ring = (page: Page) =>
  page.evaluate(() => window.__drawEngine!.debugSnapshot().interaction.eraserRing);

/** A hollow rectangle whose top edge is at canvas y = 300, from x = 500 to 620. */
async function drawBox(page: Page, board: Board): Promise<void> {
  await pickTool(page, "Rectangle");
  await page.mouse.move(board.box.x + 500, board.box.y + 300);
  await page.mouse.down();
  await page.mouse.move(board.box.x + 620, board.box.y + 380, { steps: 4 });
  await page.mouse.up();
}

/** One sweep along the box's top edge, `above` pixels over it. */
async function sweepAbove(page: Page, board: Board, above: number): Promise<void> {
  await page.mouse.move(board.box.x + 470, board.box.y + 300 - above);
  await page.mouse.down();
  await page.mouse.move(board.box.x + 650, board.box.y + 300 - above, { steps: 6 });
  await page.mouse.up();
}

test.describe("the eraser's options", () => {
  test("the options are the panel's while the eraser is the tool, in the style rows' place", async ({
    page,
  }) => {
    await openBoard(page);
    await expect(sizes(page)).toHaveCount(0);

    await pickTool(page, "Eraser");
    await expect(onePanel(page).getByRole("tab", { name: "Eraser" })).toBeVisible();
    await expect(onePanel(page).locator(sizes(page))).toBeVisible();
    // With the eraser out there is nothing to style: no style rows beside its own.
    await expect(onePanel(page).getByText("Presets")).toHaveCount(0);
    await expect(page.getByRole("complementary")).toHaveCount(1);

    await pickTool(page, "Rectangle");
    await expect(sizes(page)).toHaveCount(0);
    await expect(onePanel(page).getByText("Presets")).toBeVisible();
  });

  test("the size shown is the engine's, and a pick reaches it", async ({ page }) => {
    await openBoard(page);
    await pickTool(page, "Eraser");
    // Nothing stored: the engine's default, which the web holds no copy of.
    expect(await engineSize(page)).toBe(20);
    await expect(sizeButton(page, "M")).toHaveAttribute("aria-pressed", "true");

    for (const [label, size] of [
      ["S", 10],
      ["L", 40],
      ["XL", 80],
      ["M", 20],
    ] as const) {
      await sizeButton(page, label).click();
      expect(await engineSize(page), label).toBe(size);
      await expect(sizeButton(page, label)).toHaveAttribute("aria-pressed", "true");
    }
  });

  test("what the ring covers is what goes", async ({ page }) => {
    const board = await openBoard(page);
    await drawBox(page, board);
    await pickTool(page, "Eraser");

    // 25px over the edge: outside M's 10px reach.
    await sweepAbove(page, board, 25);
    expect(await sceneElements(page), "M reached 25px").toHaveLength(1);

    // And inside XL's 40.
    await sizeButton(page, "XL").click();
    await sweepAbove(page, board, 25);
    expect(await sceneElements(page), "XL did not reach 25px").toHaveLength(0);
  });

  test("the ring is at the pointer and as wide as the size", async ({ page }) => {
    const board = await openBoard(page);
    await pickTool(page, "Eraser");
    const at = { x: 800, y: 420 };

    for (const [label, radius] of [
      ["M", 10],
      ["XL", 40],
    ] as const) {
      await sizeButton(page, label).click();
      // The pick left the pointer over the panel; the ring is where the pointer is.
      await page.mouse.move(board.box.x + at.x, board.box.y + at.y, { steps: 3 });
      await expect.poll(() => ring(page), label).toEqual([at.x, at.y, radius]);

      // On the glass too: ink on the ring, none in its middle, none beyond it.
      const band = (from: number, to: number) => ({
        left: at.x + from,
        right: at.x + to,
        top: at.y - 2,
        bottom: at.y + 2,
      });
      await expect
        .poll(() => regionInk(page, band(radius - 3, radius + 2)), label)
        .toBeGreaterThan(0);
      expect(await regionInk(page, band(-radius + 4, radius - 4)), `${label}: inside`).toBe(0);
      expect(await regionInk(page, band(radius + 4, radius + 12)), `${label}: beyond`).toBe(0);
    }

    // No ring for another tool, with the pointer where it was.
    await pickTool(page, "Rectangle");
    await page.mouse.move(board.box.x + at.x, board.box.y + at.y, { steps: 3 });
    expect(await ring(page)).toBeNull();
    await expect
      .poll(() =>
        regionInk(page, { left: at.x - 50, right: at.x + 50, top: at.y - 50, bottom: at.y + 50 }),
      )
      .toBe(0);
  });

  test("the size is kept across a reload, and reaches the engine there", async ({ page }) => {
    await openBoard(page);
    await pickTool(page, "Eraser");
    await sizeButton(page, "L").click();
    expect(await engineSize(page)).toBe(40);

    await page.reload();
    await page.waitForFunction(() => window.__drawEngine !== undefined);
    await expect.poll(() => engineSize(page)).toBe(40);
    await pickTool(page, "Eraser");
    await expect(sizeButton(page, "L")).toHaveAttribute("aria-pressed", "true");
  });
});

test.describe("the eraser's options on a tablet", () => {
  test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true });

  test("the options are a small panel where the style column goes", async ({ page }) => {
    await openBoard(page);
    const options = page.getByRole("complementary", { name: "Eraser options" });
    await expect(options).toHaveCount(0);

    await pickTool(page, "Eraser");
    await expect(options).toBeVisible();
    await sizeButton(page, "L").click();
    expect(await engineSize(page)).toBe(40);
    await expect(page.getByRole("complementary", { name: "Style panel" })).toHaveCount(0);
  });
});

test.describe("the eraser's options on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("the sizes are a row in the dock, over the tool bar", async ({ page }) => {
    await openBoard(page);
    const strip = page.getByRole("group", { name: "Eraser options" });
    await expect(strip).toHaveCount(0);

    // The phone's bar names its tools without the hotkey `pickTool` looks for.
    await page
      .getByRole("toolbar", { name: "Drawing tools" })
      .getByRole("button", { name: "Eraser", exact: true })
      .tap();
    await expect(strip).toBeVisible();
    await sizeButton(page, "L").tap();
    expect(await engineSize(page)).toBe(40);
    await expect(sizeButton(page, "L")).toHaveAttribute("aria-pressed", "true");
  });
});
