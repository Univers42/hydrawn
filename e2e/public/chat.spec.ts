import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures.ts";
import { acceptInvite, invitation, relay } from "../board.ts";
import {
  chatBox,
  chatButton,
  chatLog,
  chatPreview,
  chatSection,
  everythingStored,
  openChat,
  say,
} from "../chatRoom.ts";
import { drawAndSave, drawingReady, openApp, shareLive } from "./drawing.ts";

/**
 * The chat in the public build, which is the live site's (`docs/reference/chat.md`). On a
 * drawing that was never shared there is no room to talk in, so the section says so and
 * offers Share — and opening it connects to nothing. Shared, two people talk in it. To be
 * run in WebKit too, which is what Safari is made of: it scrolls to what takes the keys
 * otherwise than Chromium does, and a box out of sight is a message never seen.
 */

const inspector = (page: Page) => page.getByRole("complementary", { name: "Style inspector" });

test("an unshared drawing has no chat to open a socket for, and offers Share instead", async ({
  page,
}) => {
  const { board } = await openApp(page);
  await drawAndSave(board);

  const sockets: string[] = [];
  page.on("websocket", (socket) => sockets.push(socket.url()));

  // Nobody to talk with: no Chat button in the top bar.
  await expect(page.locator(".draw-header").getByRole("button", { name: /^Chat/ })).toHaveCount(0);
  await page.getByRole("button", { name: /^Board panel/ }).click();
  await expect(inspector(page).getByRole("button", { name: "Chat", exact: true })).toBeVisible();
  await expect(
    inspector(page).getByText("Chat is for the people drawing with you.", { exact: false }),
  ).toBeVisible();
  await expect(inspector(page).getByLabel("Write a message"), "no box with no room").toHaveCount(0);
  // Its key goes to what the section offers, and connects to nothing either.
  await page.keyboard.press("Alt+KeyC");
  await expect(inspector(page).getByRole("button", { name: "Share this drawing" })).toBeFocused();
  expect(sockets, "the sockets looking at the chat opened").toEqual([]);

  // Share is one press away, and it is the Share dialog she already knows.
  await inspector(page).getByRole("button", { name: "Share this drawing" }).click();
  await expect(page.getByRole("button", { name: "Share live" })).toBeVisible();
});

test("on a shared drawing two people talk, to all and privately, and nothing of it is kept", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  // The relay drops a publish over 64 KiB, as the real one does.
  const live = relay({ payloadCap: 64 * 1024 });
  await page.routeWebSocket(/\/ws$/, live.join);
  const { board } = await openApp(page);
  await drawAndSave(board);
  const link = await shareLive(page);

  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const bea = await context.newPage();
  await bea.routeWebSocket(/\/ws$/, live.join);
  await bea.goto(link);
  await drawingReady(bea);
  await expect(invitation(bea)).toBeVisible();
  await acceptInvite(bea, "Bea");

  await openChat(page);
  await say(page, "Words for the room");
  await chatSection(page).getByRole("button", { name: "Message Bea privately" }).click();
  await say(page, "Words for Bea");
  await expect(chatButton(bea)).toHaveAccessibleName("Chat, 2 unread messages");
  await expect(chatPreview(bea)).toContainText("privately");
  await chatPreview(bea).click();
  await expect(chatLog(bea)).toContainText("Words for Bea");
  await expect(chatBox(bea)).toBeInViewport({ ratio: 1 });
  await expect(chatButton(bea)).toHaveAccessibleName("Chat, 1 unread message");
  await expect(chatLog(page).locator(".receipt").last()).toHaveText("Seen");
  await bea.keyboard.type("Words of an answer");
  await bea.keyboard.press("Enter");
  await expect(chatLog(page)).toContainText("Words of an answer");
  await expect(chatLog(bea).locator(".receipt").last()).toHaveText("Seen");
  await expect(chatBox(bea)).toBeInViewport({ ratio: 1 });

  for (const each of [page, bea]) {
    expect(await everythingStored(each), "something of it was kept").not.toContain("Words");
  }
  expect(live.frames.join("\n")).not.toContain("Words");

  // Nobody is left to tell her what was said.
  await context.close();
  await page.reload();
  await drawingReady(page);
  await openChat(page);
  await expect(chatSection(page)).toContainText("Nothing here is kept.");
  await page.waitForTimeout(3_000);
  await expect(chatLog(page)).toHaveCount(0);
});
