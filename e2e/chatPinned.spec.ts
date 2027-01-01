import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { relay } from "./board.ts";
import {
  chatBox,
  chatSection,
  colleagueOf,
  memberOf,
  newPublicKey,
  openBoard,
  openChat,
  pinChat,
  pinnedChat,
  pinnedFrame,
  say,
  sizePinned,
} from "./chatRoom.ts";

/**
 * The chat pinned on the board (`docs/reference/chat.md` › "How the pinned box lays itself
 * out"): what is in it fits the box, whatever its size, and a box that is out of sight neither
 * takes the keys nor rolls the app.
 */

/** Whether the middle of `part` is `part` to a press, and inside the box. */
const pressable = (part: Locator): Promise<boolean> =>
  part.evaluate((node) => {
    const { left, right, top, bottom } = node.getBoundingClientRect();
    const box = node.closest(".embed-frame")!.getBoundingClientRect();
    const inside =
      left >= box.left - 1 &&
      right <= box.right + 1 &&
      top >= box.top - 1 &&
      bottom <= box.bottom + 1;
    const on = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
    return inside && on !== null && (node === on || node.contains(on));
  });

/** The parts of the box that roll sideways, or are cut: there are to be none. */
const cut = (page: Page): Promise<string[]> =>
  pinnedChat(page).evaluate((box) =>
    [box, ...box.querySelectorAll("*")]
      .filter((node) => {
        // A long name ends in an ellipsis, on purpose; the log rolls up and down.
        if (node.closest("select, .name, .receipt, .sr-only")) return false;
        const style = getComputedStyle(node);
        if (node.clientWidth === 0 || style.display === "inline") return false;
        const rolls = /auto|scroll/.test(style.overflowY);
        return (
          node.scrollWidth > node.clientWidth + 1 ||
          (!rolls && style.overflowY !== "visible" && node.scrollHeight > node.clientHeight + 1)
        );
      })
      .map((node) => `${node.tagName}.${node.getAttribute("class") ?? ""}`),
  );

/** Hands the box the pointer, as a person does: a click in its middle. */
async function enter(page: Page): Promise<void> {
  const box = (await pinnedFrame(page).boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(pinnedFrame(page)).toHaveClass(/active/);
}

/** Chooses the conversation called `name`, by the row of tabs or by the menu. */
async function choose(page: Page, name: string): Promise<"tabs" | "menu"> {
  const tab = pinnedChat(page).getByRole("tab", { name: new RegExp(`^${name}`) });
  if (await tab.isVisible()) {
    expect((await tab.boundingBox())!.height, "the tab is squashed").toBeGreaterThanOrEqual(24);
    expect(await pressable(tab), "a press on the tab does not reach it").toBe(true);
    await tab.click();
    return "tabs";
  }
  const menu = pinnedChat(page).getByRole("combobox", { name: "Conversations" });
  expect((await menu.boundingBox())!.height, "the menu is squashed").toBeGreaterThanOrEqual(24);
  expect(await pressable(menu), "a press on the menu does not reach it").toBe(true);
  const option = menu.locator("option", { hasText: name }).first();
  await menu.selectOption((await option.getAttribute("value"))!);
  return "menu";
}

const SIZES = [
  // One unit: as far as the engine lets a box without words be made smaller
  // (`engine/…/src/engine/pointer_move.rs`, `element.unit()`). Looked at from near.
  { name: "the least the engine allows", width: 1, height: 1, zoom: 400, how: "menu" },
  { name: "the least laid out at its own size", width: 180, height: 200, zoom: 1, how: "menu" },
  { name: "the size it is pinned at", width: 320, height: 380, zoom: 1, how: "tabs" },
  { name: "a large one", width: 900, height: 640, zoom: 1, how: "tabs" },
] as const;

for (const { name, width, height, zoom, how } of SIZES) {
  test(`${name}, ${width} by ${height}: a conversation is chosen, read, and written in`, async ({
    page,
    browser,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const live = relay();
    await openBoard(page, "e2e", { live: live.join });
    const bea = await colleagueOf(page, browser, live, { name: "Bea" });
    await openChat(page);
    for (let at = 1; at <= 12; at += 1) await say(page, `To everyone, number ${at}`);
    await chatSection(page).getByRole("button", { name: "Message Bea privately" }).click();
    for (let at = 1; at <= 8; at += 1) await say(page, `Between us, number ${at}`);
    await pinChat(page);
    await page.keyboard.press("Escape");
    await sizePinned(page, { width, height, zoom });
    await enter(page);

    const box = pinnedChat(page);
    const write = box.getByLabel("Write a message");
    const send = box.getByRole("button", { name: "Send message" });
    const last = box.getByRole("log").getByRole("listitem").last();
    for (const [to, words] of [
      ["Everyone", "To everyone, number 12"],
      ["Bea", "Between us, number 8"],
    ] as const) {
      expect(await choose(page, to)).toBe(how);
      await expect(last).toContainText(words);
      await expect.poll(() => pressable(last.locator(".text")), "the last message").toBe(true);
      expect(await pressable(write), "the box she writes in").toBe(true);
      expect(await pressable(send), "Send").toBe(true);
      expect((await write.boundingBox())!.height).toBeGreaterThanOrEqual(28);
      expect((await send.boundingBox())!.height).toBeGreaterThanOrEqual(28);
      expect(await cut(page)).toEqual([]);
    }
    await write.click();
    await page.keyboard.type("Written here");
    await send.click();
    await expect(last).toContainText("Written here");
    await expect.poll(() => pressable(last.locator(".text"))).toBe(true);
    const size = await last
      .locator(".text")
      .evaluate((node) => parseFloat(getComputedStyle(node).fontSize));
    expect(size).toBeGreaterThanOrEqual(12);
    expect(size).toBeLessThanOrEqual(16);
    await bea.close();
  });
}

test("with somebody more to write to, the box still offers her, at every size", async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const live = relay();
  await openBoard(page, "e2e", { live: live.join });
  const bea = await colleagueOf(page, browser, live, { name: "Bea" });
  await openChat(page);
  await pinChat(page);
  const box = pinnedChat(page);
  for (const size of [
    { width: 180, height: 200 },
    { width: 320, height: 380 },
  ]) {
    await sizePinned(page, size);
    const offer = box.getByRole("combobox").filter({ visible: true });
    await expect(offer).toHaveCount(1);
    await expect(offer.locator("option", { hasText: "Bea" })).toBeEnabled();
    expect(await cut(page)).toEqual([]);
  }
  const offer = box.getByRole("combobox").filter({ visible: true });
  await offer.selectOption({ label: "Bea" });
  await expect(box.getByLabel("Write a message")).toBeFocused();
  await page.keyboard.type("Hello Bea");
  await page.keyboard.press("Enter");
  await expect(box.getByRole("log")).toContainText("Hello Bea");
  await bea.close();
});

test("six conversations with long names are a menu where a row would cut them", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const live = relay();
  await openBoard(page, "e2e", { live: live.join });
  const eve = await memberOf(page, live, { id: "user_eve", name: "Eve" });
  await openChat(page);
  const long = (at: number): string => `${at} ${"Maximiliane-Alexandrina ".repeat(3)}`.slice(0, 60);
  for (let at = 1; at <= 6; at += 1) {
    await eve.announce(await newPublicKey(), { id: `user_p${at}`, name: long(at) });
    const everyone = chatSection(page).getByRole("tab", { name: "Everyone" });
    if (at > 1) await everyone.click();
    await chatSection(page)
      .getByRole("button", { name: new RegExp(`^Message ${at} `) })
      .click();
    await say(page, `To number ${at}`);
  }
  await pinChat(page);
  await page.keyboard.press("Escape");
  for (const [width, height, how] of [
    [180, 200, "menu"],
    [320, 380, "menu"],
    [1000, 600, "tabs"],
  ] as const) {
    await sizePinned(page, { width, height });
    await enter(page);
    for (const at of [1, 6]) {
      expect(await choose(page, `${at} Max`)).toBe(how);
      await expect(pinnedChat(page).getByRole("log")).toContainText(`To number ${at}`);
      expect(await cut(page)).toEqual([]);
    }
  }
});

test("in the least box a doubt about a key is in sight, and the last message with it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const live = relay();
  await openBoard(page, "e2e", { live: live.join });
  const eve = await memberOf(page, live, { id: "user_eve", name: "Eve" });
  const ann = { id: "user_ann", name: "Ann" };
  await eve.announce(await newPublicKey(), ann);
  await openChat(page);
  await chatSection(page).getByRole("button", { name: "Message Ann privately" }).click();
  for (let at = 1; at <= 6; at += 1) await say(page, `Number ${at}`);
  await pinChat(page);
  await sizePinned(page, { width: 180, height: 200 });
  await eve.announce(await newPublicKey(), ann);
  await expect(pinnedChat(page).getByRole("alert")).toBeInViewport({ ratio: 1 });
  await expect(pinnedChat(page).getByRole("listitem").last().locator(".text")).toBeInViewport({
    ratio: 1,
  });
  expect(await cut(page)).toEqual([]);
});

test("made smaller, the box still shows the last message", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openBoard(page, "e2e", { live: relay().join });
  await openChat(page);
  for (let at = 1; at <= 12; at += 1) await say(page, `Number ${at}`);
  await pinChat(page);
  const last = pinnedChat(page).getByRole("listitem").last().locator(".text");
  for (const size of [
    { width: 900, height: 640 },
    { width: 320, height: 380 },
    { width: 180, height: 200 },
  ]) {
    await sizePinned(page, size);
    await expect(last).toBeInViewport({ ratio: 1 });
  }
});

test("folded, the menu is beside the count of what is unread elsewhere", async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const live = relay();
  await openBoard(page, "e2e", { live: live.join });
  const bea = await colleagueOf(page, browser, live, { name: "Bea" });
  await openChat(page);
  await chatSection(page).getByRole("button", { name: "Message Bea privately" }).click();
  await pinChat(page);
  await sizePinned(page, { width: 180, height: 200 });
  const count = pinnedChat(page).getByRole("img", { name: "1 unread in the other conversations" });
  await expect(count).toHaveCount(0);

  await openChat(bea.page);
  await say(bea.page, "To everyone");
  await expect(count).toBeInViewport({ ratio: 1 });
  expect(await cut(page)).toEqual([]);
  await enter(page);
  expect(await choose(page, "Everyone")).toBe("menu");
  await expect(pinnedChat(page).getByRole("log")).toContainText("To everyone");
  await expect(count).toHaveCount(0);
  await bea.close();
});

test("folded, the menu says which of two with one name has left", async ({ page, browser }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const live = relay();
  await openBoard(page, "e2e", { live: live.join });
  const bea = await colleagueOf(page, browser, live, { name: "Bea" });
  await openChat(page);
  await chatSection(page).getByRole("button", { name: "Message Bea privately" }).click();
  await pinChat(page);
  await sizePinned(page, { width: 180, height: 200 });
  await bea.close();
  const again = await colleagueOf(page, browser, live, { name: "Bea" });
  const menu = pinnedChat(page).getByRole("combobox", { name: "Conversations" });
  await expect(menu).toBeVisible();
  await expect(menu.locator("option")).toHaveText(["Everyone", "Bea, has left", "Bea"]);
  await again.close();
});

/** Everything the canvas is in that has been rolled. */
const rolled = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const out: string[] = [];
    for (let at: Element | null = document.querySelector("canvas"); at; at = at.parentElement) {
      if (at.scrollTop !== 0 || at.scrollLeft !== 0) {
        out.push(
          `${at.tagName}.${at.getAttribute("class") ?? ""} ${at.scrollLeft},${at.scrollTop}`,
        );
      }
    }
    return out;
  });

for (const how of ["Tab", "focus() on its field", "focus() on its edge in sight"] as const) {
  test(`pinned and out of sight, ${how} rolls nothing of the app`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openBoard(page, "e2e", { live: relay().join });
    await openChat(page);
    await pinChat(page);
    await chatBox(page).focus();
    await page.keyboard.press("Escape");
    const bar = page.locator(".draw-header");
    const before = await bar.boundingBox();
    const edge = how === "focus() on its edge in sight";
    // Down and to the right, past the edge of the view; or so that its head alone is in it.
    await page.evaluate(
      ([dx, dy]) => window.__drawEngine!.panBy(dx!, dy!),
      edge ? [0, 600] : [1_600, 1_200],
    );
    await expect
      .poll(async () => (await pinnedFrame(page).boundingBox())!.y)
      .toBeGreaterThan(edge ? 800 : 900);

    const field = pinnedChat(page).locator("textarea");
    if (how === "Tab") {
      await page.getByRole("application").focus();
      for (let at = 0; at < 60; at += 1) {
        await page.keyboard.press("Tab");
        expect(
          await pinnedChat(page).evaluate((box) => box.contains(document.activeElement)),
          `in the box, ${at + 1} on`,
        ).toBe(false);
      }
    } else await field.evaluate((node: HTMLElement) => node.focus());

    await page.waitForTimeout(200);
    expect(await rolled(page)).toEqual([]);
    expect(await bar.boundingBox()).toEqual(before);
    const camera = await page.evaluate(() => window.__drawEngine!.camera.y);
    await page.mouse.move(900, 500);
    await page.mouse.wheel(0, 120);
    await expect.poll(() => page.evaluate(() => window.__drawEngine!.camera.y)).not.toBe(camera);
    if (edge) return;

    // Back in view it takes the keys as before.
    await page.evaluate(() => window.__drawEngine!.panBy(-1_600, -1_100));
    await expect(field).toBeInViewport();
    await field.evaluate((node: HTMLElement) => node.focus());
    await expect(field).toBeFocused();
  });
}

test("a box that leaves the view under her hand keeps the keys until she leaves it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openBoard(page, "e2e", { live: relay().join });
  await openChat(page);
  await pinChat(page);
  const field = pinnedChat(page).locator("textarea");
  await field.focus();
  await page.keyboard.type("half a");
  await page.evaluate(() => window.__drawEngine!.panBy(1_600, 1_200));
  await expect(pinnedFrame(page)).not.toBeInViewport();
  await page.keyboard.type(" sentence");
  await expect(field, "the rest of it went to the board, as shortcuts").toHaveValue(
    "half a sentence",
  );
  expect(await rolled(page)).toEqual([]);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("application")).toBeFocused();
});

test("her window goes behind another as she writes in a box out of sight: the keys are still its", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openBoard(page, "e2e", { live: relay().join });
  await openChat(page);
  await pinChat(page);
  const field = pinnedChat(page).locator("textarea");
  await field.focus();
  await page.keyboard.type("half a");
  await page.evaluate(() => window.__drawEngine!.panBy(1_600, 1_200));
  await expect(pinnedFrame(page)).not.toBeInViewport();
  // Playwright's pages never lose the focus. What a browser says when its window does: the
  // element has lost it, though it is still the document's active one.
  await field.evaluate((node) => {
    node.dispatchEvent(new FocusEvent("blur"));
    node.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  });
  await page.waitForTimeout(200);
  await expect(field).toBeFocused();
  await page.keyboard.type(" sentence");
  await expect(field, "the rest of it went to the board").toHaveValue("half a sentence");

  // Left for good, it is out of reach again.
  await page.getByRole("application").focus();
  await expect(pinnedFrame(page)).toHaveAttribute("inert");
});
