import { expect, test } from "./fixtures.ts";
import { openBoard } from "./board.ts";
import { frame, openScenes, placeOf } from "./sceneCards.ts";

/**
 * One name for one thing (`docs/reference/flip.md`): what the button by a scene's name does
 * is called the same in its tip, the scene's menu, the panel and "Find a command…", and
 * nothing like "Flip horizontal".
 */

const OVER = "Show the back of this scene";
const BACK = "Show the front of this scene";

test("turning a scene has one name wherever it is offered", async ({ page }) => {
  await openBoard(page, "e2e", { scene: [frame("one", "Intro", 460)] });
  const button = page.locator('[data-turn="one"]');
  const palette = async () => {
    await page.keyboard.press("ControlOrMeta+/");
    await page.keyboard.type("turn over");
    const found = page.getByRole("option").first();
    await expect(found).toBeVisible();
    const name = (await found.innerText()).split("\n")[0]!.trim();
    await page.keyboard.press("Escape");
    return name;
  };
  const menu = async () => {
    // On its edge, where the front has the menu of the scene too.
    const { x, y, left, top } = await placeOf(page, "one");
    await page.mouse.click(left + x - 2, top + y + 60, { button: "right" });
    const row = page.getByRole("menuitem", { name: /of this scene|^turn/i }).first();
    const name = (await row.locator("span").first().innerText()).trim();
    await page.keyboard.press("Escape");
    return name;
  };
  const row = async () =>
    (
      await page
        .locator("#panel-section-scene button, .play button")
        .filter({ hasText: /of this scene|^\s*turn /i })
        .first()
        .innerText()
    ).trim();
  const told = [];
  for (let side = 0; side < 2; side++) {
    await page.evaluate(() => window.__drawEngine!.select(["one"]));
    const tip = (await button.getAttribute("title"))!.replace(/ \([^)]*\)$/, "");
    const names = { tip, row: await row(), menu: await menu(), palette: "" };
    await page.evaluate(() => window.__drawEngine!.select(["one"]));
    names.palette = await palette();
    told.push(names);
    await button.click();
  }
  const everywhere = (name: string) => ({ tip: name, row: name, menu: name, palette: name });
  expect(told).toEqual([everywhere(OVER), everywhere(BACK)]);
  await openScenes(page);
  await page.getByRole("button", { name: "Show the back of all scenes" }).click();
  await page.getByRole("button", { name: "Show the front of all scenes" }).click();
});
