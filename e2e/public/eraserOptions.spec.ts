import { expect, test } from "../fixtures.ts";
import { pickTool } from "../board.ts";
import { openApp } from "./drawing.ts";

/**
 * The eraser's options in the public build: the same panel, and the choice kept in this
 * browser's own storage — there is no server here to keep it (`eraserOptions.ts`).
 */
test("the public build has the eraser's sizes, and keeps the one picked", async ({ page }) => {
  await openApp(page);
  await pickTool(page, "Eraser");
  const large = page
    .getByRole("group", { name: "Eraser size" })
    .getByRole("button", { name: "L", exact: true });
  await large.click();
  expect(await page.evaluate(() => window.__drawEngine!.eraserSize())).toBe(40);

  await page.reload();
  await page.waitForFunction(() => window.__drawEngine !== undefined);
  await expect.poll(() => page.evaluate(() => window.__drawEngine!.eraserSize())).toBe(40);
});
