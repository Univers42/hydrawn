import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures.ts";
import { drawAndSave, openApp } from "./drawing.ts";

/**
 * The chat in the public build, on a drawing that was never shared: there is no room to
 * talk in, so the section says so and offers Share — and opening it connects to nothing
 * (`docs/reference/chat.md`).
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
