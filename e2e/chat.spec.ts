import type { Page, WebSocketRoute } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { activeTool, relay, sceneElements } from "./board.ts";
import {
  chatButton,
  chatLog as log,
  chatPreview,
  chatSection,
  colleagueOf,
  everythingStored,
  inspector,
  memberOf,
  openBoard,
  openChat,
  reopen,
  say,
} from "./chatRoom.ts";

/**
 * The room's chat (`PanelChat.svelte`, `chat/session.ts`): the people on one board talk in
 * the panel's board tab. A message is one sealed frame on the live link the board already
 * has, and nothing keeps it: not a server, not a browser. Someone who comes, or reloads, is
 * told what was said by the people still there.
 *
 * Every page shares a room through a relay standing in for the live route, which sees only
 * what a real one sees: the frames as they are sent.
 */

test("two people talk: each sees the other's words, and unread ones are counted", async ({
  page,
  browser,
}) => {
  const live = relay();
  await openBoard(page, "e2e", { live: live.join });
  const colleague = await colleagueOf(page, browser, live);

  await openChat(page);
  await expect(inspector(page).getByText("No messages yet.", { exact: false })).toBeVisible();
  await say(page, "Shall we start with the title?");
  await expect(log(page).getByRole("listitem")).toHaveCount(1);
  await expect(log(page).getByRole("listitem")).toContainText("You");

  // The colleague's panel is closed: the top bar says there is something to read.
  await expect(chatButton(colleague.page)).toHaveAccessibleName("Chat, 1 unread message");
  await openChat(colleague.page);
  await expect(log(colleague.page).getByRole("listitem")).toContainText(
    "Shall we start with the title?",
  );
  await expect(log(colleague.page).getByRole("listitem")).not.toContainText("You");
  await expect(chatButton(colleague.page), "read, now that it is on screen").toHaveAccessibleName(
    "Chat",
  );

  await say(colleague.page, "Yes — I'll draw it.");
  await expect(log(page).getByRole("listitem")).toHaveCount(2);
  await expect(log(page).getByRole("listitem").nth(1)).toContainText("Yes — I'll draw it.");
  await expect(chatButton(page), "her panel is open: nothing is unread").toHaveAccessibleName(
    "Chat",
  );

  // The relay carried both, and could read neither.
  const carried = live.frames.join("\n");
  expect(live.frames.length).toBeGreaterThan(0);
  expect(carried).not.toContain("Shall we start");
  expect(carried).not.toContain("draw it");

  await colleague.close();
});

test("what one person says in a row stands under her name once, and that name is one button", async ({
  page,
  browser,
}) => {
  const live = relay();
  await openBoard(page, "e2e", { live: live.join });
  const bea = await colleagueOf(page, browser, live, { name: "Bea" });
  await openChat(page);
  await openChat(bea.page);
  const lines = log(page).getByRole("listitem");
  const toBea = log(page).getByRole("button", { name: "Bea: message privately" });

  await say(bea.page, "The title goes first.");
  await say(bea.page, "Then the three scenes.");
  await expect(lines).toHaveCount(2);
  await expect(toBea, "a line that goes on is no second button to her").toHaveCount(1);
  // Her name is still in the second line, for who does not see the list, and is not drawn.
  await expect(lines.nth(1)).toContainText("Bea");
  await expect(lines.nth(0).getByText("Bea", { exact: true })).toBeInViewport();
  await expect(lines.nth(1).getByText("Bea", { exact: true })).not.toBeInViewport();

  // Somebody else speaks: what she says after that is a group of its own, under her name again.
  await say(page, "Agreed.");
  await expect(log(bea.page).getByRole("listitem")).toHaveCount(3);
  await say(bea.page, "I'll draw them.");
  await expect(lines).toHaveCount(4);
  await expect(toBea).toHaveCount(2);

  await bea.close();
});

test("who comes later, or reloads, is told what was said by those there; alone, nobody is", async ({
  page,
  browser,
}) => {
  const live = relay();
  await openBoard(page, "e2e", { live: live.join });
  await openChat(page);
  await say(page, "First: the logo goes top left.");
  await say(page, "Second: keep it to three scenes.");

  const late = await colleagueOf(page, browser, live);
  await openChat(late.page);
  await expect(log(late.page).getByRole("listitem")).toHaveCount(2);
  await expect(log(late.page).getByRole("listitem").nth(0)).toContainText("the logo goes top left");
  await expect(log(late.page).getByRole("listitem").nth(1)).toContainText("three scenes");

  // Reloaded with someone there: it comes back from them, and hers is still hers.
  await reopen(page);
  await openChat(page);
  await expect(log(page).getByRole("listitem")).toHaveCount(2);
  await expect(log(page).getByRole("listitem").nth(0)).toContainText("You");
  await late.close();

  // Reloaded alone: there is nobody to say it, and nothing here that kept it.
  await expect(inspector(page).getByRole("button", { name: "Message Bea privately" })).toHaveCount(
    0,
  );
  expect(await everythingStored(page)).not.toMatch(/logo goes|three scenes/);
  await reopen(page);
  await openChat(page);
  await expect(log(page)).toHaveCount(0);
});

test("what an earlier version kept of a chat is deleted when a board opens", async ({ page }) => {
  await openBoard(page, "e2e", { live: relay().join });
  await page.evaluate(async () => {
    localStorage.setItem("drawnosaurus:chatAuthor", "an-older-id");
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("hydrawn-chat", 1);
      request.onupgradeneeded = () => {
        const rows = request.result.createObjectStore("messages", { keyPath: ["slug", "id"] });
        rows.createIndex("slug", "slug");
        rows.put({ slug: "another", id: "1", text: "said last week" });
      };
      request.onsuccess = () => {
        request.result.close();
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
  });
  expect(await everythingStored(page)).toContain("said last week");
  // The five seconds below are for the deleting, and begin when the app is there.
  await reopen(page);
  await expect.poll(() => everythingStored(page)).not.toMatch(/hydrawn-chat|an-older-id/);
});

test("looking at what is stored brings back no database deleted since it was listed", async ({
  page,
}) => {
  await openBoard(page, "e2e", { live: relay().join });
  // The moment the test above met on a slow machine: the list still names a database the app
  // has just deleted. Opening a database that is not there makes it, and it was then found.
  const names = () =>
    page.evaluate(async () => (await indexedDB.databases()).map(({ name }) => name));
  await page.evaluate(() => {
    const listed = indexedDB.databases.bind(indexedDB);
    indexedDB.databases = async () => [...(await listed()), { name: "deleted-since", version: 1 }];
  });
  expect(await names()).toContain("deleted-since");
  const before = await everythingStored(page);
  await page.evaluate(() => Reflect.deleteProperty(indexedDB, "databases"));
  expect(before).not.toContain("deleted-since");
  expect(await names()).not.toContain("deleted-since");
});

test("Shift+Enter is a new line, and an empty message is not sent", async ({ page }) => {
  const live = relay();
  await openBoard(page, "e2e", { live: live.join });
  await openChat(page);
  const box = inspector(page).getByLabel("Write a message");
  const send = inspector(page).getByRole("button", { name: "Send message" });

  await expect(send).toBeDisabled();
  await box.fill("   ");
  await expect(send).toBeDisabled();
  await box.press("Enter");
  await expect(log(page)).toHaveCount(0);

  await box.fill("line one");
  await box.press("Shift+Enter");
  await box.pressSequentially("line two");
  await expect(box).toHaveValue("line one\nline two");
  await send.click();
  await expect(log(page).getByRole("listitem")).toContainText("line one\nline two");

  // A letter typed in the box is a letter: it swaps no tool on the board behind it.
  const tool = await activeTool(page);
  await box.pressSequentially("r2e");
  await expect(box).toHaveValue("r2e");
  expect(await activeTool(page)).toBe(tool);
});

test("the chat is pinned on the board as a box, and everyone in the room has it", async ({
  page,
  browser,
}) => {
  const live = relay();
  await openBoard(page, "e2e", { live: live.join });
  const colleague = await colleagueOf(page, browser, live);
  const pinned = (of: Page) => of.locator('.embed-frame [data-panel="chat"]');

  await openChat(page);
  await say(page, "Pinned for everyone.");
  await inspector(page).getByRole("button", { name: "Pin the chat to the board" }).click();
  await expect(pinned(page)).toHaveCount(1);
  await expect(pinned(page).getByRole("log")).toContainText("Pinned for everyone.");

  // It is an element of the drawing: an embed whose address names the panel, and no page.
  const embed = (await sceneElements(page)).find((element) => element.type === "embed");
  expect((embed as { embedUrl?: string } | undefined)?.embedUrl).toBe("hydrawn:chat");
  await expect(page.locator(".embed-frame iframe"), "nothing is framed for it").toHaveCount(0);

  // The colleague never opened the panel: the box arrived with the drawing, the chat in it.
  await expect(pinned(colleague.page)).toHaveCount(1);
  await expect(pinned(colleague.page).getByRole("log")).toContainText("Pinned for everyone.");

  // A click in its middle hands it the pointer, as an embed's does; then it is typed in.
  const box = (await pinned(colleague.page).boundingBox())!;
  await colleague.page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const write = pinned(colleague.page).getByLabel("Write a message");
  await write.click();
  await write.fill("Answered from the board.");
  await write.press("Enter");
  await expect(pinned(page).getByRole("log")).toContainText("Answered from the board.");
  await expect(log(page), "the panel's and the board's are one conversation").toContainText(
    "Answered from the board.",
  );
  // On screen in the box, so read: nothing is unread on either side.
  await expect(chatButton(colleague.page)).toHaveAccessibleName("Chat");

  await colleague.close();
});

for (const id of ["toString", "constructor", "__proto__"]) {
  test(`a message whose id is ${id} is a message like another`, async ({ page }) => {
    const thrown: string[] = [];
    page.on("pageerror", (error) => thrown.push(error.message));
    const live = relay();
    await openBoard(page, "e2e", { live: live.join });
    await openChat(page);
    const eve = await memberOf(page, live, { id: "user_eve", name: "Eve" });
    await say(page, "Mine");
    // Her author id is in all she says: whoever is in the room can sign with it.
    const mine = () => eve.heard.find(({ type }) => type === "chat")?.message;
    await expect.poll(mine).toBeTruthy();
    const { author } = mine() as { author: string };
    await eve.say("Signed as hers", { id, author });
    await expect(log(page)).toContainText("Signed as hers");
    await eve.say("After it");
    await expect(log(page)).toContainText("After it");
    await say(page, "Still talking");
    await expect(log(page)).toContainText("Still talking");
    expect(thrown).toEqual([]);
  });
}

test("what the room said while her link was down is counted and said when it is back", async ({
  page,
  browser,
}) => {
  const live = relay();
  let link: WebSocketRoute | undefined;
  let up = true;
  await openBoard(page, "e2e", {
    live: (socket) => {
      if (!up) return void socket.close();
      link = socket;
      live.join(socket);
    },
  });
  const bea = await colleagueOf(page, browser, live, { name: "Bea" });
  await openChat(bea.page);
  await openChat(page);
  await say(page, "Before");
  await chatButton(page).click();
  await expect(chatSection(page)).toHaveCount(0);

  up = false;
  live.gone(link!);
  await link!.close();
  await say(bea.page, "Said in the gap");
  const line = log(bea.page).locator(".receipt").last();
  await expect(line, "it is not known that nobody will read it").not.toContainText(
    "Nobody else was here",
  );
  await expect(line).toContainText("Nobody else was connected");
  up = true;
  await expect(chatButton(page)).toHaveAccessibleName("Chat, 1 unread message", {
    timeout: 25_000,
  });
  await expect(chatPreview(page)).toContainText("Said in the gap");
  await openChat(page);
  await expect(log(page).getByRole("listitem")).toHaveCount(2);
  await expect(chatButton(page)).toHaveAccessibleName("Chat");
  await bea.close();
});
