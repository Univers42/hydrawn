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

/** Where each of `targets` lies, read in one go: a panel may move between two reads. */
async function boxesOf(page: Page, targets: Locator[]) {
  const nodes = await Promise.all(targets.map((target) => target.elementHandle()));
  return page.evaluate(
    (all) =>
      all.map((node) => {
        const { x, y, width, height } = node!.getBoundingClientRect();
        return { x, y, width, height };
      }),
    nodes,
  );
}

/**
 * What the library is as wide as, read in one go. `past` names what of the section lies past
 * the panel's inside, `short` is what the row lacks of reaching its two edges, over the
 * panel's own padding, and `rolled` is how far the row went when it was turned to its end.
 */
const widths = (page: Page) =>
  page.evaluate(() => {
    const panel = document.querySelector<HTMLElement>('[aria-label="Style inspector"]')!;
    const tab = document.querySelector<HTMLElement>("#panel-board")!;
    const section = document.querySelector<HTMLElement>("#panel-section-library")!;
    const row = section.querySelector<HTMLElement>('[role="group"]')!;
    const from = panel.getBoundingClientRect().left + panel.clientLeft;
    const to = from + panel.clientWidth;
    const past: string[] = [];
    for (const each of section.querySelectorAll<HTMLElement>("*")) {
      // What is in the row rolls with it: the row is what is measured.
      if (each !== row && row.contains(each)) continue;
      const at = each.getBoundingClientRect();
      if (at.width > 0 && (at.left < from - 0.5 || at.right > to + 0.5)) {
        past.push(`${each.tagName.toLowerCase()}.${each.className}: ${at.left} to ${at.right}`);
      }
    }
    const at = row.getBoundingClientRect();
    row.scrollLeft = row.scrollWidth;
    const rolled = row.scrollLeft;
    row.scrollLeft = 0;
    const of = (node: HTMLElement) => ({ holds: node.scrollWidth, shows: node.clientWidth });
    return {
      panel: of(panel),
      tab: of(tab),
      section: of(section),
      past,
      short: [at.left - from, to - at.right],
      rolled,
    };
  });

/** Holds that the library is no wider than the panel, and that only the row rolls sideways. */
async function expectNoWider(page: Page, when: string): Promise<void> {
  const lies = await widths(page);
  expect(lies.past, `${when}: nothing of the library lies past the panel's edges`).toEqual([]);
  for (const short of lies.short) {
    expect(short, `${when}: and the row reaches them`).toBeCloseTo(0, 0);
  }
  expect(lies.panel.holds, `${when}: the panel does not roll sideways`).toBeLessThanOrEqual(
    lies.panel.shows,
  );
  expect(lies.tab.holds, `${when}: the board tab is no wider for the row`).toBeLessThanOrEqual(
    lies.tab.shows,
  );
  expect(lies.section.holds, `${when}: nor is the section`).toBeLessThanOrEqual(lies.section.shows);
  expect(lies.rolled, `${when}: the row rolls inside itself`).toBeGreaterThan(0);
}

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
  const [first, shelfAt] = await boxesOf(page, [tiles(page).first(), shelf(page)]);
  expect(shelfAt!.y, "her own come first").toBeGreaterThan(first!.y + first!.height);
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

test("the row reaches the panel's edges and no further, and the board tab is no wider for it", async ({
  page,
}) => {
  await openBoard(page);
  await openLibrary(page);
  await expect(templates(page)).toHaveCount(14);
  await expectNoWider(page, "with nothing kept");
  await fillLibrary(page, 3);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(tiles(page)).toHaveCount(3);
  await expectNoWider(page, "with three of her own");
});

for (const [width, height] of [
  [390, 844],
  [320, 640],
] as const) {
  test(`on a phone ${width} wide the library is no wider than the panel, which ends over the tool bar`, async ({
    browser,
    browserName,
  }) => {
    const context = await browser.newContext({
      viewport: { width, height },
      hasTouch: true,
      // Firefox has no such switch, and a phone is one by its width (`formFactor.ts`).
      isMobile: browserName !== "firefox",
    });
    const page = await context.newPage();
    await openBoard(page);
    await openLibrary(page);
    await expect(templates(page)).toHaveCount(14);
    await expectNoWider(page, "with nothing kept");
    await fillLibrary(page, 3);
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(tiles(page)).toHaveCount(3);
    await expectNoWider(page, "with three of her own");

    // The panel it is in, as tall as it gets: it ends over the dock, and as far from the
    // tool bar as it starts under the header.
    const panel = page.getByRole("complementary", { name: "Style inspector" });
    expect(
      await panel.evaluate((node) => node.scrollHeight > node.clientHeight),
      "there is more in the panel than it shows",
    ).toBe(true);
    const [head, lies, bar, dock] = await boxesOf(page, [
      page.locator('[aria-label="Canvas header"]'),
      panel,
      page.getByRole("toolbar", { name: "Drawing tools" }),
      page.locator(".mobile-dock"),
    ]);
    const end = lies!.y + lies!.height;
    expect(end, "the panel ends over the dock").toBeLessThanOrEqual(dock!.y);
    expect(bar!.y - end, "as far from the tool bar as from the header").toBeCloseTo(
      lies!.y - (head!.y + head!.height),
      0,
    );
    await context.close();
  });
}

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
