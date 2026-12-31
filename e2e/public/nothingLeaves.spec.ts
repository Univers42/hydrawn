import { expect, test } from "../fixtures.ts";
import { fakeMicrophone, sceneSound } from "../voice.ts";
import { drawAndSave, drawingReady, openApp, pictureStoredAt, saveLine } from "./drawing.ts";
import { FORMAT_FILE, watch } from "./ownFiles.ts";
import { sceneElements } from "../board.ts";
import { openLibrary, plusTile, tiles } from "../library.ts";

/**
 * A drawing never shared goes nowhere — the spec's scenario 5, and its anti-goal "an
 * unshared drawing that leaves the browser": a drawing connects to nothing until it has
 * been shared.
 *
 * Everything the page asks for is recorded while the app is opened, a drawing drawn on,
 * saved — its gallery picture too — and opened again. Each request must be a read of one of
 * the app's own files, from where it is served; anything else fails, whatever its address
 * (`ownFiles.ts`).
 */

test("a drawing never shared sends nothing: opened, drawn on, saved and opened again", async ({
  page,
  baseURL,
}) => {
  const { left, sockets } = watch(page, baseURL);

  const { board, slug } = await openApp(page);
  await drawAndSave(board);
  // Coming back to the tab, it asks the site which build it serves, and nothing more.
  const asked = page.waitForRequest((request) => request.url().endsWith(FORMAT_FILE));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  expect((await asked).postData()).toBeNull();
  // The picture is made a few seconds after the save (`thumbnailUploader.ts`): past it,
  // everything a save sets off has happened.
  await expect.poll(() => pictureStoredAt(page, slug), { timeout: 10_000 }).not.toBeNull();
  await page.reload();
  await drawingReady(page);

  // Soft, so a failure lists both.
  expect.soft(left, "what the page asked for that is not one of the app's files").toEqual([]);
  expect.soft(sockets, "the websockets the page opened").toEqual([]);
});

test("a voice recorded on a drawing never shared goes nowhere either", async ({
  page,
  baseURL,
}) => {
  // The microphone is a known sound made in the page (`voice.ts`): no device, no prompt.
  await fakeMicrophone(page);
  const { left, sockets } = watch(page, baseURL);

  await openApp(page);
  const frameId = await page.evaluate(
    () =>
      (
        window.__drawEngine as unknown as {
          addScenes(shape: string, script: { note: string; words: number }[]): string[];
        }
      ).addScenes("landscape", [{ note: "Bonjour.", words: 1 }])[0]!,
  );
  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  await page
    .getByRole("navigation", { name: "The steps of a video" })
    .getByRole("button", { name: "Voice" })
    .click();
  const row = page
    .getByRole("dialog", { name: "Board" })
    .getByRole("group", { name: "Voice of scene 1", exact: true });
  await row.getByRole("button", { name: "Record" }).click();
  const prompter = page.getByRole("status", { name: /^Recording/ });
  await expect(prompter.getByText("Recording 0:01")).toBeVisible({ timeout: 15_000 });
  await prompter.getByRole("button", { name: "Stop and keep" }).click();
  await expect(row.getByRole("button", { name: "Record again" })).toBeVisible({ timeout: 15_000 });
  await expect(saveLine(page)).toHaveText("Saved");

  // Opened again: the voice is this browser's, and came back from this browser.
  await page.reload();
  await drawingReady(page);
  expect(await sceneSound(page, frameId), "the voice did not come back after a reload").toMatch(
    /^data:audio\//,
  );

  expect.soft(left, "what the page asked for that is not one of the app's files").toEqual([]);
  expect.soft(sockets, "the websockets the page opened").toEqual([]);
});

test("a library is this browser's: nothing is sent to keep, see or insert an item", async ({
  page,
  baseURL,
}) => {
  const { left, sockets } = watch(page, baseURL);

  const { board, slug } = await openApp(page);
  await drawAndSave(board);
  await openLibrary(page);
  await plusTile(page).click();
  await expect(tiles(page).first().locator("img")).toBeVisible();
  await tiles(page).first().click();
  await expect.poll(async () => (await sceneElements(page)).length).toBe(2);
  await expect(saveLine(page)).toHaveText("Saved");
  await expect.poll(() => pictureStoredAt(page, slug), { timeout: 10_000 }).not.toBeNull();
  await page.reload();
  await drawingReady(page);
  await openLibrary(page);
  await expect(tiles(page).first().locator("img")).toBeVisible();

  expect.soft(left, "what the page asked for that is not one of the app's files").toEqual([]);
  expect.soft(sockets, "the websockets the page opened").toEqual([]);
});
