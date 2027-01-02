import { expect, test } from "./fixtures.ts";
import { openBoard, rectangleElement, focusBoard, sceneElements } from "./board.ts";
import { findFilmCommand, threeFamilies } from "./videos.ts";

test("a plain board keeps ten badges and has no presentation controls at rest", async ({
  page,
}) => {
  const scene = Array.from({ length: 10 }, (_, i) => ({
    ...rectangleElement("frame-" + i, i * 400, 0),
    type: "frame",
  }));
  const board = await openBoard(page, "plain", { scene });
  await focusBoard(board);
  await findFilmCommand(page, "Scenes");
  await expect(page.locator(".path-badge")).toHaveCount(10);
  await expect(page.locator(".film-chip,.film-tag,[data-place=sceneFilm]")).toHaveCount(0);
  expect((await sceneElements(page)).some((el) => el.film)).toBe(false);
});
test("choosing a presentation gives it seven stops, each numbered from one", async ({ page }) => {
  await threeFamilies(page);
  await findFilmCommand(page, "Choose the presentation");
  await page
    .getByRole("dialog", { name: "The presentations of this drawing" })
    .getByRole("button", { name: /Tutorial/ })
    .click();
  await expect(page.locator(".path-badge")).toHaveCount(7);
  await page.getByRole("application").focus();
  await page.keyboard.press("Control+Alt+p");
  await expect(page.locator(".counter")).toHaveText("1 / 7");
});
test("two cuts make three presentations in one undo", async ({ page }) => {
  await threeFamilies(page, false);
  await findFilmCommand(page, "Split the scenes into presentations");
  const dialog = page.getByRole("dialog", { name: "Split into presentations" });
  for (const n of [8, 15])
    await dialog
      .getByRole("button", { name: new RegExp("Start a presentation at scene " + n + ":") })
      .click();
  await dialog.getByRole("button", { name: "Make 3 presentations" }).click();
  await expect
    .poll(async () => new Set((await sceneElements(page)).map((el) => el.film)).size)
    .toBe(3);
  await page.getByRole("application").focus();
  await page.keyboard.press("Control+z");
  await expect
    .poll(async () => (await sceneElements(page)).filter((el) => el.film))
    .toHaveLength(0);
});
test("renaming to a name in use needs a second press and joins every scene", async ({ page }) => {
  await threeFamilies(page);
  await findFilmCommand(page, "Choose the presentation");
  const menu = page.getByRole("dialog", { name: "The presentations of this drawing" });
  await menu.getByRole("button", { name: /Pitch/ }).click();
  await page.locator(".film-chip").first().click();
  await menu.getByRole("button", { name: "Rename…" }).click();
  const field = menu.getByRole("textbox");
  await field.fill("");
  await field.press("Enter");
  await expect(menu.getByRole("status")).toHaveText("A presentation needs a name.");
  await field.fill("Launch");
  await field.press("Enter");
  await expect(menu.getByRole("button", { name: "Join them" })).toBeVisible();
  expect((await sceneElements(page)).filter((el) => el.film === "Pitch")).toHaveLength(7);
  await menu.getByRole("button", { name: "Join them" }).click();
  await expect
    .poll(async () => (await sceneElements(page)).filter((el) => el.film === "Launch"))
    .toHaveLength(14);
});
test("taking a presentation apart leaves its frames and Undo restores their name", async ({
  page,
}) => {
  await threeFamilies(page);
  await findFilmCommand(page, "Choose the presentation");
  const menu = page.getByRole("dialog", { name: "The presentations of this drawing" });
  await menu.getByRole("button", { name: /Pitch/ }).click();
  await page.locator(".film-chip").first().click();
  await menu.getByRole("button", { name: "Take all its scenes out" }).click();
  const pitch = async () => (await sceneElements(page)).filter((el) => el.film === "Pitch");
  await expect.poll(pitch).toHaveLength(0);
  await page
    .getByRole("button", { name: "Undo", exact: true })
    .filter({ visible: true })
    .last()
    .click();
  await expect.poll(pitch).toHaveLength(7);
});
