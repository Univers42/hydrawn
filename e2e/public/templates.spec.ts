import { expect, test } from "../fixtures.ts";
import { relay, sceneElements } from "../board.ts";
import { chatButton } from "../chatRoom.ts";
import { card, openNew, openTemplates } from "../templatesWindow.ts";
import { DRAWING_URL, drawAndSave, drawingReady, openApp, shareLive } from "./drawing.ts";
import { watch } from "./ownFiles.ts";

/**
 * A template in the public build (`docs/reference/templates.md`): a new drawing in this
 * browser, which is there after a reload, beside the one it was opened from. Its scene and
 * its pictures are the app's own files, and nothing leaves the browser.
 */
test("a template opened as a new drawing is kept in this browser, and nothing leaves it", async ({
  page,
  baseURL,
}) => {
  const { left, sockets } = watch(page, baseURL);
  const { board, slug } = await openApp(page);
  await drawAndSave(board);
  const mine = (await sceneElements(page)).map(({ id }) => id);

  await page.getByRole("button", { name: "Open main menu" }).click();
  await page.getByRole("menuitem", { name: "Templates…" }).click();
  await page.getByRole("button", { name: /Flowchart: something is found/ }).click();
  await expect(page.locator("img.large")).toBeVisible();
  await page.getByRole("button", { name: "Open as a new drawing" }).click();

  await expect(page).not.toHaveURL(new RegExp(slug));
  await expect(page).toHaveURL(DRAWING_URL);
  await drawingReady(page);
  const texts = async () => (await sceneElements(page)).map(({ text }) => text);
  await expect.poll(texts).toContain("Put it on the shelf");
  await expect(page).toHaveTitle(/^Flowchart: something is found/);
  const count = (await texts()).length;

  await page.reload();
  await drawingReady(page);
  await expect.poll(async () => (await texts()).length, "all of it after a reload").toBe(count);

  await page.goto(`/boards/${slug}`);
  await drawingReady(page);
  expect(
    (await sceneElements(page)).map(({ id }) => id),
    "the first drawing is as it was",
  ).toEqual(mine);

  expect.soft(left, "what the page asked for that is not one of the app's files").toEqual([]);
  expect.soft(sockets, "the websockets the page opened").toEqual([]);
});

test("opened from a shared drawing, a template is nobody's but hers: no room, and no chat", async ({
  page,
}) => {
  const live = relay({ payloadCap: 64 * 1024 });
  await page.routeWebSocket(/\/ws$/, live.join);
  const { board, slug } = await openApp(page);
  await drawAndSave(board);
  await shareLive(page);
  await expect(chatButton(page)).toBeVisible();

  const sockets: string[] = [];
  page.on("websocket", (socket) => sockets.push(socket.url()));
  await openTemplates(page);
  await card(page).click();
  await openNew(page).click();
  await expect(page).not.toHaveURL(new RegExp(slug));
  // `DRAWING_URL` ends at the drawing's id: no room's key is carried over to it.
  await expect(page).toHaveURL(DRAWING_URL);
  await drawingReady(page);
  await expect.poll(async () => (await sceneElements(page)).length).toBeGreaterThan(5);
  await expect(chatButton(page)).toHaveCount(0);
  const said = live.frames.length;
  await page.waitForTimeout(1_000);
  expect(live.frames.length, "something was still said to the room she left").toBe(said);
  expect(sockets, "the new drawing is not shared").toEqual([]);
});
