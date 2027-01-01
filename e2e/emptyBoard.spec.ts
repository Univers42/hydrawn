import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { openBoard } from "./board.ts";
import { shownThrough } from "./readThrough.ts";

/**
 * An empty board has words in its middle and the button of the templates under them
 * (`docs/reference/templates.md`). Whatever opens over it covers them: nothing of the two is read
 * through a menu. Asked of the picture: what opened is the same, pixel for pixel, when the words
 * and the button under it are taken away.
 */

const menu = (page: Page, name: string) => page.getByRole("menu", { name });
const press = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name }).first().click();

interface Opened {
  what: string;
  open: (page: Page) => Promise<void>;
  /** What has opened. */
  it: (page: Page) => Locator;
}

const EVERYWHERE: Opened[] = [
  {
    what: "the main menu",
    open: (page) => press(page, "Open main menu"),
    it: (page) => menu(page, "Main menu"),
  },
  {
    what: "the help window",
    open: (page) => press(page, "Keyboard shortcuts"),
    it: (page) => page.locator('[role="dialog"] .modal-card'),
  },
  {
    what: "the board panel, with the library",
    open: (page) => press(page, /^Board panel/),
    it: (page) => page.locator(".draw-panel:has(#panel-section-library)"),
  },
  {
    what: "the menu of a press with the other button",
    open: async (page) => {
      const button = page.getByRole("button", { name: "Start from a template" });
      const { x, y } = (await button.boundingBox())!;
      await page.mouse.click(x - 12, y - 120, { button: "right" });
    },
    it: (page) => page.locator('.draw-panel[role="menu"]'),
  },
];

const PHONE: Opened[] = [
  ["Shapes (3)", "Shapes"],
  [/^Lines/, "Lines"],
  ["More tools", "More tools"],
].map(([name, called]) => ({
  what: `the menu of the ${called as string}`,
  open: (page) => press(page, name!),
  it: (page) => menu(page, called as string),
}));

const DESK: Opened[] = [
  {
    what: "the menu of more tools",
    open: (page) => press(page, "More tools"),
    it: (page) => menu(page, "More tools"),
  },
];

/** Takes away the words in the middle of an empty board, and the button under them. */
const WITHOUT_THEM = ":is(.welcome, .room, .room *) { visibility: hidden !important }";

for (const [width, height, all] of [
  [390, 844, [...EVERYWHERE, ...PHONE]],
  [1440, 900, [...EVERYWHERE, ...DESK]],
] as const) {
  test.describe(`on ${width} by ${height}, nothing of an empty board is read through`, () => {
    const phone = width < 600;
    test.use({ viewport: { width, height }, hasTouch: phone, isMobile: phone });

    for (const theme of ["light", "dark"] as const) {
      for (const { what, open, it } of all) {
        test(`${what}, ${theme}`, async ({ page }) => {
          await page.addInitScript(
            (mode) => localStorage.setItem("drawnosaurus:theme", mode),
            theme,
          );
          await openBoard(page, "e2e");
          await expect(page.getByRole("button", { name: "Start from a template" })).toBeVisible();
          await open(page);
          await expect(it(page)).toBeVisible();
          await page.waitForTimeout(400);
          expect(await shownThrough(page, it(page), WITHOUT_THEM)).toBe(0);
        });
      }
    }
  });
}
