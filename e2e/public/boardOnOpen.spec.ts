import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures.ts";
import { invitation, rectangleElement, relay, type SceneElement } from "../board.ts";
import { SCENE_ID, sceneFrame, trace, tracing } from "../traceCard.ts";
import { drawingReady, openApp, saveLine, shareLive } from "./drawing.ts";

/**
 * What the page says of a drawing that has just opened, in the public build: from this
 * browser's own store, and from the online copy. The Docker build's half, and what was
 * wrong, are in `../boardOnOpen.spec.ts`.
 */

/** Puts `element` on the drawing, and has it saved. */
async function putAndSave(page: Page, element: SceneElement): Promise<void> {
  await page.evaluate(
    (elements) =>
      window.__drawEngine!.applyRemotePatch(
        JSON.stringify({ type: "osidraw", version: 1, elements }),
      ),
    [element],
  );
  // The engine reports a change of hers, and not one it was given.
  await page.evaluate((id) => {
    const engine = window.__drawEngine!;
    engine.select([id]);
    engine.applyStyle({ strokeColor: "#1971c2" });
    engine.clearSelection();
  }, element.id);
  await expect(saveLine(page)).toHaveText("Unsaved changes");
  await expect(saveLine(page)).toHaveText("Saved");
}

const back = (page: Page) => page.locator('button[aria-label="Scroll back to content"]');

test("a drawing opened again away from what is on it offers the way back", async ({
  page,
  browser,
}) => {
  const live = relay({ payloadCap: 64 * 1024 });
  await page.routeWebSocket(/\/ws$/, live.join);
  await openApp(page);
  await putAndSave(page, rectangleElement("far", 9000, 300));

  await page.reload();
  await drawingReady(page);
  await expect(back(page), "nothing on screen, and no way back to it").toBeVisible();

  const link = await shareLive(page);
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    const guest = await context.newPage();
    await guest.routeWebSocket(/\/ws$/, live.join);
    await guest.goto(link);
    await drawingReady(guest);
    await expect(invitation(guest)).toBeVisible();
    await expect(back(guest), "nothing on the guest's screen, and no way back").toHaveCount(1);
  } finally {
    await context.close();
  }
});

test("the tracing picture of a drawing opened again is hidden by its key", async ({ page }) => {
  await openApp(page);
  await putAndSave(page, sceneFrame(SCENE_ID));
  await trace(page);
  await expect(saveLine(page)).toHaveText("Unsaved changes");
  await expect(saveLine(page)).toHaveText("Saved");

  await page.reload();
  await drawingReady(page);
  expect(await tracing(page)).toMatchObject({ count: 1, shown: true });
  await page.keyboard.press("Alt+t");
  await expect
    .poll(async () => (await tracing(page)).shown, "Alt+T did nothing on a drawing just opened")
    .toBe(false);
});
