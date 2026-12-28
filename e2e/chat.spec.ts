import type { Browser, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { activeTool, openBoard, relay } from "./board.ts";

/**
 * The room's chat (`PanelChat.svelte`, `chat/session.ts`): the people on one board talk in
 * the panel's board tab. A message is one sealed frame on the live link the board already
 * has, and the history is what each browser heard and kept — there is no server that
 * keeps a chat.
 *
 * Every page shares a room through a relay standing in for the live route, which sees only
 * what a real one sees: the frames as they are sent.
 */

const inspector = (page: Page) => page.getByRole("complementary", { name: "Style inspector" });
const log = (page: Page) => inspector(page).getByRole("log", { name: "Chat messages" });
const boardButton = (page: Page) => page.getByRole("button", { name: /^Board panel/ });

async function openChat(page: Page): Promise<void> {
  await boardButton(page).click();
  await expect(inspector(page).getByRole("button", { name: "Chat", exact: true })).toBeVisible();
}

async function say(page: Page, text: string): Promise<void> {
  const box = inspector(page).getByLabel("Write a message");
  await box.fill(text);
  await box.press("Enter");
  await expect(box, "the box is cleared once it is sent").toHaveValue("");
}

/** Another person on the same board, in a browser of their own. */
async function colleagueOf(page: Page, browser: Browser, live: ReturnType<typeof relay>) {
  const hash = new URL(page.url()).hash;
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const other = await context.newPage();
  const thrown: string[] = [];
  other.on("pageerror", (error) => thrown.push(error.message));
  await openBoard(other, "e2e", { live: live.join, hash });
  return {
    page: other,
    close: async () => {
      expect(thrown, "the colleague's page threw").toEqual([]);
      await context.close();
    },
  };
}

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
  await expect(boardButton(colleague.page)).toHaveAccessibleName(/1 unread message/);
  await openChat(colleague.page);
  await expect(log(colleague.page).getByRole("listitem")).toContainText(
    "Shall we start with the title?",
  );
  await expect(log(colleague.page).getByRole("listitem")).not.toContainText("You");
  await expect(boardButton(colleague.page), "read, now that it is on screen").toHaveAccessibleName(
    "Board panel",
  );

  await say(colleague.page, "Yes — I'll draw it.");
  await expect(log(page).getByRole("listitem")).toHaveCount(2);
  await expect(log(page).getByRole("listitem").nth(1)).toContainText("Yes — I'll draw it.");
  await expect(boardButton(page), "her panel is open: nothing is unread").toHaveAccessibleName(
    "Board panel",
  );

  // The relay carried both, and could read neither.
  const carried = live.frames.join("\n");
  expect(live.frames.length).toBeGreaterThan(0);
  expect(carried).not.toContain("Shall we start");
  expect(carried).not.toContain("draw it");

  await colleague.close();
});

test("someone who joins later is told what was said, and a reload keeps it", async ({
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
  await late.close();

  // Kept in this browser: the host's own history is there after a reload, still hers.
  await page.reload();
  await openChat(page);
  await expect(log(page).getByRole("listitem")).toHaveCount(2);
  await expect(log(page).getByRole("listitem").nth(0)).toContainText("You");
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
