import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { relay } from "./board.ts";
import {
  chatBox,
  chatButton,
  chatSection,
  colleagueOf,
  openBoard,
  openChat,
  pinChat,
  pinnedChat,
  pinnedFrame,
  say,
  sizePinned,
} from "./chatRoom.ts";

/** What of the chat is in sight in the panel, and large enough to press. */

test("opened by its button, what the chat says under the box is whole in the panel", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openBoard(page, "e2e", { live: relay().join });
  await openChat(page);
  const kept = chatSection(page).getByText("Nothing here is kept.", { exact: false });
  await expect(kept).toBeInViewport({ ratio: 1 });
  for (let at = 1; at <= 12; at += 1) await say(page, `Number ${at}`);
  await expect(kept).toBeInViewport({ ratio: 1 });
});

for (const [width, height] of [
  [1440, 900],
  [1280, 800],
  [1024, 600],
] as const) {
  test(`opened by its button at ${width} by ${height}, "Pin the chat to the board" is whole in the panel`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openBoard(page, "e2e", { live: relay().join });
    await openChat(page);
    const pin = chatSection(page).getByRole("button", { name: "Pin the chat to the board" });
    await expect(pin).toBeInViewport({ ratio: 1 });
    for (let at = 1; at <= 12; at += 1) await say(page, `Number ${at}`);
    await expect(pin).toBeInViewport({ ratio: 1 });
    await expect(chatBox(page), "the box gave its place to the button").toBeInViewport({
      ratio: 1,
    });
  });
}

/** The parts of the box she writes in that a press does not reach, and what it reaches. */
const covered = (page: Page): Promise<string[]> =>
  chatBox(page).evaluate((box) => {
    const { left, top, width, height } = box.getBoundingClientRect();
    const out: string[] = [];
    for (const x of [0.02, 0.25, 0.5, 0.75, 0.98])
      for (const y of [0.05, 0.5, 0.95]) {
        const on = document.elementFromPoint(left + width * x, top + height * y);
        if (on !== box) out.push(`${x},${y}: ${on?.tagName}.${on?.getAttribute("class") ?? ""}`);
      }
    return out;
  });

for (const [width, height] of [
  [700, 1250],
  [820, 1300],
  [700, 700],
  [600, 900],
  [1024, 600],
  [1440, 900],
] as const) {
  test(`in a window of ${width} by ${height} nothing of the board's lies on the box`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openBoard(page, "e2e", { live: relay().join });
    await openChat(page);
    // The box goes down the panel as what is said grows, and is rolled up from its edge.
    for (let at = 1; at <= 14; at += 1) {
      await say(page, `Number ${at}`);
      // Polled: the panel rolls after what was said has been laid out.
      await expect.poll(() => covered(page), { message: `after ${at}` }).toEqual([]);
    }
  });
}

test.describe("under a finger", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test("the chat's buttons are as tall as the app's others", async ({ page, browser }) => {
    const live = relay();
    await openBoard(page, "e2e", { live: live.join });
    const bea = await colleagueOf(page, browser, live, { name: "Bea" });
    await openChat(page);
    await openChat(bea.page);
    await say(bea.page, "Hello");
    const section = chatSection(page);
    const tall = async (name: string | RegExp): Promise<number> =>
      (await section.getByRole("button", { name }).boundingBox())!.height;
    expect(await tall("Send message")).toBeGreaterThanOrEqual(40);
    expect(await tall("Pin the chat to the board")).toBeGreaterThanOrEqual(40);
    expect(await tall("Message Bea privately")).toBeGreaterThanOrEqual(40);
    const name = section.getByRole("button", { name: "Bea: message privately" });
    expect((await name.boundingBox())!.height).toBeGreaterThanOrEqual(36);
    await name.click();
    const check = section.getByText("Is it really Bea?");
    expect((await check.boundingBox())!.height).toBeGreaterThanOrEqual(40);
    for (const tab of await section.getByRole("tab").all())
      expect((await tab.boundingBox())!.height).toBeGreaterThanOrEqual(40);
    await expect(section.getByRole("tab")).toHaveCount(2);
    await bea.close();
  });

  test("once the chat is pinned to the board, the sheet is out of its way", async ({ page }) => {
    await openBoard(page, "e2e", { live: relay().join });
    // By the keys, and so the button would have them back when the sheet goes.
    await chatButton(page).focus();
    await page.keyboard.press("Enter");
    await expect(chatBox(page)).toBeFocused();
    await pinChat(page);
    await expect(chatSection(page), "the sheet lies over the box").toHaveCount(0);
    const box = (await pinnedFrame(page).boundingBox())!;
    const on = await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.closest(".canvas-host") !== null,
      { x: box.x + box.width / 2, y: box.y + box.height / 2 },
    );
    expect(on, "something lies over the box").toBe(true);
    // And the keys are the board's, as after anything put on it from the panel.
    await expect(page.getByRole("application")).toBeFocused();
  });

  test("and so are the menus and the tabs of the box on the board", async ({ page, browser }) => {
    const live = relay();
    await openBoard(page, "e2e", { live: live.join });
    const bea = await colleagueOf(page, browser, live, { name: "Bea" });
    await openChat(page);
    await pinChat(page);
    const box = pinnedChat(page);
    const tall = async (role: "combobox" | "tab", name: string): Promise<number> => {
      const part = box.getByRole(role, { name });
      await expect(part).toBeVisible();
      return (await part.boundingBox())!.height;
    };
    await sizePinned(page, { width: 180, height: 200 });
    expect(await tall("combobox", "Conversations")).toBeGreaterThanOrEqual(40);
    await sizePinned(page, { width: 320, height: 380 });
    expect(await tall("combobox", "Write privately to")).toBeGreaterThanOrEqual(40);
    await box.getByRole("combobox", { name: "Write privately to" }).selectOption({ label: "Bea" });
    expect(await tall("tab", "Bea")).toBeGreaterThanOrEqual(40);
    await bea.close();
  });
});

test("who reloads is a second Bea, and the first says that she has left", async ({
  page,
  browser,
}) => {
  const live = relay();
  await openBoard(page, "e2e", { live: live.join });
  const bea = await colleagueOf(page, browser, live, { name: "Bea" });
  await openChat(page);
  await chatSection(page).getByRole("button", { name: "Message Bea privately" }).click();
  await say(page, "Before");
  await bea.close();
  const again = await colleagueOf(page, browser, live, { name: "Bea" });
  await chatSection(page)
    .getByRole("tab", { name: /^Everyone/ })
    .click();
  await chatSection(page).getByRole("button", { name: "Message Bea privately" }).click();
  const tabs = chatSection(page).getByRole("tab");
  await expect(tabs).toHaveCount(3);
  await expect(tabs.nth(1)).toHaveText(/Bea\s+left/);
  await expect(tabs.nth(2)).toHaveText(/^\s*Bea\s*$/);
  await tabs.nth(1).click();
  await expect(chatSection(page)).toContainText("This conversation cannot go on");
  await expect(chatSection(page).getByRole("log")).toContainText("Before");
  await again.close();
});
