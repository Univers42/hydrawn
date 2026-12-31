import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  openBoard,
  rectangleElement,
  sceneElements,
  selection,
  type SceneElement,
} from "./board.ts";
import {
  checkbox,
  keepRows,
  libraryBody,
  openLibrary,
  plusTile,
  puppet,
  select,
  tiles,
} from "./library.ts";

/**
 * Several items of the library at once: chosen, put in together, removed
 * (`docs/reference/library.md`). Which are chosen by what is `library/choice.test.ts`'s, and
 * where several land `ci_library.rs`'s.
 */

/** Three squares of three sizes, each kept: the last, and the first in the list, is 60 wide. */
const WIDTHS = [40, 50, 60];

async function threeKept(page: Page): Promise<void> {
  await openBoard(page, "e2e", {
    scene: WIDTHS.map(
      (width, at) =>
        ({
          ...rectangleElement(`w${width}`, 500 + at * 120, 260),
          width,
          height: width,
          backgroundColor: "#ffc9c9",
        }) as SceneElement,
    ),
  });
  await openLibrary(page);
  for (const [at, width] of WIDTHS.entries()) {
    await select(page, [`w${width}`]);
    await plusTile(page).click();
    await expect(tiles(page)).toHaveCount(at + 1);
    await expect.poll(() => selection(page)).toEqual([]);
  }
}

/** The widths of what was not there when the board opened. */
const inserted = async (page: Page): Promise<number[]> =>
  (await sceneElements(page))
    .filter(({ id }) => !/^w\d+$/.test(id))
    .map((each) => (each as unknown as { width: number }).width)
    .sort((one, other) => one - other);

test("the chosen ones go in together, one step back, and stay chosen", async ({ page }) => {
  await threeKept(page);
  await checkbox(page, 1).click();
  await checkbox(page, 3).click();
  await expect(libraryBody(page).getByRole("status")).toHaveText("2 chosen");
  await tiles(page).nth(2).click();
  await expect.poll(() => inserted(page)).toEqual([40, 60]);
  expect((await selection(page)).length).toBe(2);
  await expect(checkbox(page, 1)).toBeChecked();
  await expect(checkbox(page, 3)).toBeChecked();

  // One that is not chosen goes in by itself.
  await tiles(page).nth(1).click();
  await expect.poll(() => inserted(page)).toEqual([40, 50, 60]);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => inserted(page)).toEqual([40, 60]);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => inserted(page), "both in one step").toEqual([]);
});

test("Shift chooses from the last one to this one; by the keyboard, Space does", async ({
  page,
}) => {
  await threeKept(page);
  await checkbox(page, 3).focus();
  await page.keyboard.press("Space");
  await expect(checkbox(page, 3)).toBeChecked();
  await tiles(page)
    .first()
    .click({ modifiers: ["Shift"] });
  for (const at of [1, 2, 3]) await expect(checkbox(page, at)).toBeChecked();
  expect(await inserted(page), "nothing was put in").toEqual([]);
});

test("Escape lets go of the chosen ones first, then does what it did", async ({ page }) => {
  await threeKept(page);
  // What was said about the last one is the first thing an Escape puts away.
  await page.keyboard.press("Escape");
  await select(page, ["w40"]);
  await checkbox(page, 1).click();
  await expect(checkbox(page, 1)).toBeChecked();
  // The pointer is on the panel, and the keys are the board's.
  await expect(page.getByRole("application")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(checkbox(page, 1)).not.toBeChecked();
  expect(await selection(page), "what is on the board is still selected").toEqual(["w40"]);
  await page.keyboard.press("Escape");
  await expect.poll(() => selection(page)).toEqual([]);
  await expect(libraryBody(page)).toBeVisible();
});

test("a folded section keeps no choice, and takes no Escape", async ({ page }) => {
  await threeKept(page);
  const heading = page.getByRole("button", { name: "Library", exact: true });
  await page.keyboard.press("Escape");
  await checkbox(page, 1).click();
  await expect(checkbox(page, 1)).toBeChecked();
  // By the keyboard, which leaves the focus on the heading: a press of the mouse gives the
  // keys back to the board once it is over, a frame later (`keysHome.ts`), and would take
  // them from a focus a test gives meanwhile. The Escape after that shuts the panel.
  await heading.focus();
  await page.keyboard.press("Enter");
  await expect(libraryBody(page)).toBeHidden();
  await expect(heading).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("application"), "the keys go home at once").toBeFocused();
  await heading.click();
  await expect(tiles(page)).toHaveCount(3);
  await expect(checkbox(page, 1)).not.toBeChecked();
});

for (const [where, viewport] of [
  ["a desktop", { width: 1280, height: 800 }],
  ["a phone", { width: 320, height: 640 }],
] as const) {
  test(`on ${where}, Remove is in sight however many there are`, async ({ browser }) => {
    const phone = where === "a phone";
    const context = await browser.newContext({ viewport, hasTouch: phone, isMobile: phone });
    const page = await context.newPage();
    await openBoard(page);
    await openLibrary(page);
    const item = JSON.stringify({ type: "osidraw", version: 1, elements: puppet() });
    await keepRows(page, Array<string>(120).fill(item));
    await page.reload();
    await page.waitForFunction(() => window.__drawEngine !== undefined);
    await openLibrary(page);
    await expect(tiles(page)).toHaveCount(120);
    const remove = libraryBody(page).getByRole("button", { name: "Remove", exact: true });
    await tiles(page).first().scrollIntoViewIfNeeded();
    await checkbox(page, 2).click();
    await expect(remove).toBeInViewport({ ratio: 1 });
    // On top of the tiles that go by under it, and not only somewhere on the screen.
    await remove.click({ trial: true });

    // A tile the keys go to is not left behind it.
    for (const at of [30, 31, 32]) {
      await tiles(page).nth(at).focus();
      const [tile, row] = [
        (await tiles(page).nth(at).boundingBox())!,
        (await remove.boundingBox())!,
      ];
      expect(tile.y + tile.height, `tile ${at + 1}`).toBeLessThanOrEqual(row.y);
    }
    // And at the end of the list it is under the last one, as it was.
    await tiles(page).last().scrollIntoViewIfNeeded();
    await expect(remove).toBeInViewport({ ratio: 1 });
    await context.close();
  });
}

test("Remove asks, and takes the chosen ones; Reset takes the rest", async ({ page }) => {
  await threeKept(page);
  const ask = page.getByRole("alertdialog");
  await checkbox(page, 1).click();
  await checkbox(page, 2).click();
  await libraryBody(page).getByRole("button", { name: "Remove", exact: true }).click();
  await expect(ask).toContainText("Remove selected items from library");
  await expect(ask).toContainText("Delete 2 items from library?");
  await ask.getByRole("button", { name: "Cancel" }).click();
  await expect(tiles(page)).toHaveCount(3);

  await libraryBody(page).getByRole("button", { name: "Remove", exact: true }).click();
  await ask.getByRole("button", { name: "Confirm" }).click();
  await expect(tiles(page)).toHaveCount(1);
  await expect(page.getByRole("application"), "the keys are the board's").toBeFocused();
  await page.reload();
  await page.waitForFunction(() => window.__drawEngine !== undefined);
  await openLibrary(page);
  await expect(tiles(page)).toHaveCount(1);
  await tiles(page).first().click();
  await expect.poll(() => inserted(page), "the first one kept").toEqual([40]);

  await libraryBody(page).getByRole("button", { name: "Reset library" }).click();
  await expect(ask).toContainText("This will clear your library. Are you sure?");
  await ask.getByRole("button", { name: "Confirm" }).click();
  await expect(tiles(page)).toHaveCount(0);
  // What is on the board is the drawing's, not the library's.
  expect((await sceneElements(page)).length).toBe(4);
});

test("a finger has the checkbox in sight, and it is not the tile", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 780 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  await openBoard(page, "e2e", { scene: [rectangleElement("box", 60, 200)] });
  await select(page, ["box"]);
  await openLibrary(page);
  await plusTile(page).tap();
  await expect(tiles(page)).toHaveCount(1);
  await expect(checkbox(page, 1)).toHaveCSS("opacity", "1");
  // Wider for a finger than it is drawn: the room round it is the box's, not the tile's.
  const room = (await checkbox(page, 1).locator("..").boundingBox())!;
  expect(Math.min(room.width, room.height)).toBeGreaterThanOrEqual(24);
  await page.touchscreen.tap(room.x + 2, room.y + room.height - 2);
  await expect(checkbox(page, 1)).toBeChecked();
  await checkbox(page, 1).tap();
  await expect(checkbox(page, 1)).not.toBeChecked();
  expect((await sceneElements(page)).length, "nothing was put in").toBe(1);
  await context.close();
});
