import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { openBoard, relay } from "./board.ts";
import {
  chatBox,
  chatButton,
  chatLog,
  chatPreview,
  chatSection,
  colleagueOf,
  memberOf,
  openChat,
  say,
} from "./chatRoom.ts";

/**
 * How far a message got, and being told of one while in another tab
 * (`docs/reference/chat.md` › "How far a message got").
 */

const receipt = (page: Page) => chatLog(page).locator(".receipt").last();

/** She goes to another tab, or comes back: Playwright's pages are all in front, always. */
async function goAway(page: Page, away: boolean): Promise<void> {
  await page.evaluate((hidden) => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => (hidden ? "hidden" : "visible"),
    });
    document.dispatchEvent(new Event("visibilitychange"));
  }, away);
}

test("received by one of two, by both, and then seen", async ({ page, browser }) => {
  const live = relay();
  await openBoard(page, "e2e", { live: live.join });
  const bea = await colleagueOf(page, browser, live, { name: "Bea" });
  const cam = await colleagueOf(page, browser, live, { name: "Cam" });
  await openChat(page);
  await say(page, "Is the logo right?");
  await expect(receipt(page)).toContainText("Received by everyone here");
  await receipt(page).focus();
  await expect(receipt(page).locator(".detail")).toHaveCSS("opacity", "1");
  await expect(receipt(page)).toContainText("Received by Bea and Cam.");
  await expect(receipt(page), "nothing of the line shows round it").toHaveCSS(
    "color",
    "rgba(0, 0, 0, 0)",
  );

  await openChat(bea.page);
  await expect(receipt(page)).toContainText("Seen by Bea");
  await openChat(cam.page);
  await expect(receipt(page)).toContainText("Seen by everyone here");

  // The next one has the line, and this one keeps a mark that says as much.
  await say(page, "And the title?");
  await expect(chatLog(page).locator(".receipt.mark")).toHaveCount(1);
  await expect(chatLog(page).locator(".receipt.mark")).toHaveAccessibleName(
    "Seen by everyone here. Seen by Bea and Cam.",
  );
  await expect(chatLog(bea.page).locator(".receipt"), "only under one's own").toHaveCount(0);
  await cam.close();
  await bea.close();
});

test("who has it is all in sight, though there are several to name", async ({ page }) => {
  const live = relay();
  await openBoard(page, "e2e", { live: live.join });
  const eve = await memberOf(page, live, { id: "user_eve", name: "Eve" });
  for (const name of ["Alexandra", "Bartholomew"]) {
    await eve.announce(eve.publicKey, { id: `user_${name}`, name });
  }
  await openChat(page);
  await say(page, "Hello");
  await receipt(page).focus();
  const detail = receipt(page).locator(".detail");
  await expect(detail).toContainText("No word from Eve, Alexandra, and Bartholomew yet.");
  await expect(detail).toBeInViewport({ ratio: 1 });
});

test("she keeps to herself what she has seen, and it is remembered", async ({ page, browser }) => {
  const live = relay();
  await openBoard(page, "e2e", { live: live.join });
  const bea = await colleagueOf(page, browser, live, { name: "Bea" });
  await openChat(bea.page);
  const tell = chatSection(bea.page).getByRole("switch", { name: "Tell others when I have seen" });
  await expect(tell).toBeChecked();
  await tell.click();
  await expect(tell).not.toBeChecked();
  await openChat(page);
  await say(page, "Seen, and not said");
  await expect(chatLog(bea.page)).toContainText("Seen, and not said");
  await expect(receipt(page)).toContainText("Received by everyone here");
  await page.waitForTimeout(1_500);
  await expect(receipt(page)).toContainText("Received by everyone here");
  await bea.page.reload();
  await openChat(bea.page);
  await expect(tell).not.toBeChecked();
  await bea.close();
});

test("in private: sent, received, seen — and nobody else is told", async ({ page, browser }) => {
  const live = relay();
  await openBoard(page, "e2e", { live: live.join });
  const bea = await colleagueOf(page, browser, live, { name: "Bea" });
  await openChat(page);
  await chatSection(page).getByRole("button", { name: "Message Bea privately" }).click();
  await say(page, "Between us");
  await expect(receipt(page)).toHaveText("Received");
  await chatPreview(bea.page).click();
  await expect(receipt(page)).toHaveText("Seen");
  await bea.close();
});

test("a message written with the link down says that it waits, then goes", async ({
  page,
  browser,
}) => {
  const live = relay();
  // Her link is held shut until the spec opens it.
  let open = false;
  await openBoard(page, "e2e", {
    live: (route) => {
      if (open) live.join(route);
      else void route.close();
    },
  });
  await openChat(page);
  await say(page, "Written before the link");
  await expect(receipt(page)).toContainText("Waiting for the link…");
  const hash = new URL(page.url()).hash;
  expect(hash).not.toBe("");
  const bea = await colleagueOf(page, browser, live, { name: "Bea" });
  await openChat(bea.page);
  open = true;
  await expect(chatLog(bea.page)).toContainText("Written before the link", { timeout: 30_000 });
  await expect(receipt(page)).toContainText("Seen by Bea");
  await bea.close();
});

test("in another tab, the title counts; back, it does not", async ({ page, browser }) => {
  const live = relay();
  await openBoard(page, "e2e", { live: live.join });
  const bea = await colleagueOf(page, browser, live, { name: "Bea" });
  await openChat(page);
  await openChat(bea.page);
  const title = await page.title();
  await goAway(page, true);
  await say(bea.page, "Are you there?");
  await say(bea.page, "Hello?");
  await expect(page).toHaveTitle(`(2) ${title}`);
  await expect(receipt(bea.page), "open in a tab nobody looks at").toContainText("Received by");
  await goAway(page, false);
  await expect(page).toHaveTitle(title);
  await expect(chatButton(page)).toHaveAccessibleName("Chat");
  await expect(receipt(bea.page)).toContainText(/^\s*Seen by/);
  await bea.close();
});

test("a notification only once she asks for it, and without the words of a private one", async ({
  page,
  browser,
}) => {
  const live = relay();
  await page.addInitScript(() => {
    const shown: { title: string; body: string }[] = [];
    let last: { onclick: (() => void) | null } | null = null;
    let permission = "default";
    let asked = 0;
    class FakeNotification {
      static get permission() {
        return permission;
      }
      static requestPermission() {
        asked += 1;
        permission = "granted";
        return Promise.resolve(permission);
      }
      onclick: (() => void) | null = null;
      constructor(title: string, options: { body: string }) {
        shown.push({ title, body: options.body });
        // eslint-disable-next-line @typescript-eslint/no-this-alias -- pressed by the spec
        last = this;
      }
      close() {}
    }
    Object.assign(window, { Notification: FakeNotification });
    Object.assign(window, { __notices: () => ({ shown, asked }) });
    Object.assign(window, { __pressNotice: () => last?.onclick?.() });
  });
  const notices = () =>
    page.evaluate(() =>
      (
        window as unknown as {
          __notices: () => { shown: { title: string; body: string }[]; asked: number };
        }
      ).__notices(),
    );
  await openBoard(page, "e2e", { live: live.join });
  const bea = await colleagueOf(page, browser, live, { name: "Bea" });
  await openChat(page);
  const notify = chatSection(page).getByRole("switch", { name: "Notify me when I am away" });
  await expect(notify).not.toBeChecked();
  expect((await notices()).asked, "asked on its own").toBe(0);
  await goAway(page, true);
  await openChat(bea.page);
  await say(bea.page, "Not announced");
  await expect(page).toHaveTitle(/^\(1\)/);
  expect((await notices()).shown).toEqual([]);

  await goAway(page, false);
  await notify.click();
  await expect(notify).toBeChecked();
  await say(bea.page, "She is looking");
  await expect(chatLog(page)).toContainText("She is looking");
  await goAway(page, true);
  await say(bea.page, "Come back please");
  await expect
    .poll(notices)
    .toEqual({ asked: 1, shown: [{ title: "Bea", body: "Come back please" }] });
  await chatSection(bea.page)
    .getByRole("button", { name: /^Message .* privately$/ })
    .click();
  await say(bea.page, "The budget is 300");
  await expect
    .poll(async () => (await notices()).shown.at(-1))
    .toEqual({ title: "Private message from Bea", body: "" });

  // Pressed, it is that conversation, and she is back in the tab.
  await goAway(page, false);
  await expect(chatLog(page), "it turned no page by itself").not.toContainText("The budget is 300");
  await page.evaluate(() => (window as unknown as { __pressNotice: () => void }).__pressNotice());
  await expect(chatLog(page)).toContainText("The budget is 300");
  await expect(chatBox(page)).toBeFocused();
  await bea.close();
});
