import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { openBoard } from "./board.ts";

/**
 * The board's windows on a phone, held upright: what a finger has to reach in each.
 *
 * Two things are measured, and both are the window's own: the button a window is for is on
 * the screen as the window opens, whatever is rolled above it, and what a finger presses in
 * a window is a finger tall. That a window is no wider than the screen is
 * `mobile.spec.ts` › "every dialog, the menus and the vectorizer fit inside 360 px", and
 * the New video window has its own in `newVideo.spec.ts`.
 *
 * `/v1/**` is stubbed (`openBoard`): nothing here depends on a server.
 */

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

/** What a finger needs of a button in a window, in CSS pixels. */
const FINGER = 40;
/** And of the button a window is for, and of a row of a list. */
const ACTION = 44;

/** A real 2×2 picture: the vectorizer opens on an image and on nothing else. */
const PICTURE =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR4nGP8//8/AzGAiShVowoJAgCCrgEDBXS/PgAAAABJRU5ErkJggg==";

const paletteInput = (page: Page) => page.getByRole("combobox", { name: "Command palette" });

/** Runs a palette command by the start of its label: its name carries its shortcut too. */
async function run(page: Page, label: string): Promise<void> {
  await page.keyboard.press("ControlOrMeta+/");
  await expect(paletteInput(page)).toBeVisible();
  await paletteInput(page).fill(label);
  const pattern = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  await page
    .getByRole("option", { name: new RegExp(`^${pattern}`) })
    .first()
    .click();
  await expect(paletteInput(page)).toBeHidden();
}

/**
 * A side of a button is at least `least`, asked until it is: a window that pops in is drawn
 * a little smaller for its first frames, and a size read then is the animation's.
 */
async function expectSide(
  target: Locator,
  side: "height" | "width",
  least: number,
  what: string,
): Promise<void> {
  await expect
    .poll(async () => (await target.boundingBox())?.[side] ?? 0, what)
    .toBeGreaterThanOrEqual(least);
}

/** Puts a picture on the board and opens the vectorizer on it. */
async function openVectorizer(page: Page): Promise<Locator> {
  await page.evaluate((picture) => {
    const canvas = document.querySelector("canvas")!.getBoundingClientRect();
    window.__drawEngine!.insertImage(
      picture,
      2,
      2,
      canvas.left + canvas.width / 2,
      canvas.top + canvas.height / 3,
    );
  }, PICTURE);
  await run(page, "Vectorize image");
  const dialog = page.getByRole("dialog", { name: "Vectorize image" });
  await expect(dialog).toBeVisible();
  return dialog;
}

test("the button a window is for is on the screen as the window opens", async ({ page }) => {
  await openBoard(page);

  // Each is longer than a phone is tall: two panels, or a picture and its dials.
  for (const [command, name, action] of [
    ["Mermaid to diagram", "Mermaid to diagram", /^Insert/],
    ["Draw with your AI", "Draw with your AI", /^Insert/],
  ] as const) {
    await run(page, command);
    const dialog = page.getByRole("dialog", { name });
    await expect(dialog, `${name} opened`).toBeVisible();
    const button = dialog.getByRole("button", { name: action });
    // Whole, and not under the fold of the window's own scroll: nothing was rolled to it.
    await expect(button, `${name}: its button is whole on the screen`).toBeInViewport({
      ratio: 1,
    });
    await expectSide(button, "height", ACTION, `${name}: its button is a finger tall`);
    await page.keyboard.press("Escape");
    await expect(dialog, `${name} closed again`).toBeHidden();
  }

  const vectorizer = await openVectorizer(page);
  for (const name of ["Insert", "Cancel"]) {
    const button = vectorizer.getByRole("button", { name, exact: true });
    await expect(button, `Vectorize: ${name} is whole on the screen`).toBeInViewport({ ratio: 1 });
    await expectSide(button, "height", ACTION, `Vectorize: ${name} is a finger tall`);
  }
});

test("what a finger presses in a window is a finger tall", async ({ page }) => {
  await openBoard(page);
  // What the share window asks the server, answered whole as `share.spec.ts` answers it:
  // the window reads `info.tunnel.state`, and `openBoard`'s `200 {}` has no tunnel in it.
  await page.route("**/v1/share", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ lan: [], public: null, tunnel: { state: "off" }, canManage: true }),
    }),
  );

  // The way out of each window: a round button, as wide as it is tall.
  for (const [command, name] of [
    ["Keyboard shortcuts", "Keyboard Shortcuts"],
    ["Export", "Export Drawing"],
    ["Mermaid to diagram", "Mermaid to diagram"],
    ["Draw with your AI", "Draw with your AI"],
    ["Connect your AI", "Connect your AI"],
    ["Live collaboration", "Live Collaboration"],
  ] as const) {
    await run(page, command);
    const dialog = page.getByRole("dialog", { name });
    await expect(dialog, `${name} opened`).toBeVisible();
    const close = dialog.getByRole("button", { name: "Close dialog" });
    await expectSide(close, "height", FINGER, `${name}: Close is a finger tall`);
    await expectSide(close, "width", FINGER, `${name}: Close is a finger wide`);
    await page.keyboard.press("Escape");
    await expect(dialog, `${name} closed again`).toBeHidden();
  }

  // A row of the palette.
  await page.keyboard.press("ControlOrMeta+/");
  await expect(paletteInput(page)).toBeVisible();
  const option = page.getByRole("option").first();
  await expectSide(option, "height", ACTION, "a command of the palette");
  await page.keyboard.press("Escape");
  await expect(paletteInput(page)).toBeHidden();

  // A choice of a few, in the export window and in the vectorizer.
  await run(page, "Export");
  const exporter = page.getByRole("dialog", { name: "Export Drawing" });
  for (const scale of ["1x", "2x", "3x"]) {
    const chip = exporter.getByRole("button", { name: scale, exact: true });
    await expectSide(chip, "height", FINGER, `the export's ${scale}`);
  }
  await page.keyboard.press("Escape");
  await expect(exporter).toBeHidden();

  const vectorizer = await openVectorizer(page);
  for (const preset of ["Poster", "Photo", "Line art"]) {
    const choice = vectorizer
      .getByRole("group", { name: "Preset" })
      .getByRole("button", { name: preset, exact: true });
    await expectSide(choice, "height", FINGER, `the vectorizer's ${preset}`);
  }
  await page.keyboard.press("Escape");
  await expect(vectorizer).toBeHidden();

  // The two answers of a question, and neither the smaller.
  await run(page, "Reset the canvas");
  const question = page.getByRole("alertdialog", { name: "Clear canvas" });
  await expect(question).toBeVisible();
  for (const name of ["Cancel", "Confirm"]) {
    const answer = question.getByRole("button", { name, exact: true });
    await expectSide(answer, "height", ACTION, `the question's ${name}`);
  }
  await question.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(question).toBeHidden();
});
