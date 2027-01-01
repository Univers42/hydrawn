import type { Browser, Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  activeTool,
  boardServer,
  focusBoard,
  openBoard,
  relay,
  sceneElements,
  type Board,
} from "./board.ts";
import {
  chatBox,
  chatButton,
  chatLog,
  chatPreview,
  chatSection,
  colleagueOf,
  inspector,
  openChat,
  reopen,
  say,
} from "./chatRoom.ts";
import { fillLibrary, openLibrary, tiles } from "./library.ts";
import { add, card, dialog, newDrawings, openNew, openTemplates } from "./templatesWindow.ts";

/**
 * Where the templates' window and the room's chat meet (`docs/reference/templates.md`,
 * `docs/reference/chat.md`): each has its own spec, and neither sees what one does to the other.
 */

const notice = (page: Page): Locator => page.locator(".image-notice");

const inTheDark = (page: Page): Promise<unknown> =>
  page.addInitScript(() => localStorage.setItem("drawnosaurus:theme", "dark"));

async function over(one: Locator, other: Locator): Promise<boolean> {
  const [a, b] = [(await one.boundingBox())!, (await other.boundingBox())!];
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** A shared drawing with Bea in it. */
async function room(page: Page, browser: Browser) {
  const live = relay();
  // Both pages read and write the one drawing.
  const server = boardServer();
  const board: Board = await openBoard(page, "e2e", { live: live.join, server });
  const bea = await colleagueOf(page, browser, live);
  return { board, bea, live };
}

const places: Record<string, (page: Page) => Promise<void>> = {
  "on the cards": () => Promise.resolve(),
  "in the search": (page) => page.getByRole("searchbox", { name: "Search templates" }).click(),
  "on a large one": (page) => card(page).click(),
  "after a press beside the window": (page) => page.mouse.click(8, 400),
};
for (const [where, go] of Object.entries(places)) {
  test(`Alt+C ${where} opens no chat behind the templates`, async ({ page }) => {
    const live = relay();
    await focusBoard(await openBoard(page, "e2e", { live: live.join }));
    await openTemplates(page);
    await go(page);
    await page.keyboard.press("Alt+KeyC");
    await page.waitForTimeout(300);
    await expect(chatSection(page), "behind the window").toHaveCount(0);
    const inside = () => dialog(page).evaluate((window) => window.contains(document.activeElement));
    expect(await inside(), "the window has the keys").toBe(true);

    // And it is the chat's again once the window is shut.
    await page.getByRole("button", { name: "Close dialog" }).click();
    await page.keyboard.press("Alt+KeyC");
    await expect(chatBox(page)).toBeFocused();
  });
}

test("a message that arrives while she looks at the templates is counted, and takes no key", async ({
  page,
  browser,
}) => {
  const { board, bea } = await room(page, browser);
  await focusBoard(board);
  await openChat(bea.page);
  await openTemplates(page);
  await card(page).click();
  const view = dialog(page).getByRole("region");
  await expect(view).toBeFocused();

  await say(bea.page, "While you were looking");
  await expect(chatButton(page)).toHaveAccessibleName("Chat, 1 unread message");
  await expect(view, "the focus was taken").toBeFocused();

  await page.keyboard.press("Escape");
  await expect(card(page), "back to the cards").toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();
  await expect(chatButton(page)).toHaveAccessibleName("Chat, 1 unread message");
  await page.keyboard.press("r");
  await expect.poll(() => activeTool(page), "the board has the keys").toBe("rectangle");
  await page.keyboard.press("Alt+KeyC");
  await expect(chatLog(page)).toContainText("While you were looking");
  await expect(chatButton(page)).toHaveAccessibleName("Chat");
  await bea.close();
});

for (const [width, height] of [
  [1280, 800],
  [768, 1024],
  [390, 844],
  [320, 640],
  [844, 390],
] as const) {
  test(`on ${width} by ${height} the notice of black ink, a message's word and the chat's box are each in sight`, async ({
    page,
    browser,
  }) => {
    await page.setViewportSize({ width, height });
    await inTheDark(page);
    const { bea } = await room(page, browser);
    await openChat(bea.page);
    await openTemplates(page);
    await card(page).click();
    await add(page).click();
    await expect(notice(page)).toBeVisible();
    await say(bea.page, "A word for a small screen, long enough to need cutting short at its end.");
    await expect(chatPreview(page)).toBeVisible();
    expect(await over(notice(page), chatPreview(page)), "one is on the other").toBe(false);

    await chatPreview(page).click();
    await expect(chatBox(page)).toBeFocused();
    await expect(chatBox(page)).toBeInViewport({ ratio: 1 });
    await expect(notice(page), "she has not read it yet").toBeInViewport({ ratio: 1 });
    expect(await over(notice(page), inspector(page)), "on the panel she writes in").toBe(false);
    await bea.close();
  });
}

// The box goes down the panel as messages come: with about so many it was under the notice's button.
// On the last, a tall window of a desktop, the zoom bar is on the box as well, so it is not pressed.
for (const [width, height, messages, touch, along] of [
  [320, 640, 2, true, [0.15, 0.5, 0.85]],
  [390, 844, 4, true, [0.15, 0.5, 0.85]],
  [744, 1133, 8, true, [0.15, 0.5, 0.85]],
  [768, 1024, 8, true, [0.15, 0.5, 0.85]],
  [600, 900, 5, false, [0.15, 0.5, 0.85]],
  [700, 1250, 5, false, []],
] as const) {
  test.describe(`${width} by ${height}, ${touch ? "touched" : "with a mouse"}`, () => {
    test.use({ viewport: { width, height }, hasTouch: touch });
    test("with the chat already open, a press on its box under the notice of black ink is the box's", async ({
      page,
      browser,
    }) => {
      test.setTimeout(60_000);
      await inTheDark(page);
      const { bea } = await room(page, browser);
      await openChat(page);
      await openChat(bea.page);
      for (let n = 1; n <= messages; n += 1) await say(bea.page, `message ${n}`);
      await expect(chatLog(page).getByRole("listitem")).toHaveCount(messages);
      const dark = () => page.evaluate(() => document.documentElement.classList.contains("dark"));

      await openTemplates(page);
      await card(page).click();
      await add(page).click();
      await expect(notice(page)).toBeVisible();
      // At the place itself: `click` on the box would wait for the notice to be gone.
      for (const part of along) {
        await page.getByRole("application").focus();
        const box = (await chatBox(page).boundingBox())!;
        const [x, y] = [box.x + box.width * part, box.y + box.height / 2];
        await (touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
        expect(await dark(), `the theme was changed, ${part} along`).toBe(true);
        await expect(chatBox(page), `${part} along`).toBeFocused();
      }
      await expect(notice(page)).toBeInViewport({ ratio: 1 });
      expect(await over(notice(page), inspector(page)), "on the panel").toBe(false);

      await notice(page).getByRole("button", { name: "Switch to the light theme" }).click();
      await expect.poll(dark, "what it offers is still there to press").toBe(false);
      await bea.close();
    });
  });
}

test("a template opened as a new drawing leaves the room, and its chat, behind", async ({
  page,
  browser,
}) => {
  const { bea } = await room(page, browser);
  await openChat(page);
  await say(page, "Hello Bea");
  await openChat(bea.page);
  await expect(chatLog(bea.page)).toContainText("Hello Bea");
  await chatButton(page).click();
  await expect(chatSection(page)).toHaveCount(0);
  const old = new URL(page.url()).hash;

  await newDrawings(page);
  await openTemplates(page);
  await card(page).click();
  await say(bea.page, "Wait for me");
  await expect(chatButton(page)).toHaveAccessibleName("Chat, 1 unread message");
  await openNew(page).click();
  await expect(page).toHaveURL(/\/boards\/new-board(?:$|[?#])/);
  // The Docker build gives every drawing a room of its own: a new one, with nothing said in it.
  await expect(chatButton(page)).toHaveAccessibleName("Chat");
  await expect.poll(() => new URL(page.url()).hash).toMatch(/^#room=/);
  expect(new URL(page.url()).hash).not.toBe(old);

  await say(bea.page, "Are you still there?");
  await expect(
    chatLog(bea.page).locator(".receipt").last(),
    "Bea's page knows that she has left",
  ).toContainText("Nobody else was connected then");
  await openChat(page);
  await expect(chatSection(page)).toContainText("No messages yet");
  await say(page, "Said in the new drawing");
  await expect(chatLog(page).getByRole("listitem")).toHaveCount(1);
  await page.waitForTimeout(500);
  await expect(chatLog(bea.page)).not.toContainText("Said in the new drawing");
  await expect(chatLog(bea.page).getByRole("listitem")).toHaveCount(3);
  await bea.close();
});

for (const [name, size, count] of [
  ["a desktop", { width: 1280, height: 800 }, 60],
  ["a phone", { width: 390, height: 844 }, 24],
] as const) {
  test(`on ${name} a template added to a shared drawing reaches the other, and the chat under a full library stays as it was`, async ({
    page,
    browser,
  }) => {
    await page.setViewportSize(size);
    const { bea } = await room(page, browser);
    await openLibrary(page);
    await fillLibrary(page, count);
    await reopen(page);
    await openChat(page);
    await expect(tiles(page)).toHaveCount(count);
    await say(page, "Look at this board");
    await page.keyboard.type("half written");
    await expect(chatBox(page)).toHaveValue("half written");

    await openTemplates(page);
    await card(page).click();
    await add(page).click();
    await expect(dialog(page)).toBeHidden();
    await expect.poll(async () => (await sceneElements(page)).length).toBeGreaterThan(5);
    const ids = async (of: Page) => (await sceneElements(of)).map(({ id }) => id).sort();
    const mine = await ids(page);
    await expect.poll(() => ids(bea.page), "the other person has the board").toEqual(mine);

    await expect(chatBox(page)).toHaveValue("half written");
    await expect(chatBox(page), "what grew above it took it away").toBeInViewport({ ratio: 1 });
    await openChat(bea.page);
    await say(bea.page, "I see it");
    await expect(chatLog(page)).toContainText("I see it");
    await expect(chatButton(page), "it is read").toHaveAccessibleName("Chat");
    await expect(chatBox(page)).toBeInViewport({ ratio: 1 });
    await bea.close();
  });
}
