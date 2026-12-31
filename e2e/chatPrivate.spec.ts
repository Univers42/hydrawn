import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { openBoard, relay } from "./board.ts";
import { makePageKeys } from "../apps/web/src/lib/chat/pairKey.ts";
import {
  chatBox,
  chatButton,
  chatLog,
  chatPreview,
  chatSection,
  colleagueOf,
  everythingStored,
  inspector,
  memberOf,
  openChat,
  say,
} from "./chatRoom.ts";

/**
 * A private message (`docs/reference/chat.md` › "Privately"): sealed for one person, so the
 * others in the room, who all hold the room's key, see that two people write and not what.
 */

const talk = (page: Page, name: string) =>
  chatSection(page).getByRole("tab", { name: new RegExp(`^${name}(,|$)`) });
const messagePrivately = (page: Page, name: string) =>
  chatSection(page).getByRole("button", { name: `Message ${name} privately` });
const code = (page: Page) => chatSection(page).locator("[data-chat-code]");

test("two of three write privately: the third is shown nothing, and the two see one code", async ({
  page,
  browser,
}) => {
  const live = relay();
  await openBoard(page, "e2e", { live: live.join });
  const bea = await colleagueOf(page, browser, live, { name: "Bea" });
  const cam = await colleagueOf(page, browser, live, { name: "Cam" });
  await openChat(page);
  await openChat(cam.page);
  await say(page, "For everyone.");
  await expect(chatLog(cam.page)).toContainText("For everyone.");

  await messagePrivately(page, "Bea").click();
  await expect(chatBox(page)).toBeFocused();
  await expect(talk(page, "Bea")).toHaveAttribute("aria-selected", "true");
  await say(page, "Only for you: the budget is 300.");

  // Bea's chat is shut: the button counts it, and the word by it says it is private.
  await expect(chatPreview(bea.page)).toContainText("privately");
  await expect(chatPreview(bea.page)).toContainText("Only for you");
  await expect(chatButton(bea.page)).toHaveAccessibleName("Chat, 2 unread messages");
  await chatPreview(bea.page).click();
  await expect(chatLog(bea.page).getByRole("listitem")).toHaveCount(1);
  await expect(chatLog(bea.page)).toContainText("the budget is 300");
  await expect(chatButton(bea.page), "the room's is still unread").toHaveAccessibleName(
    "Chat, 1 unread message",
  );
  await expect(talk(bea.page, "Everyone")).toHaveAccessibleName("Everyone, 1 unread message");
  await say(bea.page, "Understood.");
  await expect(chatLog(page).getByRole("listitem")).toHaveCount(2);
  await expect(chatLog(page).getByRole("listitem").nth(0)).toContainText("You");
  await expect(chatLog(page).getByRole("listitem").nth(1)).toContainText("Bea");

  // The same code on both sides, and one a person can read out.
  await expect(code(page)).toHaveText(/^\d{4}( \d{4}){5}$/);
  expect(await code(page).textContent()).toBe(await code(bea.page).textContent());

  // Cam holds the room's key, and has nothing of it: no message, no conversation, no count.
  await expect(chatLog(cam.page).getByRole("listitem")).toHaveCount(1);
  await expect(cam.page.getByText("budget")).toHaveCount(0);
  await expect(talk(cam.page, "Bea")).toHaveCount(0);
  await expect(chatButton(cam.page)).toHaveAccessibleName("Chat");

  // Someone who comes later is told what the room said and nothing of the two.
  const dan = await colleagueOf(page, browser, live, { name: "Dan" });
  await openChat(dan.page);
  await expect(chatLog(dan.page).getByRole("listitem")).toHaveCount(1);
  await expect(chatLog(dan.page)).toContainText("For everyone.");

  expect(live.frames.join("\n")).not.toContain("budget");
  for (const of of [page, bea.page]) {
    expect(await everythingStored(of), "something of it was kept").not.toMatch(
      /budget|For everyone|Understood/,
    );
  }
  await dan.close();
  await cam.close();
  await bea.close();
});

test("she leaves: it can still be read, says so, and who comes back is a new conversation", async ({
  page,
  browser,
}) => {
  const live = relay();
  await openBoard(page, "e2e", { live: live.join });
  const bea = await colleagueOf(page, browser, live, { name: "Bea" });
  await openChat(page);
  await messagePrivately(page, "Bea").click();
  await say(page, "Before you go.");
  await expect(chatPreview(bea.page)).toBeVisible();
  await bea.close();

  await expect(chatSection(page).getByText("Bea has left.", { exact: false })).toBeVisible();
  await expect(chatLog(page)).toContainText("Before you go.");
  await expect(chatBox(page)).toBeDisabled();

  const again = await colleagueOf(page, browser, live, { name: "Bea" });
  await expect(chatSection(page).getByText("Bea has left.", { exact: false })).toBeVisible();
  await talk(page, "Everyone").click();
  await messagePrivately(page, "Bea").click();
  await expect(chatSection(page).getByText("a new conversation", { exact: false })).toBeVisible();
  await expect(chatLog(page)).toHaveCount(0);
  await say(page, "Hello again.");
  await openChat(again.page);
  await expect(chatLog(again.page)).toContainText("Hello again.");
  await expect(chatLog(again.page)).not.toContainText("Before you go.");
  await again.close();
});

test("a page that announces no key cannot be written to privately, and the reason is said", async ({
  page,
  browser,
}) => {
  const live = relay();
  await openBoard(page, "e2e", { live: live.join });
  // As an older build is to the room: there, talking to everyone, and with no key.
  const old = await colleagueOf(page, browser, live, {
    name: "Old",
    before: async (other) => {
      await other.addInitScript(() => {
        Object.defineProperty(SubtleCrypto.prototype, "generateKey", {
          value: () => Promise.reject(new Error("none here")),
        });
      });
    },
  });
  await openChat(page);
  await expect(messagePrivately(page, "Old")).toBeDisabled();
  await expect(
    chatSection(page).getByText("cannot take private messages", { exact: false }),
  ).toBeVisible();
  await openChat(old.page);
  await say(old.page, "The room still works.");
  await expect(chatLog(page)).toContainText("The room still works.");
  await old.close();
});

test("the box pinned on the board has the same conversations", async ({ page, browser }) => {
  const live = relay();
  await openBoard(page, "e2e", { live: live.join });
  const bea = await colleagueOf(page, browser, live, { name: "Bea" });
  await openChat(page);
  await messagePrivately(page, "Bea").click();
  await say(page, "In the panel and on the board.");
  await inspector(page).getByRole("button", { name: "Pin the chat to the board" }).click();
  const pinned = page.locator('.embed-frame [data-panel="chat"]');
  await expect(pinned.getByRole("tab", { name: "Bea" })).toHaveAttribute("aria-selected", "true");
  await expect(pinned.getByRole("log")).toContainText("In the panel and on the board.");

  // Shown to an audience, the box is the room's: nothing private, not even with whom.
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+Alt+KeyP");
  await expect(page.locator(".draw-header")).toHaveCount(0);
  await expect(pinned).toHaveCount(1);
  await expect(pinned.getByRole("tab")).toHaveCount(0);
  await expect(pinned).not.toContainText("In the panel and on the board.");
  await bea.close();
});

test("the conversations are walked with the arrow keys", async ({ page, browser }) => {
  const live = relay();
  await openBoard(page, "e2e", { live: live.join });
  const bea = await colleagueOf(page, browser, live, { name: "Bea" });
  await openChat(page);
  await messagePrivately(page, "Bea").click();
  await talk(page, "Bea").focus();
  await page.keyboard.press("ArrowLeft");
  await expect(talk(page, "Everyone")).toBeFocused();
  await expect(talk(page, "Everyone")).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("End");
  await expect(talk(page, "Bea")).toHaveAttribute("aria-selected", "true");
  await bea.close();
});

test("what is begun to one person stays in that person's box", async ({ page, browser }) => {
  const live = relay();
  await openBoard(page, "e2e", { live: live.join });
  const bea = await colleagueOf(page, browser, live, { name: "Bea" });
  await openChat(page);
  await messagePrivately(page, "Bea").click();
  await chatBox(page).fill("Between us");
  await talk(page, "Everyone").click();
  await expect(chatBox(page), "nor sent to everyone by an Enter").toHaveValue("");
  // Bea writes to the room meanwhile, and nothing turns the page under her.
  await openChat(bea.page);
  await say(bea.page, "Hello all");
  await expect(chatLog(page)).toContainText("Hello all");
  await talk(page, "Bea").click();
  await expect(chatBox(page)).toHaveValue("Between us");
  await bea.close();
});

test("she leaves mid-sentence: the keys stay in the box and are no shortcuts", async ({
  page,
  browser,
}) => {
  const live = relay();
  await openBoard(page, "e2e", { live: live.join });
  const bea = await colleagueOf(page, browser, live, { name: "Bea" });
  await openChat(page);
  await messagePrivately(page, "Bea").click();
  await chatBox(page).fill("I was going to");
  await bea.close();
  await expect(chatSection(page).getByText("Bea has left.", { exact: false })).toBeVisible();
  await expect(chatBox(page)).toBeFocused();
  const tool = () => page.locator('.draw-chrome [aria-pressed="true"]').allTextContents();
  const before = await tool();
  await page.keyboard.type("rado");
  await page.keyboard.press("Enter");
  expect(await tool()).toEqual(before);
  await expect(chatBox(page)).toHaveValue("I was going to");
  await expect(chatLog(page)).toHaveCount(0);
});

test("from the people in the Share dialog, and from a name in the chat", async ({
  page,
  browser,
}) => {
  const live = relay();
  await openBoard(page, "e2e", { live: live.join });
  const bea = await colleagueOf(page, browser, live, { name: "Bea" });
  await openChat(bea.page);
  await say(bea.page, "Hello all");
  await page.route("**/v1/share", (route) =>
    route.fulfill({ json: { lan: [], public: null, tunnel: { state: "off" }, canManage: true } }),
  );
  await page
    .locator(".draw-header")
    .getByRole("button", { name: /^Share/ })
    .click();
  // By its name: the panel beside the board is a dialog too.
  const share = page.getByRole("dialog", { name: "Live Collaboration" });
  await share.getByRole("button", { name: "Message Bea privately" }).click();
  await expect(share).toHaveCount(0);
  await expect(talk(page, "Bea")).toHaveAttribute("aria-selected", "true");
  await expect(chatBox(page)).toBeFocused();

  await talk(page, "Everyone").click();
  await chatLog(page).getByRole("button", { name: "Bea: message privately" }).click();
  await expect(talk(page, "Bea")).toHaveAttribute("aria-selected", "true");
  await expect(chatBox(page)).toBeFocused();
  await bea.close();
});

test("a key announced for somebody whose page has none is said, and nothing can be written to it", async ({
  page,
}) => {
  const live = relay();
  await openBoard(page, "e2e", { live: live.join });
  const eve = await memberOf(page, live, { id: "user_eve", name: "Eve" });
  const dan = { id: "user_dan", name: "Dan" };
  await eve.announce(eve.publicKey, dan);
  await openChat(page);
  await expect(messagePrivately(page, "Dan")).toBeEnabled();
  // And Dan's own page, which has no key, says so.
  await eve.announce(null, dan);
  await expect(messagePrivately(page, "Dan")).toBeDisabled();
  await expect(
    chatSection(page).getByText("Somebody may be speaking for Dan", { exact: false }),
  ).toBeVisible();
  await expect(messagePrivately(page, "Eve"), "it is about Dan alone").toBeEnabled();
});

test("another key announced during a show is still said after it", async ({ page }) => {
  const live = relay();
  await openBoard(page, "e2e", { live: live.join });
  const eve = await memberOf(page, live, { id: "user_eve", name: "Eve" });
  const bea = { id: "user_bea", name: "Bea" };
  const cam = { id: "user_cam", name: "Cam" };
  const [first, second, third] = await Promise.all(
    [0, 1, 2].map(async () => (await makePageKeys())!.publicKey),
  );
  await eve.announce(first!, bea);
  await eve.announce(second!, cam);
  await openChat(page);
  await messagePrivately(page, "Bea").click();
  await say(page, "Between us");
  await talk(page, "Everyone").click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+Alt+KeyP");
  await expect(page.locator(".draw-header")).toHaveCount(0);
  await eve.announce(third!, bea);
  await eve.announce(third!, cam);
  await page.waitForTimeout(500);
  await expect(page.getByText("another key", { exact: false }), "over the show").toHaveCount(0);

  await page.keyboard.press("Escape");
  await expect(page.locator(".draw-header")).toHaveCount(1);
  if ((await chatSection(page).count()) === 0) await openChat(page);
  // Bea has a tab, which says it; Cam has none yet, and it is said by the names.
  await expect(talk(page, "Bea")).toHaveAccessibleName("Bea, doubt about the key");
  await expect(
    chatSection(page).getByText("another key for Cam", { exact: false }),
  ).toBeVisible();
});

test("somebody called otherwise in the middle of a conversation is said to be", async ({
  page,
}) => {
  const live = relay();
  await openBoard(page, "e2e", { live: live.join });
  const eve = await memberOf(page, live, { id: "user_eve", name: "Eve" });
  const { publicKey } = (await makePageKeys())!;
  await eve.announce(publicKey, { id: "user_ann", name: "Ann" });
  await openChat(page);
  await messagePrivately(page, "Ann").click();
  await expect(chatSection(page).getByText("is now called", { exact: false })).toHaveCount(0);
  await eve.announce(publicKey, { id: "user_ann", name: "Mum" });
  await expect(talk(page, "Mum")).toBeVisible();
  await expect(chatSection(page).getByText("Ann is now called Mum", { exact: false })).toBeVisible();
});

test("in a full room it is said how many can be written to", async ({ page }) => {
  const live = relay();
  await openBoard(page, "e2e", { live: live.join });
  const eve = await memberOf(page, live, { id: "user_eve", name: "Eve" });
  await openChat(page);
  const label = chatSection(page).getByRole("group", { name: "Write privately to" });
  await expect(label).toContainText("Write privately to");
  await expect(label).not.toContainText("one of");
  for (let i = 0; i < 11; i += 1) {
    await eve.announce(eve.publicKey, { id: `user_p${i}`, name: `Person ${i}` });
  }
  await expect(label).toContainText("Write privately to one of 12");
});
