import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { openBoard, sceneElements } from "./board.ts";
import { checkbox, fillLibrary, libraryBody, openLibrary, tiles } from "./library.ts";
import { add, dialog, newDrawings } from "./templatesWindow.ts";

/**
 * The templates in the library (`docs/reference/library.md` › "The templates in it"): the
 * boards that come with the app, under what she kept herself. A press opens the templates'
 * window on that one. It puts nothing on the board, keeps nothing, and fetches no scene; and
 * its pictures are asked for when they come on screen, not before.
 */

/** As the gallery has them: category by category (`templates/index.test.ts`). */
const NAMES = [
  "Software architecture",
  "Class diagram",
  "Sequence diagram",
  "Flowchart: something is found",
  "Flowchart in lanes",
  "Mind map",
  "Screen for a tablet",
  "A phone screen, step by step",
  "Pitch an idea",
  "Storyboard",
  "Look back at the work",
  "Gantt chart",
  "A lesson on one board",
  "Maths: triangle and ball",
];

const shelf = (page: Page): Locator => libraryBody(page).getByRole("group", { name: "Templates" });
const templates = (page: Page): Locator => shelf(page).getByRole("button");
const seeAll = (page: Page): Locator =>
  libraryBody(page).getByRole("button", { name: "See all 14" });

/** Every file of the templates that is asked for from now on: pictures, and scenes. */
function watch(page: Page): string[] {
  const asked: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (/\/templates\/|\.osidraw\.json$/.test(pathname)) asked.push(pathname.split("/").at(-1)!);
  });
  return asked;
}

/** How many rows the library's own store holds. */
const kept = (page: Page): Promise<number> =>
  page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const request = indexedDB.open("hydrawn-library");
        request.onerror = () => reject(new Error("no library"));
        request.onsuccess = () => {
          const count = request.result.transaction("items").objectStore("items").count();
          count.onsuccess = () => {
            request.result.close();
            resolve(count.result);
          };
        };
      }),
  );

test("the library has the fourteen templates in it, each by its name, and her own list is as it was", async ({
  page,
}) => {
  await openBoard(page);
  await openLibrary(page);
  await expect(templates(page)).toHaveCount(14);
  for (const [at, name] of NAMES.entries()) {
    await expect(templates(page).nth(at)).toHaveAccessibleName(name);
  }

  // Not her items: the list is hers alone, and so are its words while it is empty.
  await expect(libraryBody(page).getByRole("list")).toHaveCount(1);
  await expect(libraryBody(page).getByRole("list").getByRole("button")).toHaveCount(0);
  await expect(tiles(page)).toHaveCount(0);
  await expect(libraryBody(page)).toContainText("No items added yet...");
  await expect(libraryBody(page)).toContainText("Select an item on canvas to add it here.");
  await expect(libraryBody(page).getByRole("button", { name: "Reset library" })).toHaveCount(0);
  expect(await kept(page), "a template is not a row of the library").toBe(0);

  // With items of hers: they are counted alone, they come first, and one status says the choice.
  await fillLibrary(page, 3);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(tiles(page)).toHaveCount(3);
  await expect(tiles(page).first()).toHaveAccessibleName("Library item 1 of 3 cannot be read");
  await expect(templates(page)).toHaveCount(14);
  const first = (await tiles(page).first().boundingBox())!;
  const shelfAt = (await shelf(page).boundingBox())!;
  expect(shelfAt.y, "her own come first").toBeGreaterThan(first.y + first.height);
  await checkbox(page, 1).click();
  await checkbox(page, 2).click();
  await expect(libraryBody(page).getByRole("status")).toHaveText("2 chosen");
  await expect(libraryBody(page).getByRole("list")).toHaveCount(1);
});

test("a press opens the templates' window on that one, and makes, keeps and fetches nothing", async ({
  page,
}) => {
  await openBoard(page);
  const made = await newDrawings(page);
  await openLibrary(page);
  const asked = watch(page);

  // By the keyboard: the keys are the template's, and come back to its button.
  const mindMap = templates(page).nth(5);
  await mindMap.focus();
  await page.keyboard.press("Enter");
  await expect(dialog(page)).toBeVisible();
  const large = page.getByRole("region", { name: "Mind map" });
  await expect(large).toBeFocused();
  await expect(page.getByRole("heading", { name: "Mind map" })).toBeVisible();
  await expect(dialog(page).locator("[data-template]"), "not the cards").toHaveCount(0);
  await expect(add(page)).toBeVisible();
  await expect(page.locator("img.large")).toBeVisible();
  expect(asked).toContain("mindmap-trip-large.webp");

  // The arrows turn to the next one, as after Enter on a card.
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("heading", { name: "Screen for a tablet" })).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("heading", { name: "Mind map" })).toBeVisible();

  // Escape: to the cards, on hers; then shut, and the keys are back on the button she pressed.
  await page.keyboard.press("Escape");
  await expect(dialog(page).getByRole("button", { name: "Mind map" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();
  await expect(mindMap).toBeFocused();

  expect(
    asked.filter((file) => !file.endsWith(".webp")),
    "no scene",
  ).toEqual([]);
  expect(made.titles, "no drawing was made").toEqual([]);
  expect(await sceneElements(page), "nothing was put on the board").toEqual([]);
  expect(await kept(page), "nothing was kept").toBe(0);
  await expect(tiles(page)).toHaveCount(0);

  // The menu's own door still opens on the cards: the one she pressed is not remembered.
  await page.getByRole("button", { name: "Open main menu" }).click();
  await page.getByRole("menuitem", { name: "Templates…" }).click();
  await expect(dialog(page).locator("[data-template]")).toHaveCount(14);
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();

  // And so does the way to all of them, beside the row's name: it is not one of the fourteen.
  await expect(shelf(page).getByRole("button", { name: "See all 14" })).toHaveCount(0);
  await seeAll(page).click();
  await expect(dialog(page).locator("[data-template]")).toHaveCount(14);
  await expect(dialog(page).getByRole("region")).toHaveCount(0);
});

test("Go to Library gives the keys to the first thing there is: with nothing kept, the way to all of them", async ({
  page,
}) => {
  await openBoard(page);
  await page.getByRole("application").focus();
  await page.keyboard.press("ControlOrMeta+/");
  await page.keyboard.type("library");
  await page.getByRole("option", { name: "Go to Library" }).first().click();
  await expect(seeAll(page)).toBeFocused();
  // Her first tile when she has one is `library.spec.ts`'s: no template is before it.
});

test("its pictures are asked for when it comes on screen, and the panel does not move for them", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 520 });
  await openBoard(page);
  const asked = watch(page);
  await openLibrary(page);
  await expect(templates(page)).toHaveCount(14);
  await expect(shelf(page), "under the fold of the panel").not.toBeInViewport();
  // Long enough for a picture that was asked for at once to have been.
  await page.waitForTimeout(600);
  expect(asked, "nothing while it is out of sight").toEqual([]);
  const before = (await shelf(page).boundingBox())!;

  await templates(page).first().scrollIntoViewIfNeeded();
  const picture = templates(page).first().locator("img");
  await expect(picture).toHaveJSProperty("complete", true);
  expect(await picture.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(
    0,
  );
  expect(asked).toContain("arch-services.webp");
  expect(
    asked.filter((file) => !/^[a-z-]+(?<!-large)\.webp$/.test(file)),
    "small pictures alone",
  ).toEqual([]);
  await expect(picture).toHaveAttribute("loading", "lazy");
  await expect(picture).toHaveAttribute("decoding", "async");
  const after = (await shelf(page).boundingBox())!;
  expect([after.width, after.height], "its room was kept for it").toEqual([
    before.width,
    before.height,
  ]);

  // Nor are those further along the row, until it is turned to them.
  expect(asked, "the last of the row is not in sight").not.toContain("maths-triangle.webp");
  await templates(page).last().scrollIntoViewIfNeeded();
  await expect(templates(page).last().locator("img")).toHaveJSProperty("complete", true);
  expect(asked).toContain("maths-triangle.webp");
});

test("a folded library asks for no picture", async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem("drawnosaurus:panelCollapsed", JSON.stringify(["script", "library"])),
  );
  await openBoard(page);
  const asked = watch(page);
  await page.getByRole("button", { name: /^Board panel/ }).click();
  const heading = page.locator('[aria-controls="panel-section-library"]');
  await heading.scrollIntoViewIfNeeded();
  await expect(heading).toHaveAttribute("aria-expanded", "false");
  await page.waitForTimeout(600);
  expect(asked).toEqual([]);

  await heading.click();
  await templates(page).first().scrollIntoViewIfNeeded();
  await expect(templates(page).first().locator("img")).toHaveJSProperty("complete", true);
  expect(asked).toContain("arch-services.webp");
});

for (const theme of ["light", "dark"] as const) {
  test(`on a phone, in the ${theme} theme, each is a finger's size, on white, and opens the window`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    await page.addInitScript((mode) => localStorage.setItem("drawnosaurus:theme", mode), theme);
    await openBoard(page);
    await openLibrary(page);
    await expect(templates(page)).toHaveCount(14);
    await templates(page).first().scrollIntoViewIfNeeded();
    for (const each of await templates(page).all()) {
      const { width, height } = (await each.boundingBox())!;
      expect(height, "tall enough for a finger").toBeGreaterThanOrEqual(40);
      expect(width).toBeGreaterThanOrEqual(40);
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      "nothing is wider than the screen",
    ).toBeLessThanOrEqual(390);
    const picture = templates(page).first().locator("img");
    await expect(picture).toHaveJSProperty("complete", true);
    expect(
      await picture.evaluate((image) => getComputedStyle(image.parentElement!).backgroundColor),
      "the paper a template is pictured on, in both themes",
    ).toBe("rgb(255, 255, 255)");

    await templates(page).nth(9).tap();
    await expect(dialog(page)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Storyboard" })).toBeVisible();
    await expect(add(page)).toBeInViewport({ ratio: 1 });
    await page.getByRole("button", { name: "Close dialog" }).tap();
    await expect(dialog(page)).toBeHidden();
    await expect(shelf(page), "the library is where she left it").toBeVisible();
    expect(await sceneElements(page)).toEqual([]);
    await context.close();
  });
}
