import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { openBoard } from "./board.ts";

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

/** What of `it` is not the same with nothing under it, in pixels. */
async function shownThrough(page: Page, it: Locator): Promise<number> {
  const { x, y, width, height } = (await it.boundingBox())!;
  const view = page.viewportSize()!;
  // Inside its rounded corners, and no further than the window.
  const clip = { x: x + 12, y: y + 12, width: Math.min(width, view.width - x) - 24, height: Math.min(height, view.height - y) - 24 }; // prettier-ignore
  const shot = async () => (await page.screenshot({ clip, animations: "disabled" })).toString("base64"); // prettier-ignore
  const over = await shot();
  await page.addStyleTag({
    content:
      ".welcome, .room { visibility: hidden !important } .room * { visibility: hidden !important }",
  });
  const alone = await shot();
  return page.evaluate(
    async (pictures) => {
      const [one, other] = await Promise.all(
        pictures.map(async (data) => {
          const image = new Image();
          image.src = `data:image/png;base64,${data}`;
          await image.decode();
          const canvas = document.createElement("canvas");
          [canvas.width, canvas.height] = [image.width, image.height];
          const context = canvas.getContext("2d")!;
          context.drawImage(image, 0, 0);
          return context.getImageData(0, 0, canvas.width, canvas.height).data;
        }),
      );
      let changed = 0;
      for (let at = 0; at < one!.length; at += 4) {
        const far = [0, 1, 2].map((part) => Math.abs(one![at + part]! - other![at + part]!));
        if (Math.max(...far) > 2) changed += 1;
      }
      return changed;
    },
    [over, alone],
  );
}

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
          expect(await shownThrough(page, it(page))).toBe(0);
        });
      }
    }
  });
}
