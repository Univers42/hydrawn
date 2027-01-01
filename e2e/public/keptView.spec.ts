import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures.ts";
import { camera, relay, waitForCameraStable, wheelAt, type Board, type Camera } from "../board.ts";
import { back as backOf, frame, pressMiddle } from "../sceneCards.ts";
import { card as template, openNew, openTemplates } from "../templatesWindow.ts";
import {
  card,
  drawAndSave,
  drawingReady,
  openApp,
  openMyDrawings,
  saveLine,
  shareLive,
  stored,
} from "./drawing.ts";
import { watch } from "./ownFiles.ts";

/**
 * The view a drawing is left in, in the public build (`docs/reference/camera.md` › "The view
 * is kept, in this browser"): by the gallery and back, with a template, and gone with its
 * drawing. What is kept and when is `e2e/keptView.spec.ts`'s.
 */

const KEY = "drawnosaurus:view:";

const views = (page: Page): Promise<string[]> =>
  page.evaluate((prefix) => Object.keys(localStorage).filter((key) => key.startsWith(prefix)), KEY);

async function wander(board: Board): Promise<Camera> {
  await wheelAt(board, { x: 800, y: 400 }, { x: 300, y: 250 });
  await wheelAt(board, { x: 800, y: 400 }, { y: 120 }, { ctrl: true });
  await expect.poll(async () => (await camera(board.page)).scale).toBeLessThan(0.95);
  return waitForCameraStable(board.page);
}

test("by My drawings and back, and after a reload, a drawing is as it was left", async ({
  page,
  baseURL,
}) => {
  const { left: out, sockets } = watch(page, baseURL);
  const { board, slug } = await openApp(page);
  await drawAndSave(board);
  const left = await wander(board);
  await openMyDrawings(page);
  await card(page, slug).click();
  await drawingReady(page);
  expect(await camera(page), "from the list").toEqual(left);
  await page.reload();
  await drawingReady(page);
  expect(await camera(page), "after a reload").toEqual(left);

  // Beside the drawing and not in it: nothing of the view is in what is stored of it.
  const record = JSON.stringify(await stored(page, slug));
  for (const figure of [left.x, left.y, left.scale]) expect(record).not.toContain(String(figure));
  expect.soft(out, "what the page asked for that is not one of the app's files").toEqual([]);
  expect.soft(sockets, "the websockets the page opened").toEqual([]);
});

test("a drawing left for the list in the middle of a pan is kept where the pan had got to", async ({
  page,
}) => {
  const { board, slug } = await openApp(page);
  await drawAndSave(board);
  await page.getByRole("button", { name: "Open main menu" }).click();
  await page.getByRole("menuitem", { name: "My drawings" }).evaluate((item: HTMLElement) => {
    window.__drawEngine!.panBy(70, 20);
    item.click();
  });
  await expect(page).toHaveURL(/\/gallery$/);
  await card(page, slug).click();
  await drawingReady(page);
  expect(await camera(page)).toEqual({ x: 70, y: 20, scale: 1 });
});

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`a drawing left for the list as a card comes close to be written on is found as it was before, motion: ${reducedMotion}`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    const { board, slug } = await openApp(page);
    await drawAndSave(board);
    await openMyDrawings(page);
    await card(page, slug).click();
    await drawingReady(page);
    await page.evaluate(
      (scene) => {
        const engine = window.__drawEngine!;
        engine.loadScene(JSON.stringify({ type: "osidraw", version: 1, elements: [scene] }));
        engine.select(["one"]);
      },
      frame("one", "Intro", 460, { y: 300, width: 80, height: 120 }),
    );
    await board.canvas.focus();
    await page.keyboard.press("Alt+r");
    await expect(backOf(page, "Intro")).toBeVisible();
    await page.evaluate(() => window.__drawEngine!.panBy(-40, -30));
    // Going back while a save is out is held for it (`holdForSave.ts`), which is not this test's.
    await expect(saveLine(page)).toHaveText("Saved");
    const gone = page.evaluate(
      () =>
        new Promise<void>((done) => {
          const look = (): void => {
            if (window.__drawEngine!.camera.scale === 1) return void requestAnimationFrame(look);
            history.back();
            done();
          };
          look();
        }),
    );
    await pressMiddle(page, "one");
    await gone;
    await expect(page).toHaveURL(/\/gallery$/);
    await card(page, slug).click();
    await drawingReady(page);
    expect(await camera(page)).toEqual({ x: -40, y: -30, scale: 1 });
  });
}

test("a template opened as a new drawing is whole in sight again after a reload", async ({
  page,
}) => {
  const { slug } = await openApp(page);
  await openTemplates(page);
  await template(page).click();
  await openNew(page).click();
  await expect(page).not.toHaveURL(new RegExp(slug));
  await drawingReady(page);
  const whole = await waitForCameraStable(page);
  expect(whole, "not seen whole to begin with").not.toEqual({ x: 0, y: 0, scale: 1 });
  await page.reload();
  await drawingReady(page);
  expect(await camera(page)).toEqual(whole);
});

test("a drawing deleted takes its view with it", async ({ page }) => {
  const { board, slug } = await openApp(page);
  await drawAndSave(board);
  await wander(board);
  await openMyDrawings(page);
  expect(await views(page)).toEqual([`${KEY}${slug}`]);
  page.once("dialog", (dialog) => void dialog.accept());
  await card(page, slug).getByTitle("Delete board").click();
  await expect(card(page, slug)).toHaveCount(0);
  expect(await views(page)).toEqual([]);
});

test("a drawing renamed keeps its view, under its new name and until it is deleted", async ({
  page,
}) => {
  const { board, slug } = await openApp(page);
  await drawAndSave(board);
  await page.getByTitle("Click to rename").click();
  const name = page.getByRole("textbox", { name: "Edit board title" });
  await name.fill("Blue boats");
  await name.press("Enter");
  await expect(page.getByTitle("Click to rename")).toHaveText("Blue boats");
  const left = await wander(board);
  await page.reload();
  await drawingReady(page);
  await expect(page.getByTitle("Click to rename")).toHaveText("Blue boats");
  expect(await camera(page)).toEqual(left);
  expect(await views(page)).toEqual([`${KEY}${slug}`]);
  await openMyDrawings(page);
  page.once("dialog", (dialog) => void dialog.accept());
  await card(page, slug).getByTitle("Delete board").click();
  await expect(card(page, slug)).toHaveCount(0);
  expect(await views(page)).toEqual([]);
});

test("a shared drawing's link gives its guest a first look of her own", async ({
  page,
  browser,
}) => {
  const live = relay({ payloadCap: 64 * 1024 });
  await page.routeWebSocket(/\/ws$/, live.join);
  const { board } = await openApp(page);
  await drawAndSave(board);
  const left = await wander(board);
  const link = await shareLive(page);
  // The view is in neither the link nor what the link is shared with.
  for (const figure of [left.x, left.y, left.scale])
    expect(link.includes(String(figure)), "the link says the view").toBe(false);
  const context = await browser.newContext();
  const guest = await context.newPage();
  await guest.routeWebSocket(/\/ws$/, live.join);
  await guest.goto(link);
  await drawingReady(guest);
  expect(await camera(guest)).toEqual({ x: 0, y: 0, scale: 1 });
  await context.close();
});
