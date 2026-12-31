import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { focusBoard, openBoard, wayChoice, wayRow } from "./board.ts";
import { boardPanel, filmProgress, openDownload, pickFilm } from "./film.ts";
import { fakeMicrophone, fakeMicrophoneArgs, FILE_MICROPHONE } from "./voice.ts";
import { back, board, placeOf, selection, together, turner } from "./sceneCards.ts";

/**
 * Every show has the front (`docs/reference/flip.md` › "Her view, not the drawing"): with a
 * scene turned over, whatever plays, films, picks or records on the drawing has the drawing,
 * and the card is up again when it is over. The presentation is in `sceneBack.spec.ts`.
 */

if (FILE_MICROPHONE) test.use({ launchOptions: { args: fakeMicrophoneArgs() } });

/** The card is down, and no button is on the drawing; `over` ends the show, and it is up. */
async function hasTheFront(page: Page, why: string, over: () => Promise<unknown>): Promise<void> {
  await expect(back(page, "Intro"), `${why}: the front`).toHaveCount(0);
  await expect(turner(page, "Intro"), `${why}: no button`).toHaveCount(0);
  await over();
  await expect(back(page, "Intro"), `${why}: over`).toBeVisible();
}

const panel = (page: Page) => page.getByRole("complementary", { name: "Style inspector" });
const select = (page: Page, id: string) =>
  page.evaluate((id) => window.__drawEngine!.select([id]), id);

test("a scene played, the film played, and a moment looked at", async ({ page }) => {
  const opened = await openBoard(page, "e2e", { scene: board() });
  await turner(page, "Intro").click();
  await expect(back(page, "Intro")).toBeVisible();
  await focusBoard(opened);
  await select(page, "one");
  await page.keyboard.press("Alt+p");
  await hasTheFront(page, "a scene played", () => page.keyboard.press("Alt+p"));

  await page.getByRole("tab", { name: "Frame" }).click();
  await panel(page).getByRole("slider", { name: "A moment of the scene" }).fill("0");
  await hasTheFront(page, "a moment of it", () => page.keyboard.press("Escape"));

  await focusBoard(opened);
  await page.keyboard.press("Alt+Shift+p");
  await hasTheFront(page, "the film", () => page.keyboard.press("Escape"));
});

test("an animation tried, and a place picked, on the scene beside it", async ({ page }) => {
  await openBoard(page, "e2e", { scene: board() });
  await turner(page, "Intro").click();
  await expect(back(page, "Intro")).toBeVisible();
  await select(page, "drawing-two");
  await wayChoice(wayRow(panel(page), "enter"), "slide").hover();
  await hasTheFront(page, "an entrance tried", () => page.mouse.move(700, 700));

  await panel(page).getByRole("button", { name: "Choose it" }).click();
  await hasTheFront(page, "a place picked", () => page.keyboard.press("Escape"));
  expect(await selection(page)).toEqual(["drawing-two"]);
});

test("a film being made", async ({ page }) => {
  test.setTimeout(90_000);
  await openBoard(page, "e2e", { scene: board() });
  await turner(page, "Intro").click();
  await expect(back(page, "Intro")).toBeVisible();
  const was = await placeOf(page, "one");
  await openDownload(page);
  await pickFilm(page, { Format: "WebM" });
  const file = page.waitForEvent("download", { timeout: 60_000 });
  await boardPanel(page).getByRole("button", { name: "Download the video", exact: true }).click();
  await expect(filmProgress(page)).toBeVisible();
  await hasTheFront(page, "a film being made", () => file);
  expect(await placeOf(page, "one"), "where it was").toEqual(was);
});

test("a colleague's show she follows, and not one she does not", async ({ page, browser }) => {
  const { colleague, close } = await together(page, browser);
  await turner(page, "Intro").click();
  await expect(back(page, "Intro")).toBeVisible();
  await focusBoard(colleague);
  await colleague.page.keyboard.press("ControlOrMeta+Alt+p");
  const follow = page.getByRole("button", { name: "Follow", exact: true });
  await expect(follow).toBeVisible();
  await expect(back(page, "Intro"), "hers until she follows").toBeVisible();
  await follow.click();
  await hasTheFront(page, "a show she follows", async () => {
    await page.getByRole("application").focus();
    await page.keyboard.press("Escape");
  });
  await close();
});

test.describe("a voice", () => {
  test("being recorded over the scene", async ({ page }) => {
    if (!FILE_MICROPHONE) await fakeMicrophone(page);
    await openBoard(page, "e2e", { scene: board() });
    await turner(page, "Intro").click();
    await page.getByRole("button", { name: "Board panel" }).click();
    await page
      .getByRole("navigation", { name: "The steps of a video" })
      .getByRole("button", { name: "Voice" })
      .click();
    await expect(back(page, "Intro")).toBeVisible();
    await page
      .getByRole("group", { name: "Voice of scene 1", exact: true })
      .getByRole("button", { name: /^Record/ })
      .click();
    const prompter = page.getByRole("status", { name: /^Recording/ });
    // Longer than the scene lasts, which has then been played to its end.
    await expect(prompter.getByText("Recording 0:05")).toBeVisible({ timeout: 15_000 });
    await hasTheFront(page, "a voice", () =>
      prompter.getByRole("button", { name: "Cancel" }).click(),
    );
  });
});
