import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { activeTool, focusBoard, relay } from "./board.ts";
import {
  chatBox,
  chatButton,
  chatLog,
  chatSection,
  colleagueOf,
  fakeNotices,
  goAway,
  openBoard,
  openChat,
  pinChat,
  pinnedChat,
  say,
} from "./chatRoom.ts";

/**
 * Whose `Alt+C` is (`docs/reference/shortcuts.md` › "The chat: `Alt+C`"): the chat's, from the
 * board and from the chat's own boxes; the text's, in every other; nobody's under a window.
 */

/** Alt+C, and whether the page took it: a key it leaves alone is the browser's to type. */
async function altC(page: Page): Promise<boolean> {
  const taken = page.evaluate(
    () =>
      new Promise<boolean>((tell) => {
        const heard = (event: KeyboardEvent): void => {
          if (event.code !== "KeyC") return;
          removeEventListener("keydown", heard, true);
          setTimeout(() => tell(event.defaultPrevented));
        };
        addEventListener("keydown", heard, true);
      }),
  );
  // The listener is there once the page has answered something asked after it.
  await page.evaluate(() => undefined);
  await page.keyboard.press("Alt+KeyC");
  return taken;
}

test("Alt+C in the chat's box shuts the panel, types nothing, and the keys are the board's", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openBoard(page, "e2e", { live: relay().join });
  await altC(page);
  await expect(chatBox(page)).toBeFocused();
  await page.keyboard.type("half");

  expect(await altC(page), "left to the browser, which types ç on a Mac").toBe(true);
  await expect(chatSection(page)).toHaveCount(0);
  await page.keyboard.press("r");
  await expect.poll(() => activeTool(page)).toBe("rectangle");

  await altC(page);
  await expect(chatBox(page)).toBeFocused();
  await expect(chatBox(page), "the half-written message was lost").toHaveValue("half");
  await page.keyboard.type(" a word");
  await expect(chatBox(page), "the caret is not at its end").toHaveValue("half a word");
});

for (const safari of [false, true]) {
  test(`after a switch or the pin was pressed in the chat, one press of the button shuts it${safari ? ", where a pressed control is given no focus" : ""}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openBoard(page, "e2e", { live: relay().join });
    // Safari on a Mac focuses no button and no switch that is pressed: the focus goes to what
    // is around it that can have it. Playwright's WebKit on Linux does focus them.
    if (safari) {
      await page.evaluate(() =>
        window.addEventListener("mousedown", (event) => {
          const pressed = (event.target as Element).closest("button, input, label");
          if (!pressed || event.defaultPrevented) return;
          event.preventDefault();
          const around = pressed.parentElement?.closest<HTMLElement>("[tabindex]");
          if (around) around.focus({ preventScroll: true });
          else (document.activeElement as HTMLElement | null)?.blur();
        }),
      );
    }
    const section = chatSection(page);
    for (const pressed of [
      section.getByRole("switch").first(),
      section.getByText("Tell others when I have seen their messages"),
      section.getByRole("button", { name: "Pin the chat to the board" }),
    ]) {
      await openChat(page);
      await pressed.click();
      await chatButton(page).click();
      await expect(section, String(pressed)).toHaveCount(0);
    }
  });
}

test("what is half written is there when the panel is opened again, each in its conversation", async ({
  page,
  browser,
}) => {
  const live = relay();
  await openBoard(page, "e2e", { live: live.join });
  const bea = await colleagueOf(page, browser, live, { name: "Bea" });
  await openChat(page);
  await page.keyboard.type("to all");
  await chatSection(page).getByRole("button", { name: "Message Bea privately" }).click();
  await expect(chatBox(page)).toBeFocused();
  await expect(chatBox(page)).toHaveValue("");
  await page.keyboard.type("to Bea");
  await chatButton(page).click();
  await expect(chatSection(page)).toHaveCount(0);

  await openChat(page);
  await expect(chatBox(page)).toHaveValue("to Bea");
  await chatSection(page)
    .getByRole("tab", { name: /^Everyone/ })
    .click();
  await expect(chatBox(page)).toHaveValue("to all");
  await chatBox(page).press("Enter");
  await expect(chatLog(page)).toContainText("to all");
  // Sent, it is not there a second time.
  await chatButton(page).click();
  await openChat(page);
  await expect(chatBox(page)).toHaveValue("");
  await bea.close();
});

test("the ç of a Mac's Option+C is not left in the message", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "the key is made through Chromium's own session");
  await openBoard(page, "e2e", { live: relay().join });
  const session = await page.context().newCDPSession(page);
  const key = { key: "ç", code: "KeyC", modifiers: 1, windowsVirtualKeyCode: 67 };
  const option = async (repeats = 0): Promise<void> => {
    for (let at = 0; at <= repeats; at += 1) {
      const held = { ...key, autoRepeat: at > 0 };
      await session.send("Input.dispatchKeyEvent", { type: "keyDown", text: "ç", ...held });
      if (at === 0) await page.waitForTimeout(200);
    }
    await session.send("Input.dispatchKeyEvent", { type: "keyUp", ...key });
  };
  // Held a moment too long it opens the chat once, and writes nothing in it.
  await option(3);
  await expect(chatBox(page)).toBeFocused();
  await expect(chatBox(page)).toHaveValue("");
  await pinChat(page);
  const written = pinnedChat(page).locator("textarea");
  await written.focus();
  await page.keyboard.type("a");
  await option();
  await expect(written).toHaveValue("a");

  // And where it is a letter it stays one.
  await page.getByTitle("Click to rename").click();
  const title = page.getByLabel("Edit board title");
  await title.fill("gar");
  await option();
  await expect(title).toHaveValue("garç");
});

test("in the chat's box on the board Alt+C goes to the panel's, and from there shuts it", async ({
  page,
}) => {
  await openBoard(page, "e2e", { live: relay().join });
  await openChat(page);
  await pinChat(page);
  await chatBox(page).focus();
  await chatButton(page).click();
  await expect(chatSection(page)).toHaveCount(0);

  await pinnedChat(page).locator("textarea").focus();
  expect(await altC(page), "left to the browser").toBe(true);
  await expect(chatBox(page)).toBeFocused();
  await altC(page);
  await expect(chatSection(page)).toHaveCount(0);
});

for (const [where, go] of [
  [
    "the drawing's title",
    async (page: Page) => {
      await page.getByTitle("Click to rename").click();
      return page.getByLabel("Edit board title");
    },
  ],
  [
    "a text on the board",
    async (page: Page) => {
      await page.keyboard.press("t");
      await page.mouse.click(700, 400);
      return page.locator(".draw-chrome textarea").last();
    },
  ],
  [
    "the list of commands",
    async (page: Page) => {
      await page.keyboard.press("Control+/");
      return page.getByRole("dialog").locator("input").first();
    },
  ],
  [
    "the filter of the shortcuts",
    async (page: Page) => {
      await page.keyboard.press("?");
      const filter = page.getByLabel("Filter shortcuts");
      await filter.focus();
      return filter;
    },
  ],
] as const) {
  test(`in ${where} Alt+C is the text's`, async ({ page }) => {
    await focusBoard(await openBoard(page, "e2e", { live: relay().join }));
    const text = await go(page);
    await expect(text).toBeFocused();
    expect(await altC(page), "taken from a text").toBe(false);
    await page.waitForTimeout(300);
    await expect(text).toBeFocused();
    await expect(chatSection(page)).toHaveCount(0);
  });
}

/** A window over the board, with the keyboard on nothing: a press on its backdrop leaves it so. */
async function windowWithNoKeys(page: Page): Promise<void> {
  await page.getByRole("application").focus();
  await page.keyboard.press("?");
  await expect(shortcuts(page)).toBeVisible();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
}
const shortcuts = (page: Page) => page.getByRole("dialog", { name: "Keyboard Shortcuts" });
const shut = (page: Page) => page.getByRole("button", { name: "Close dialog" }).click();

test("under a window Alt+C does nothing, wherever the keyboard is", async ({ page }) => {
  await openBoard(page, "e2e", { live: relay().join });
  await windowWithNoKeys(page);
  await page.keyboard.press("Alt+KeyC");
  await page.waitForTimeout(400);
  await expect(chatSection(page), "opened behind the window").toHaveCount(0);

  await shut(page);
  await page.keyboard.press("Alt+KeyC");
  await expect(chatBox(page)).toBeFocused();
});

test("a notification pressed under a window waits for the window to be shut", async ({
  page,
  browser,
}) => {
  const live = relay();
  const notices = await fakeNotices(page);
  await openBoard(page, "e2e", { live: live.join });
  const bea = await colleagueOf(page, browser, live, { name: "Bea" });
  await openChat(page);
  await chatSection(page).getByRole("switch", { name: "Notify me when I am away" }).click();
  await chatButton(page).click();
  if (await chatSection(page).count()) await chatButton(page).click();
  await expect(chatSection(page)).toHaveCount(0);

  await windowWithNoKeys(page);
  await goAway(page, true);
  await openChat(bea.page);
  await chatSection(bea.page)
    .getByRole("button", { name: /^Message .* privately$/ })
    .click();
  await say(bea.page, "Come and look");
  await expect.poll(async () => (await notices.read()).shown.length).toBe(1);
  await goAway(page, false);
  await notices.press();
  await page.waitForTimeout(400);
  await expect(chatSection(page), "opened behind the window").toHaveCount(0);
  await expect(chatButton(page)).toHaveAccessibleName("Chat, 1 unread message");

  await shut(page);
  await expect(chatBox(page)).toBeFocused();
  await expect(chatLog(page)).toContainText("Come and look");
  await expect(chatButton(page)).toHaveAccessibleName("Chat");
  await bea.close();
});

test("a notification pressed during a show waits for its end", async ({ page, browser }) => {
  const live = relay();
  const notices = await fakeNotices(page);
  await openBoard(page, "e2e", { live: live.join });
  const bea = await colleagueOf(page, browser, live, { name: "Bea" });
  await openChat(page);
  await chatSection(page).getByRole("switch", { name: "Notify me when I am away" }).click();
  await chatBox(page).focus();
  await chatButton(page).click();
  await expect(chatSection(page)).toHaveCount(0);
  await goAway(page, true);
  await openChat(bea.page);
  // Private: a show has only the room's conversation, so it could not be opened there.
  await chatSection(bea.page)
    .getByRole("button", { name: /^Message .* privately$/ })
    .click();
  await say(bea.page, "Come and look");
  await expect.poll(async () => (await notices.read()).shown.length).toBe(1);
  await goAway(page, false);

  await page.getByRole("application").focus();
  await page.keyboard.press("Control+Alt+KeyP");
  await expect(page.locator(".draw-header")).toHaveCount(0);
  await notices.press();
  await page.waitForTimeout(400);
  await expect(chatSection(page)).toHaveCount(0);

  await page.keyboard.press("Escape");
  await expect(chatBox(page)).toBeFocused();
  await expect(chatLog(page)).toContainText("Come and look");
  await expect(chatButton(page)).toHaveAccessibleName("Chat");
  await bea.close();
});

test("during a show Alt+C does nothing, and after it all is as the show found it", async ({
  page,
}) => {
  await openBoard(page, "e2e", { live: relay().join });
  await page.keyboard.press("Alt+KeyZ");
  const zen = page.getByRole("button", { name: "Exit zen mode" });
  await expect(zen).toBeVisible();
  await page.keyboard.press("Control+Alt+KeyP");
  await expect(zen).toHaveCount(0);
  // The show hears the keys of the board itself: this one is pressed with the focus on nothing.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("Alt+KeyC");
  await page.waitForTimeout(300);
  await page.getByRole("application").focus();
  await page.keyboard.press("Escape");
  // The panel is put back by the show's end whatever was done to it; zen mode is not, and the
  // chat asked for would have ended it.
  await expect(zen).toBeVisible();
  await expect(chatSection(page)).toHaveCount(0);
});

test("what arrives while a window lies over the chat is not seen until it is shut", async ({
  page,
  browser,
}) => {
  const live = relay();
  await openBoard(page, "e2e", { live: live.join });
  const bea = await colleagueOf(page, browser, live, { name: "Bea" });
  await openChat(page);
  await openChat(bea.page);
  const line = chatLog(bea.page).locator(".receipt").last();
  await say(bea.page, "You see this");
  await expect(line).toContainText(/^\s*Seen by/);

  await windowWithNoKeys(page);
  await say(bea.page, "And not this");
  await expect(chatButton(page)).toHaveAccessibleName("Chat, 1 unread message");
  await expect(line).toContainText("Received by");
  await bea.page.waitForTimeout(1_500);
  await expect(line, "said to be seen under the window").toContainText("Received by");

  await shut(page);
  await expect(chatButton(page)).toHaveAccessibleName("Chat");
  await expect(line).toContainText(/^\s*Seen by/);
  await bea.close();
});
