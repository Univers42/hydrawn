import type { Browser, BrowserContextOptions, Page } from "@playwright/test";
import { expect, test } from "../fixtures.ts";
import { acceptInvite, camera, invitation, type Board } from "../board.ts";
import { qrSource } from "../../apps/web/src/lib/draw-chrome/qr.ts";
import { REMOTE_WORDS_EN as WORDS } from "../../apps/web/src/lib/remote/remoteWords.ts";
import { openApp } from "./drawing.ts";
import { RemoteRelay } from "./remoteRelay.ts";

/**
 * "Present from your phone" (`docs/reference/remote.md`): two pages, the board and a phone,
 * on the relay's own code (`remoteRelay.ts`). `apps/web/src/lib/remote/*.test.ts` holds the
 * rules of the channel; this is what a person sees, and the camera it moves.
 */

const PHONE: BrowserContextOptions = {
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  reducedMotion: "reduce",
};
const NOTES = ["Open with the question.", "The second scene, slowly.", "Thank them."];

const bar = (page: Page) => page.getByRole("group", { name: "Presentation controls" });
const card = (page: Page) => page.getByRole("dialog", { name: WORDS.open });
const box = (page: Page) => page.getByRole("textbox", { name: WORDS.card.box });
const next = (page: Page) => page.getByRole("button", { name: /^(Next|Last slide)$/ });
const prev = (page: Page) => page.getByRole("button", { name: "Previous", exact: true });

/** The board with three scenes, each with a sentence, on `relay` as "board". */
async function openTalk(page: Page, relay: RemoteRelay): Promise<Board> {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await relay.join(page, "board");
  const { board } = await openApp(page);
  await page.evaluate((notes) => {
    const engine = window.__drawEngine as unknown as {
      addScenes(shape: string, script: { note: string; words: number }[]): string[];
    };
    engine.addScenes(
      "landscape",
      notes.map((note) => ({ note, words: 3 })),
    );
  }, NOTES);
  return board;
}

async function shareLive(page: Page): Promise<string> {
  await page.getByRole("button", { name: "Share & collaborate" }).click();
  await page.getByRole("button", { name: "Share live" }).click();
  const link = await page.getByLabel("Share link").inputValue();
  await page.getByRole("button", { name: "Close dialog" }).click();
  return link;
}

async function presentFromPhone(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Open main menu" }).click();
  await page.getByRole("menuitem", { name: WORDS.open }).click();
}

/** What the code on the card holds: read from the page, and held to the picture of it. */
async function codeOn(page: Page): Promise<string> {
  await expect(box(page)).toBeVisible();
  const link = await page.evaluate(() => (window as { __remoteLink?: string }).__remoteLink ?? "");
  expect(await page.getByAltText(WORDS.card.qr).getAttribute("src")).toBe(qrSource(link));
  return link;
}

/** A phone, in a browser of its own, that has scanned `link`. */
async function scan(
  browser: Browser,
  relay: RemoteRelay,
  link: string,
  name = "phone",
  options: BrowserContextOptions = PHONE,
): Promise<Page> {
  const page = await (await browser.newContext(options)).newPage();
  await relay.join(page, name);
  await page.goto(link);
  return page;
}

async function digitsOn(phone: Page): Promise<string> {
  const digits = phone.locator(".digits");
  await expect(digits).toHaveText(/^[1-9][0-9]$/);
  return (await digits.textContent())!;
}

/** The whole way: shared, presenting, scanned, typed. */
async function talkWithPhone(page: Page, browser: Browser) {
  const relay = new RemoteRelay();
  const board = await openTalk(page, relay);
  await shareLive(page);
  await presentFromPhone(page);
  const phone = await scan(browser, relay, await codeOn(page));
  await page.keyboard.type(await digitsOn(phone));
  await expect(phone.getByText("1 / 3")).toBeVisible();
  await expect(card(page)).toBeHidden();
  return { relay, board, phone };
}

/** The frames in the order they are shown, off the engine's own scene. */
async function frames(page: Page) {
  return page.evaluate(() => {
    const scene = JSON.parse(window.__drawEngine!.exportJson()) as {
      elements: {
        id: string;
        type: string;
        x: number;
        y: number;
        width: number;
        height: number;
        pathStep?: number;
        scene?: { note?: string };
      }[];
    };
    return scene.elements
      .filter((element) => element.type === "frame")
      .sort((a, b) => (a.pathStep ?? Infinity) - (b.pathStep ?? Infinity));
  });
}

/** The engine's camera is on slide `at`: the frame fitted to the canvas, 24 px round it. */
async function expectCameraOn(page: Page, at: number): Promise<void> {
  const frame = (await frames(page))[at]!;
  const canvas = (await page.locator("canvas").first().boundingBox())!;
  const scale = Math.min((canvas.width - 48) / frame.width, (canvas.height - 48) / frame.height);
  await expect
    .poll(
      async () => {
        const got = await camera(page);
        return [
          Math.abs(got.scale - scale) < 0.005,
          Math.abs(got.x - (canvas.width / 2 - (frame.x + frame.width / 2) * scale)) < 1,
          Math.abs(got.y - (canvas.height / 2 - (frame.y + frame.height / 2) * scale)) < 1,
        ];
      },
      `the camera on slide ${at + 1}`,
    )
    .toEqual([true, true, true]);
}

test("Next on the phone moves the board's camera, and the phone shows the slide and its notes", async ({
  page,
  browser,
}) => {
  const { relay, phone } = await talkWithPhone(page, browser);
  await expectCameraOn(page, 0);
  await expect(phone.getByText(NOTES[0]!)).toBeVisible();

  await next(phone).tap();
  await expectCameraOn(page, 1);
  await expect(bar(page).getByText("2 / 3")).toBeVisible();
  await expect(phone.getByText("2 / 3")).toBeVisible();
  await expect(phone.getByText(NOTES[1]!)).toBeVisible();

  await prev(phone).tap();
  await expectCameraOn(page, 0);
  await expect(phone.getByText("1 / 3")).toBeVisible();

  // A key on the computer goes on working, and the phone follows.
  await page.keyboard.press("PageDown");
  await expect(phone.getByText("2 / 3")).toBeVisible();
  await expect(phone.getByText(NOTES[1]!)).toBeVisible();
  // Blanked from the computer: the phone says why its next press will not step.
  await page.keyboard.press("b");
  await expect(phone.getByText(WORDS.phone.blank)).toBeVisible();
  await next(phone).tap();
  await expect(phone.getByText(WORDS.phone.blank)).toBeHidden();
  await expect(phone.getByText("2 / 3")).toBeVisible();

  // Nothing that passed says any of it in clear.
  const passed = relay.published.map(({ text }) => text).join("\n");
  expect(relay.published.some(({ topic }) => topic.startsWith("ai/"))).toBe(true);
  for (const word of [...NOTES, '"next"', '"digits"', "2 / 3"]) expect(passed).not.toContain(word);
});

test("a stranger scans first, and the presenter's phone is the one that drives", async ({
  page,
  browser,
}) => {
  const relay = new RemoteRelay();
  await openTalk(page, relay);
  await shareLive(page);
  await presentFromPhone(page);
  const link = await codeOn(page);
  const stranger = await scan(browser, relay, link, "stranger");
  const theirs = await digitsOn(stranger);
  const phone = await scan(browser, relay, link);
  const own = await digitsOn(phone);
  expect(own).not.toBe(theirs);

  // One that no phone shows: said, and the box is ready for another.
  const wrong = ["10", "11", "12"].find((each) => each !== own && each !== theirs)!;
  await page.keyboard.type(wrong);
  await expect(card(page).getByText(WORDS.card.wrong(wrong))).toBeVisible();
  await expect(box(page)).toHaveValue("");
  await page.keyboard.type(own);

  await expect(stranger.getByText(WORDS.phone.over.taken)).toBeVisible();
  await expect(next(stranger)).toHaveCount(0);
  await next(phone).tap();
  await expect(bar(page).getByText("2 / 3")).toBeVisible();
});

/**
 * `nothingLeaves.spec.ts` holds the whole drawing to that; this is the remote's own half:
 * a show given without touching the remote asks for nothing and opens no line, shared or not.
 */
test("the remote not touched, a show sends nothing: unshared, then shared", async ({ page }) => {
  const relay = new RemoteRelay();
  const sent: string[] = [];
  await openTalk(page, relay);
  const origin = new URL(page.url()).origin;
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (/^(data|blob):/.test(url.protocol)) return;
    if (url.origin !== origin || request.method() !== "GET") {
      sent.push(`${request.method()} ${request.url()}`);
    }
  });
  const show = async (): Promise<void> => {
    await page.keyboard.press("Control+Alt+p");
    await expect(bar(page).getByText("1 / 3")).toBeVisible();
    await page.keyboard.press("PageDown");
    await page.keyboard.press("PageDown");
    await expectCameraOn(page, 2);
    // Looked at, and left: the button says what it would do by its name alone.
    await bar(page).getByRole("button", { name: WORDS.open }).hover();
    await page.keyboard.press("Escape");
    await expect(bar(page)).toBeHidden();
  };

  await show();
  expect(sent).toEqual([]);
  expect(relay.sockets("board").opened).toBe(0);

  await shareLive(page);
  await expect.poll(() => relay.sockets("board").open).toBe(1);
  const asked = relay.sockets("board").opened;
  await show();
  expect(relay.sockets("board").opened).toBe(asked);
  expect(relay.published.filter(({ topic }) => topic.startsWith("ai/"))).toEqual([]);
});

test("a drawing never shared opens nothing for the remote until it is shared, on the card", async ({
  page,
  browser,
}) => {
  const relay = new RemoteRelay();
  await openTalk(page, relay);
  const stored: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/store")) stored.push(request.url());
  });

  await page.keyboard.press("Control+Alt+p");
  await expect(bar(page)).toBeVisible();
  await bar(page).getByRole("button", { name: WORDS.open }).click();
  await expect(card(page).getByText(WORDS.card.share)).toBeVisible();
  expect(relay.sockets("board").opened).toBe(0);
  expect(stored).toEqual([]);

  // Not now: nothing was opened, and the show is still on.
  await card(page).getByRole("button", { name: WORDS.card.notNow }).click();
  await expect(card(page)).toBeHidden();
  await expect(bar(page)).toBeVisible();
  expect(relay.sockets("board").opened).toBe(0);

  await bar(page).getByRole("button", { name: WORDS.open }).click();
  await card(page).getByRole("button", { name: WORDS.card.shareNow }).click();
  const phone = await scan(browser, relay, await codeOn(page));
  expect(stored.length).toBeGreaterThan(0);
  await page.keyboard.type(await digitsOn(phone));
  await next(phone).tap();
  await expectCameraOn(page, 1);
});

test("where the owner allows it, a drawing never shared goes straight to the code", async ({
  page,
  browser,
}) => {
  await page.addInitScript(() => {
    (window as { __remoteNeedsSharing?: boolean }).__remoteNeedsSharing = false;
  });
  const relay = new RemoteRelay();
  await openTalk(page, relay);
  const stored: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/store")) stored.push(request.url());
  });
  await presentFromPhone(page);
  const phone = await scan(browser, relay, await codeOn(page));
  await page.keyboard.type(await digitsOn(phone));
  await next(phone).tap();
  await expectCameraOn(page, 1);
  expect(relay.sockets("board").opened).toBe(1);
  expect(stored).toEqual([]);
});

test("the phone's network goes and comes back: no press is kept, and no scan is asked", async ({
  page,
  browser,
}) => {
  const { relay, phone } = await talkWithPhone(page, browser);
  relay.cut("phone");
  // Said once: beside the dot, where "Connected" was.
  await expect(phone.getByText(WORDS.phone.lost)).toHaveCount(1);
  await expect(next(phone)).toBeDisabled();
  await next(phone).tap({ force: true });
  await next(phone).tap({ force: true });
  await page.keyboard.press("PageDown");
  relay.mend("phone");
  await expect(next(phone)).toBeEnabled({ timeout: 20_000 });
  await expect(phone.getByText("2 / 3")).toBeVisible();
  await expect(bar(page).getByText("2 / 3")).toBeVisible();
  await next(phone).tap();
  await expect(bar(page).getByText("3 / 3")).toBeVisible();
});

test("the big screen's network goes and comes back, and the phone needs no scan", async ({
  page,
  browser,
}) => {
  test.setTimeout(60_000);
  const { relay, phone } = await talkWithPhone(page, browser);
  relay.cut("board");
  await expect(next(phone)).toBeDisabled({ timeout: 10_000 });
  await page.keyboard.press("PageDown");
  relay.mend("board");
  await expect(next(phone)).toBeEnabled({ timeout: 30_000 });
  await expect(phone.getByText("2 / 3")).toBeVisible();
  await next(phone).tap();
  await expect(bar(page).getByText("3 / 3")).toBeVisible();
});

test("a press that was twenty seconds on its way moves nothing", async ({ page, browser }) => {
  test.setTimeout(75_000);
  const { relay, phone } = await talkWithPhone(page, browser);
  relay.hold("phone");
  await next(phone).tap();
  await expect(next(phone)).toBeDisabled({ timeout: 10_000 });
  await page.waitForTimeout(20_000);
  relay.release("phone");
  await expect(next(phone)).toBeEnabled({ timeout: 20_000 });
  await expect(bar(page).getByText("1 / 3")).toBeVisible();
  await expectCameraOn(page, 0);
  await next(phone).tap();
  await expect(bar(page).getByText("2 / 3")).toBeVisible();
});

/**
 * Inside the four seconds after which the phone starts again, where the only thing that
 * stops a late press is the big screen's own count of how long it travelled.
 */
test("a press three and a half seconds on its way is not used, and the phone says so", async ({
  page,
  browser,
}) => {
  const { relay, phone } = await talkWithPhone(page, browser);
  relay.hold("phone");
  await next(phone).tap();
  await page.waitForTimeout(3_400);
  relay.release("phone");
  await expect(phone.getByText(WORDS.phone.late)).toBeVisible();
  await expect(bar(page).getByText("1 / 3")).toBeVisible();
  await expect(next(phone)).toBeEnabled();
  await next(phone).tap();
  await expect(bar(page).getByText("2 / 3")).toBeVisible();
  await expect(phone.getByText(WORDS.phone.late)).toHaveCount(0);
});

test("a reloaded phone is the remote again; a reloaded board is said to be silent", async ({
  page,
  browser,
}) => {
  test.setTimeout(60_000);
  const { phone } = await talkWithPhone(page, browser);
  await phone.reload();
  await expect(next(phone)).toBeEnabled({ timeout: 10_000 });
  await next(phone).tap();
  await expect(bar(page).getByText("2 / 3")).toBeVisible();

  await page.reload();
  await expect(phone.getByText(WORDS.phone.gone)).toBeVisible({ timeout: 25_000 });
  await expect(next(phone)).toBeDisabled();
});

test("End on the phone is asked once, and a show begun again needs no scan", async ({
  page,
  browser,
}) => {
  const { phone } = await talkWithPhone(page, browser);
  await phone.getByRole("button", { name: WORDS.phone.end }).tap();
  await phone.getByRole("button", { name: WORDS.phone.keepGoing }).tap();
  await expect(bar(page)).toBeVisible();
  await phone.getByRole("button", { name: WORDS.phone.end }).tap();
  const sure = phone.getByRole("group", { name: WORDS.phone.endAsk });
  await sure.getByRole("button", { name: WORDS.phone.end }).tap();
  await expect(bar(page)).toBeHidden();
  await expect(phone.getByText(/The show has ended\. .* 1:[0-9]{2}\./)).toBeVisible();
  await expect(next(phone)).toHaveCount(0);

  // The computer says a phone is still there: in the header, and on the menu's row.
  await expect(page.getByLabel("Canvas header")).toContainText(WORDS.chip);
  await page.getByRole("button", { name: "Open main menu" }).click();
  await page.getByRole("menuitem", { name: WORDS.still }).click();
  await card(page).getByRole("button", { name: WORDS.card.present }).click();
  await expect(next(phone)).toBeEnabled();
  await next(phone).tap();
  await expect(bar(page).getByText("2 / 3")).toBeVisible();

  // Disconnected by hand, from the bar.
  await bar(page).getByRole("button", { name: WORDS.bar.here }).click();
  await card(page).getByRole("button", { name: WORDS.card.disconnect }).click();
  await expect(phone.getByText(WORDS.phone.over.closed)).toBeVisible();
});

test("by the keyboard alone, and a clicker works with the card up", async ({ page, browser }) => {
  // No full screen, as in a browser that refuses it: in full screen Escape is the browser's
  // own and ends the show, which WebKit does here as Safari does.
  await page.addInitScript(() => {
    Element.prototype.requestFullscreen = () => Promise.reject(new Error("refused"));
  });
  const relay = new RemoteRelay();
  await openTalk(page, relay);
  await shareLive(page);
  await page.keyboard.press("Control+Alt+p");
  const open = bar(page).getByRole("button", { name: WORDS.open });
  const reach = async (): Promise<void> => {
    for (let i = 0; i < 12; i += 1) {
      if (await open.evaluate((element) => element === document.activeElement)) return;
      await page.keyboard.press("Tab");
    }
    throw new Error("Tab never reached the phone button");
  };
  await reach();
  await page.keyboard.press("Enter");
  await expect(box(page)).toBeFocused();
  await expect(bar(page).getByText("1 / 3")).toBeVisible();
  // Enter in the box is nobody's; a clicker's key is the show's.
  await page.keyboard.press("Enter");
  await expect(bar(page).getByText("1 / 3")).toBeVisible();
  await page.keyboard.press("PageDown");
  await expect(bar(page).getByText("2 / 3")).toBeVisible();

  // Close, by its button: the slide has not moved, and the bar has the keys.
  await page.keyboard.press("Tab");
  await expect(card(page).getByRole("button", { name: WORDS.card.close })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(card(page)).toBeHidden();
  await expect(bar(page)).toBeFocused();
  await expect(bar(page).getByText("2 / 3")).toBeVisible();
  await page.keyboard.press("Space");
  await expect(card(page)).toBeHidden();
  await expect(bar(page).getByText("3 / 3")).toBeVisible();

  // Escape in the card shuts the card, and the show goes on.
  await reach();
  await page.keyboard.press("Enter");
  await expect(box(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(card(page)).toBeHidden();
  await expect(bar(page)).toBeFocused();

  // And the pairing itself.
  await reach();
  await page.keyboard.press("Enter");
  const phone = await scan(browser, relay, await codeOn(page));
  await page.keyboard.type(await digitsOn(phone));
  await expect(card(page)).toBeHidden();
  await expect(bar(page)).toBeFocused();
  await page.keyboard.press("PageUp");
  await expect(phone.getByText("2 / 3")).toBeVisible();
});

test("the room sees nobody new, and Follow follows what the phone does", async ({
  page,
  browser,
}) => {
  const relay = new RemoteRelay();
  await openTalk(page, relay);
  const link = await shareLive(page);
  const friend = await (await browser.newContext({ reducedMotion: "reduce" })).newPage();
  await relay.join(friend, "friend");
  await friend.goto(link);
  await friend.waitForFunction(() => window.__drawEngine !== undefined);
  await expect(invitation(friend)).toBeVisible();
  await acceptInvite(friend, "Friend");
  await presentFromPhone(page);
  const phone = await scan(browser, relay, await codeOn(page));
  await page.keyboard.type(await digitsOn(phone));
  await friend.getByRole("button", { name: /Follow/ }).click();
  await next(phone).tap();
  await expectCameraOn(friend, 1);
  // The phone said nothing on the drawing's topic: it is not in the room.
  const topics = new Set(
    relay.published.filter(({ from }) => from === "phone").map(({ topic }) => topic.split("/")[0]),
  );
  expect([...topics]).toEqual(["ai"]);
});

test("a drawing shared from the card tells the room of the show already on", async ({
  page,
  browser,
}) => {
  const relay = new RemoteRelay();
  await openTalk(page, relay);
  await presentFromPhone(page);
  await expect(card(page).getByText(WORDS.card.share)).toBeVisible();
  await page.keyboard.press("PageDown");
  await expect(bar(page).getByText("2 / 3")).toBeVisible();
  await card(page).getByRole("button", { name: WORDS.card.shareNow }).click();
  await codeOn(page);
  const friend = await (await browser.newContext({ reducedMotion: "reduce" })).newPage();
  await relay.join(friend, "friend");
  await friend.goto(page.url());
  await friend.waitForFunction(() => window.__drawEngine !== undefined);
  await expect(invitation(friend)).toBeVisible();
  await acceptInvite(friend, "Friend");
  await friend.getByRole("button", { name: /Follow/ }).click();
  await expectCameraOn(friend, 1);
});

test("the phone's page loads no engine, and says what to do without a code", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (request) => asked.push(request.url()));
  await page.goto("/remote");
  await expect(page.getByText(WORDS.phone.noCode)).toBeVisible();
  await page.goto("/remote#k=cut");
  await expect(page.getByText(WORDS.phone.noCode)).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(asked.filter((url) => /\.wasm|draw_engine/.test(url))).toEqual([]);
});

for (const [width, height] of [
  [390, 844],
  [844, 390],
  [360, 640],
] as const) {
  test(`Next stays where it is on every slide, in French, at ${width}x${height}`, async ({
    page,
    browser,
  }) => {
    const relay = new RemoteRelay();
    await openTalk(page, relay);
    await shareLive(page);
    await presentFromPhone(page);
    const context = await browser.newContext({ ...PHONE, viewport: { width, height } });
    await context.addInitScript(() => ((window as { __words?: string }).__words = "fr"));
    const phone = await context.newPage();
    await relay.join(phone, "phone");
    await phone.goto(await codeOn(page));
    await page.keyboard.type(await digitsOn(phone));

    const forward = phone.locator("button.next");
    const back = phone.locator("button.prev");
    await expect(forward).toBeEnabled();
    const first = { next: await forward.boundingBox(), prev: await back.boundingBox() };
    for (const at of [first.next!, first.prev!]) {
      expect(at.width).toBeGreaterThanOrEqual(44);
      expect(at.height).toBeGreaterThanOrEqual(44);
      expect(at.x).toBeGreaterThanOrEqual(0);
      expect(at.y).toBeGreaterThanOrEqual(0);
      expect(at.x + at.width).toBeLessThanOrEqual(width);
      expect(at.y + at.height).toBeLessThanOrEqual(height);
    }
    const same = async (): Promise<void> => {
      expect(await forward.boundingBox()).toEqual(first.next);
      expect(await back.boundingBox()).toEqual(first.prev);
      // Its words are inside it.
      for (const button of [forward, back]) {
        expect(await button.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      }
    };
    await same();
    await forward.tap();
    await expect(phone.getByText("2 / 3")).toBeVisible();
    await same();
    await forward.tap();
    await expect(phone.getByText("3 / 3")).toBeVisible();
    await same();
    await page.keyboard.press("b");
    await expect(phone.getByText(/écran est masqué/)).toBeVisible();
    await same();
    await phone.locator("button.end").tap();
    await same();
    relay.cut("phone");
    await expect(forward).toBeDisabled();
    await same();
    for (const dark of [true, false]) {
      await phone.evaluate((on) => document.documentElement.classList.toggle("dark", on), dark);
      await same();
    }
  });
}
