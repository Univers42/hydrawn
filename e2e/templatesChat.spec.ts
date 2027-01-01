import type { Browser, Page } from "@playwright/test";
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
  chatSection,
  colleagueOf,
  openChat,
  say,
} from "./chatRoom.ts";
import { fillLibrary, openLibrary, tiles } from "./library.ts";
import { add, card, dialog, newDrawings, openNew, openTemplates } from "./templatesWindow.ts";

/**
 * Where the templates' window and the room's chat meet (`docs/reference/templates.md`,
 * `docs/reference/chat.md`): each has its own spec, and neither sees what one does to the other.
 */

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
    await page.reload();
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
