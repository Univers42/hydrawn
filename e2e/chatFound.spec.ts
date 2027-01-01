import { expect, test } from "./fixtures.ts";
import { relay } from "./board.ts";
import {
  chatBox,
  chatButton,
  chatLog,
  chatPreview,
  chatSection,
  colleagueOf,
  inspector,
  openBoard,
  openChat,
  reopen,
  say,
} from "./chatRoom.ts";
import { fillLibrary, openLibrary, tiles } from "./library.ts";

/**
 * The room's chat is found at a glance (`docs/reference/chat.md` › "Where it is"): a button
 * in the top bar with the count of what was not read, a key, and a word of each message
 * that arrives while the chat is not on screen.
 */

test("the Chat button opens the panel on the chat, the caret in the box, and shuts it", async ({
  page,
}) => {
  const live = relay();
  await openBoard(page, "e2e", { live: live.join });
  await expect(chatButton(page)).toBeVisible();
  await expect(chatButton(page)).toHaveAttribute("aria-pressed", "false");

  await openChat(page);
  await expect(chatBox(page), "the box is on the screen, not below it").toBeInViewport();
  await expect(chatButton(page)).toHaveAttribute("aria-pressed", "true");
  await expect(inspector(page), "one panel").toHaveCount(1);
  await page.keyboard.type("typed at once");
  await expect(chatBox(page)).toHaveValue("typed at once");

  await chatButton(page).click();
  await expect(chatSection(page)).toHaveCount(0);
  // The keys are the board's again: a letter takes a tool.
  await page.keyboard.press("r");
  await expect.poll(() => page.evaluate(() => window.__drawEngine!.getTool())).toBe("rectangle");
});

test("Alt+C goes to the chat from the board, whatever was folded", async ({ page }) => {
  const live = relay();
  await openBoard(page, "e2e", { live: live.join });
  await openChat(page);
  await inspector(page).getByRole("button", { name: "Chat", exact: true }).click();
  await expect(chatBox(page), "folded").toBeHidden();
  await chatButton(page).focus();
  await page.keyboard.press("Escape");

  await page.keyboard.press("Alt+KeyC");
  await expect(chatBox(page)).toBeFocused();
});

test("a message heard while the chat is not on screen is counted, and said by the button", async ({
  page,
  browser,
}) => {
  const live = relay();
  await openBoard(page, "e2e", { live: live.join });
  const bea = await colleagueOf(page, browser, live);
  await expect(chatPreview(page)).toHaveCount(0);

  // She is naming the drawing: the word of it must not take the keys from her.
  await page.getByTitle("Click to rename").click();
  const title = page.getByLabel("Edit board title");
  await expect(title).toBeFocused();
  await openChat(bea.page);
  await say(bea.page, "Is the logo on the left, or in the middle of the first scene as before?");

  await expect(chatPreview(page)).toBeVisible();
  await expect(chatPreview(page)).toContainText("Bea");
  await expect(chatPreview(page)).toContainText("Is the logo on the left");
  await expect(page.locator(".chat-preview")).toHaveAttribute("aria-live", "polite");
  await expect(title, "the focus was taken").toBeFocused();
  await expect(chatButton(page)).toHaveAccessibleName("Chat, 1 unread message");
  await expect(chatButton(page)).toContainText("1");

  // It goes by itself, and the count stays.
  await expect(chatPreview(page)).toHaveCount(0, { timeout: 12_000 });
  await expect(chatButton(page)).toHaveAccessibleName("Chat, 1 unread message");

  // A second one, pressed: the chat, read.
  await say(bea.page, "Never mind, I see it.");
  await expect(chatButton(page)).toHaveAccessibleName("Chat, 2 unread messages");
  await chatPreview(page).click();
  await expect(chatBox(page)).toBeFocused();
  await expect(chatLog(page).getByRole("listitem")).toHaveCount(2);
  await expect(chatButton(page)).toHaveAccessibleName("Chat");
  await expect(chatPreview(page)).toHaveCount(0);
  await bea.close();
});

test("a chat rolled out of the panel's sight is not being read", async ({ page, browser }) => {
  const live = relay();
  await page.setViewportSize({ width: 1280, height: 420 });
  await openBoard(page, "e2e", { live: live.join });
  const bea = await colleagueOf(page, browser, live);
  await openChat(page);
  await inspector(page).evaluate((panel) => panel.scrollTo({ top: 0 }));
  await expect(chatBox(page)).not.toBeInViewport();

  await openChat(bea.page);
  await say(bea.page, "Said below the fold.");
  await expect(chatButton(page)).toHaveAccessibleName("Chat, 1 unread message");
  await chatBox(page).scrollIntoViewIfNeeded();
  await expect(chatButton(page)).toHaveAccessibleName("Chat");
  await bea.close();
});

test("nothing is said of a message over a presentation; it is counted for after", async ({
  page,
  browser,
}) => {
  const live = relay();
  await openBoard(page, "e2e", { live: live.join });
  const bea = await colleagueOf(page, browser, live);
  await openChat(bea.page);
  await page.keyboard.press("Control+Alt+KeyP");
  await expect(page.locator(".draw-header")).toHaveCount(0);

  await say(bea.page, "Said during the show.");
  await expect(chatLog(bea.page).getByRole("listitem")).toHaveCount(1);
  await page.waitForTimeout(500);
  await expect(page.locator(".chat-preview")).toHaveCount(0);
  await expect(page.getByText("Said during the show.")).toHaveCount(0);

  await page.keyboard.press("Escape");
  await expect(chatButton(page)).toHaveAccessibleName("Chat, 1 unread message");
  await bea.close();
});

test("a message too long is said to be, and nothing of it is cut", async ({ page }) => {
  const live = relay();
  await openBoard(page, "e2e", { live: live.join });
  await openChat(page);
  const long = "é".repeat(2_100);
  await chatBox(page).fill(long);
  await expect(chatBox(page), "cut without a word").toHaveValue(long);
  await expect(
    chatSection(page).getByText("100 characters too many", { exact: false }),
  ).toBeVisible();
  await expect(chatSection(page).getByRole("button", { name: "Send message" })).toBeDisabled();
  await chatBox(page).press("Enter");
  await expect(chatBox(page), "it was sent").toHaveValue(long);
  await expect(chatLog(page)).toHaveCount(0);
});

for (const [name, size] of [
  ["a phone", { width: 390, height: 844 }],
  ["the narrowest phone", { width: 320, height: 640 }],
  ["a tablet", { width: 768, height: 1024 }],
] as const) {
  test(`on ${name} the button is in the top bar and the word covers no tool`, async ({
    page,
    browser,
  }) => {
    const live = relay();
    await page.setViewportSize(size);
    await openBoard(page, "e2e", { live: live.join });
    const bea = await colleagueOf(page, browser, live);
    const buttons = page.locator(".draw-header button:visible");
    const boxes = await buttons.evaluateAll((all) =>
      all.map((each) => {
        const { left, right } = each.getBoundingClientRect();
        return { name: each.getAttribute("aria-label") ?? each.textContent, left, right };
      }),
    );
    boxes.sort((a, b) => a.left - b.left);
    expect(boxes.map((each) => each.name)).toContain("Chat");
    expect(boxes.at(-1)!.right, "the row runs off the screen").toBeLessThanOrEqual(size.width);
    for (const [i, each] of boxes.slice(1).entries()) {
      expect(each.left, `${boxes[i]!.name} is under ${each.name}`).toBeGreaterThanOrEqual(
        boxes[i]!.right - 0.5,
      );
    }

    await openChat(bea.page);
    await say(bea.page, "A word for someone on a small screen, long enough to need cutting short.");
    await expect(chatPreview(page)).toBeVisible();
    const word = (await chatPreview(page).boundingBox())!;
    expect(word.x).toBeGreaterThanOrEqual(0);
    expect(word.x + word.width).toBeLessThanOrEqual(size.width);
    const tools = await page
      .locator(".draw-toolbar, .mobile-dock, .collab-profile, .draw-header button:visible")
      .evaluateAll((all) =>
        all
          .filter((each) => each.closest(".chat-preview") === null)
          .map((each) => {
            const { left, right, top, bottom } = each.getBoundingClientRect();
            const what = each.getAttribute("aria-label") ?? each.className;
            return { what, left, right, top, bottom };
          }),
      );
    for (const tool of tools) {
      if (tool.right === tool.left) continue;
      const over =
        tool.left < word.x + word.width - 0.5 &&
        tool.right > word.x + 0.5 &&
        tool.top < word.y + word.height - 0.5 &&
        tool.bottom > word.y + 0.5;
      expect(over, `the word covers ${tool.what}`).toBe(false);
    }

    await chatButton(page).click();
    await expect(chatBox(page)).toBeFocused();
    await expect(chatBox(page)).toBeInViewport();
    await bea.close();
  });
}

test("as they talk the box stays in the panel, and what comes is read", async ({
  page,
  browser,
}) => {
  const live = relay();
  await openBoard(page, "e2e", { live: live.join });
  const bea = await colleagueOf(page, browser, live, { name: "Bea" });
  await openChat(page);
  await openChat(bea.page);
  // What it does by itself: `say` would roll the box back into sight before each message.
  for (let at = 0; at < 6; at += 1) {
    await say(bea.page, `Number ${at}, long enough to take two lines of the panel`);
    await expect(chatLog(page)).toContainText(`Number ${at},`);
  }
  await expect(chatBox(page)).toBeInViewport({ ratio: 1 });
  await page.keyboard.type("Heard");
  await page.keyboard.press("Enter");
  await expect(chatLog(page)).toContainText("Heard");
  await expect(chatBox(page)).toBeInViewport({ ratio: 1 });
  await expect(chatButton(page)).toHaveAccessibleName("Chat");

  // Rolled away to look at something else, it is not brought back under her.
  const script = inspector(page).getByRole("button", { name: "Script", exact: true }).last();
  await script.scrollIntoViewIfNeeded();
  await expect(chatBox(page)).not.toBeInViewport();
  await say(bea.page, "One more, while she is elsewhere in the panel");
  await expect(chatButton(page)).toHaveAccessibleName("Chat, 1 unread message");
  await expect(chatBox(page)).not.toBeInViewport();
  await bea.close();
});

for (const how of ["button", "word of the message"] as const) {
  test(`opened by the ${how}, a conversation is on the screen, read, and stays there`, async ({
    page,
    browser,
  }) => {
    const live = relay();
    await openBoard(page, "e2e", { live: live.join });
    const { page: hers, close } = await colleagueOf(page, browser, live, { name: "Bea" });
    await openChat(page);
    await say(page, "To the room");
    await chatSection(page).getByRole("button", { name: "Message Bea privately" }).click();
    await say(page, "To Bea");
    await expect(chatButton(hers)).toHaveAccessibleName("Chat, 2 unread messages");
    await (how === "button" ? chatButton(hers) : chatPreview(hers)).click();

    // Nothing here scrolls the panel for it, as `fill` and `press` on the box would.
    await expect(chatBox(hers)).toBeFocused();
    await expect(chatBox(hers)).toBeInViewport({ ratio: 1 });
    await expect(chatButton(hers)).toHaveAccessibleName("Chat, 1 unread message");
    await expect(chatLog(page).locator(".receipt").last()).toHaveText("Seen");
    for (const words of ["An answer", "and one more, long enough to take two lines of the panel"]) {
      await hers.keyboard.type(words);
      await hers.keyboard.press("Enter");
      await expect(chatLog(hers)).toContainText(words);
      await expect(chatBox(hers)).toBeInViewport({ ratio: 1 });
    }
    await say(page, "And back");
    await expect(chatLog(hers)).toContainText("And back");
    await expect(chatBox(hers)).toBeInViewport({ ratio: 1 });

    // The other conversation is another height, and the box is still where it was.
    await chatSection(hers)
      .getByRole("tab", { name: /^Everyone/ })
      .click();
    await expect(chatLog(hers)).toContainText("To the room");
    await expect(chatBox(hers)).toBeInViewport({ ratio: 1 });
    await expect(chatButton(hers)).toHaveAccessibleName("Chat");
    await close();
  });
}

// The library is drawn above the chat, and read from the browser after the panel has opened.
for (const [name, size, count] of [
  ["a desktop", { width: 1280, height: 800 }, 60],
  ["a phone", { width: 390, height: 844 }, 24],
] as const) {
  test(`on ${name} a library of ${count} read above the chat leaves its box in sight`, async ({
    page,
    browser,
  }) => {
    const live = relay();
    await page.setViewportSize(size);
    await openBoard(page, "e2e", { live: live.join });
    await openLibrary(page);
    await fillLibrary(page, count);
    // A new page has read nothing of it yet.
    await reopen(page);
    await openChat(page);
    await expect(tiles(page)).toHaveCount(count);
    await expect(chatBox(page)).toBeInViewport({ ratio: 1 });

    const bea = await colleagueOf(page, browser, live);
    await openChat(bea.page);
    await say(bea.page, "Can you see this?");
    await expect(chatLog(page)).toContainText("Can you see this?");
    await expect(chatLog(bea.page).locator(".receipt").last()).toHaveText(/^Seen/);
    await expect(chatButton(page)).toHaveAccessibleName("Chat");
    await expect(chatBox(page)).toBeInViewport({ ratio: 1 });
    await bea.close();
  });
}

for (const how of ["pointer", "keyboard"] as const) {
  test(`the library she unfolds by ${how} above the chat is not rolled away from her`, async ({
    page,
  }) => {
    const live = relay();
    await openBoard(page, "e2e", { live: live.join });
    await openLibrary(page);
    await fillLibrary(page, 60);
    const heading = page.locator('[aria-controls="panel-section-library"]');
    await heading.click();
    await reopen(page);
    await openChat(page);
    await expect(chatBox(page)).toBeInViewport({ ratio: 1 });
    await expect(heading).toBeInViewport({ ratio: 1 });
    const before = (await heading.boundingBox())!.y;

    if (how === "pointer") await heading.click();
    else {
      await heading.focus();
      await page.keyboard.press("Enter");
    }
    await expect(tiles(page)).toHaveCount(60);
    await expect(chatBox(page)).not.toBeInViewport();
    await expect(tiles(page).first()).toBeInViewport({ ratio: 1 });
    expect((await heading.boundingBox())!.y, "it moved under her").toBeCloseTo(before, 0);

    // A press on a heading leaves the keys in the box, where the button shuts the chat.
    if (how === "pointer") return;
    // Back in the box, by the button: it is in sight again.
    await chatButton(page).click();
    await expect(chatBox(page)).toBeFocused();
    await expect(chatBox(page)).toBeInViewport({ ratio: 1 });
  });
}
