import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { openBoard, sceneElements, type Board } from "./board.ts";

/**
 * "Reset the canvas", from the main menu.
 *
 * Excalidraw asks in its own dialog — `ActiveConfirmDialog.tsx@1118751f:20-31`, titled
 * "Clear canvas" with "This will clear the whole canvas. Are you sure?" and Cancel / Confirm
 * (`locales/en.json@1118751f:272,487-489`). The browser's own `confirm()` box is not that:
 * it is unstyled, it blocks the page, and a host that suppresses dialogs answers it "no"
 * at once, so the item did nothing at all there.
 */

const mainMenu = (page: Page) => page.getByRole("menu", { name: "Main menu" });
const clearDialog = (page: Page) => page.getByRole("alertdialog", { name: "Clear canvas" });

async function drawBox({ page, box }: Board): Promise<void> {
  await page.getByRole("button", { name: /^Rectangle \(/ }).click();
  await page.mouse.move(box.x + 520, box.y + 240);
  await page.mouse.down();
  await page.mouse.move(box.x + 660, box.y + 330, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await sceneElements(page)).length, { timeout: 2_000 }).toBe(1);
}

async function chooseReset(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Open main menu" }).click();
  await mainMenu(page).getByRole("menuitem", { name: "Reset the canvas" }).click();
}

test("Reset the canvas asks in the board's own dialog, and Cancel keeps the drawing", async ({
  page,
}) => {
  // Any native dialog is a failure: the browser's box is what this replaces.
  const native: string[] = [];
  page.on("dialog", (dialog) => {
    native.push(dialog.message());
    void dialog.dismiss();
  });
  const board = await openBoard(page);
  await drawBox(board);

  await chooseReset(page);
  const dialog = clearDialog(page);
  await expect(dialog, "the board's own dialog asks").toBeVisible();
  await expect(dialog).toContainText("This will clear the whole canvas. Are you sure?");
  expect(native, "no browser confirm() box").toEqual([]);
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();

  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  expect((await sceneElements(page)).length, "Cancel cleared nothing").toBe(1);

  await chooseReset(page);
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog, "Escape is Cancel").toBeHidden();
  expect((await sceneElements(page)).length, "Escape cleared nothing").toBe(1);
});

test("Confirm in the dialog empties the board", async ({ page }) => {
  const board = await openBoard(page);
  await drawBox(board);

  await chooseReset(page);
  await clearDialog(page).getByRole("button", { name: "Confirm" }).click();

  await expect(clearDialog(page)).toBeHidden();
  await expect.poll(async () => (await sceneElements(page)).length).toBe(0);
});
