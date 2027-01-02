import type { Browser, BrowserContextOptions, Locator, Page } from "@playwright/test";
import { expect, test } from "../fixtures.ts";
import {
  acceptInvite,
  camera,
  invitation,
  selection,
  type Board,
  type SelectHandle,
} from "../board.ts";
import { qrSource } from "../../apps/web/src/lib/draw-chrome/qr.ts";
import { REMOTE_WORDS_EN as WORDS } from "../../apps/web/src/lib/remote/remoteWords.ts";
import { inClear, unsealed } from "../../apps/web/test/inClear.ts";
import { behindNotice, comeBack, NEWER, siteServes } from "../formats.ts";
import { regionMarks } from "../pictures.ts";
import { openApp, stored } from "./drawing.ts";
import { watch } from "./ownFiles.ts";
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
const next = (page: Page) => page.getByRole("button", { name: "Next", exact: true });
const prev = (page: Page) => page.getByRole("button", { name: "Previous", exact: true });

/** The board with three scenes, each with a sentence, on `relay` as "board". */
async function openTalk(page: Page, relay: RemoteRelay, says = NOTES): Promise<Board> {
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
  }, says);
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
async function talkWithPhone(page: Page, browser: Browser, says = NOTES) {
  const relay = new RemoteRelay();
  const board = await openTalk(page, relay, says);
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

/** What is left round a scene followed on somebody else's screen, whose board has its buttons. */
const ROUND_IT = 24;

/** The engine's camera is on slide `at`: the frame fills the canvas on its tight side, but for
 *  what is left `round` it. */
async function expectCameraOn(page: Page, at: number, round = 0): Promise<void> {
  const frame = (await frames(page))[at]!;
  const canvas = (await page.locator("canvas").first().boundingBox())!;
  const scale = Math.min(
    (canvas.width - round * 2) / frame.width,
    (canvas.height - round * 2) / frame.height,
  );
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

  // Nothing that passed says any of it in clear, and it would be found if it did.
  const ours = relay.published.filter(({ topic }) => topic.startsWith("ai/"));
  expect(ours.length).toBeGreaterThan(5);
  const passed = relay.published.map(({ text }) => inClear(text)).join("\n");
  const open = [
    ...NOTES.map((text) => ({ t: "note", text })),
    { t: "do", act: "next" },
    { t: "number", digits: "42" },
    { t: "at", index: 1 },
  ].map((message) => inClear(unsealed(message)));
  for (const word of [...NOTES, '"next"', '"digits"', '"index"']) {
    expect(open.join("\n"), word).toContain(word);
    expect(passed, word).not.toContain(word);
  }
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
test("the remote not touched, a show sends nothing: unshared, then shared", async ({
  page,
  baseURL,
}) => {
  const relay = new RemoteRelay();
  const { left } = watch(page, baseURL);
  await openTalk(page, relay);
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
  expect(left, "what a show asked for that is not one of the app's files").toEqual([]);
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
  await expect(phone.getByText(/The presentation has ended\. .* 1:[0-9]{2}\./)).toBeVisible();
  await expect(next(phone)).toHaveCount(0);

  // The computer says a phone is still there: in the header, and on the menu's row.
  const header = page.getByLabel("Canvas header");
  await expect(header).toContainText(WORDS.chip);
  // Folded for want of room, as it is at this width, the chip is a phone and not a dot.
  await expect(header.locator(".folded-status svg")).toBeVisible();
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
  // In full screen Escape is the browser's own and ends the show, which WebKit does here as
  // Safari does.
  await refuseFullScreen(page);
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

/** No full screen, as in a browser that refuses it: Escape is then the page's. */
async function refuseFullScreen(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Element.prototype.requestFullscreen = () => Promise.reject(new Error("refused"));
  });
}

test("the number is typed wherever the focus is, and moves no slide", async ({ page, browser }) => {
  const relay = new RemoteRelay();
  await openTalk(page, relay);
  await shareLive(page);
  await presentFromPhone(page);
  const phone = await scan(browser, relay, await codeOn(page));
  const own = await digitsOn(phone);
  await expect(card(page).getByText(WORDS.card.waiting(1))).toBeVisible();

  // The slide is clicked, beside the card, and a number no phone shows is typed.
  const wrong = own === "42" ? "43" : "42";
  await page.mouse.click(40, 400);
  await expect(box(page)).not.toBeFocused();
  await page.keyboard.type(wrong);
  await expect(card(page).getByText(WORDS.card.wrong(wrong))).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(bar(page).getByText("1 / 3")).toBeVisible();

  // The same over a blank screen, whose click brings the slide back.
  await page.keyboard.press("b");
  await expect(page.locator(".present-blank")).toBeVisible();
  await page.mouse.click(40, 400);
  await expect(page.locator(".present-blank")).toHaveCount(0);
  await page.keyboard.type(own);
  await page.keyboard.press("Enter");
  await expect(next(phone)).toBeEnabled();
  await expect(card(page)).toBeHidden();
  await expect(bar(page).getByText("1 / 3")).toBeVisible();
  await expectCameraOn(page, 0);
});

/** A press of the key `code`, on a French keyboard, where the row above types `& é " ' (`. */
async function pressFrench(page: Page, digits: string): Promise<void> {
  const ROW = `à&é"'(-è_ç`;
  for (const digit of digits) {
    await page.evaluate(
      ([key, code]) =>
        document.activeElement!.dispatchEvent(
          new KeyboardEvent("keydown", { key, code, bubbles: true, cancelable: true }),
        ),
      [ROW[Number(digit)]!, `Digit${digit}`] as const,
    );
  }
}

test("on a French keyboard the number is typed without Shift, in the box and out of it", async ({
  page,
  browser,
}) => {
  const relay = new RemoteRelay();
  await openTalk(page, relay);
  await shareLive(page);
  await presentFromPhone(page);
  const phone = await scan(browser, relay, await codeOn(page));
  const own = await digitsOn(phone);
  const wrong = own === "42" ? "43" : "42";
  await expect(box(page)).toBeFocused();
  await pressFrench(page, wrong);
  await expect(card(page).getByText(WORDS.card.wrong(wrong))).toBeVisible();
  await page.mouse.click(40, 400);
  await expect(box(page)).not.toBeFocused();
  await pressFrench(page, own);
  await expect(next(phone)).toBeEnabled();
  await expect(bar(page).getByText("1 / 3")).toBeVisible();
});

test("Tab stays in the card and the bar, and Escape closes the card before the show", async ({
  page,
}) => {
  await refuseFullScreen(page);
  const relay = new RemoteRelay();
  await openTalk(page, relay);
  await shareLive(page);
  await presentFromPhone(page);
  const place = (): Promise<string> =>
    page.evaluate(() => {
      const on = document.activeElement;
      if (on?.closest("[data-remote-card]")) return "card";
      return on?.closest(".present-bar") ? "bar" : (on?.tagName ?? "nothing");
    });
  for (const keys of ["Tab", "Shift+Tab"]) {
    await expect(box(page)).toBeFocused();
    const seen = new Set<string>();
    for (let i = 0; i < 24; i += 1) {
      await page.keyboard.press(keys);
      seen.add(await place());
    }
    expect([...seen].sort()).toEqual(["bar", "card"]);
    await box(page).focus();
  }

  // From the slide, and from the bar.
  await page.mouse.click(40, 400);
  await expect(box(page)).not.toBeFocused();
  await page.keyboard.press("Escape");
  await expect(card(page)).toBeHidden();
  await expect(bar(page)).toBeVisible();
  await bar(page).getByRole("button", { name: WORDS.open }).click();
  await expect(box(page)).toBeFocused();
  await bar(page).getByRole("button", { name: "Next slide" }).focus();
  await page.keyboard.press("Escape");
  await expect(card(page)).toBeHidden();
  await expect(bar(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(bar(page)).toBeHidden();
});

test("a second phone is told how to take the first one's place", async ({ page, browser }) => {
  const relay = new RemoteRelay();
  await openTalk(page, relay);
  await shareLive(page);
  await presentFromPhone(page);
  const link = await codeOn(page);
  const phone = await scan(browser, relay, link);
  await page.keyboard.type(await digitsOn(phone));
  await expect(next(phone)).toBeEnabled();
  const second = await scan(browser, relay, link, "second");
  await expect(second.getByText(WORDS.phone.nobody)).toBeVisible({ timeout: 15_000 });
});

test("both screens are kept on during the show, and let go after it", async ({ page, browser }) => {
  const fake = (): void => {
    const count = window as unknown as { __held: number };
    count.__held = 0;
    const request = async () => {
      count.__held += 1;
      return { release: async () => void (count.__held -= 1) };
    };
    Object.defineProperty(navigator, "wakeLock", { configurable: true, value: { request } });
  };
  const held = (on: Page): Promise<number> =>
    on.evaluate(() => (window as unknown as { __held: number }).__held);
  await page.addInitScript(fake);
  const relay = new RemoteRelay();
  await openTalk(page, relay);
  await shareLive(page);
  expect(await held(page)).toBe(0);
  await presentFromPhone(page);
  await expect.poll(() => held(page)).toBe(1);
  const context = await browser.newContext(PHONE);
  await context.addInitScript(fake);
  const phone = await context.newPage();
  await relay.join(phone, "phone");
  await phone.goto(await codeOn(page));
  await page.keyboard.type(await digitsOn(phone));
  await expect.poll(() => held(phone)).toBe(1);
  await expect(card(page)).toBeHidden();
  await bar(page).getByRole("button", { name: "Exit presentation" }).click();
  await expect.poll(() => held(page)).toBe(0);
});

test("a phone set to dark has a dark remote, unless light was chosen here", async ({ browser }) => {
  const dark = async (chosen: string | null): Promise<boolean> => {
    const context = await browser.newContext({ ...PHONE, colorScheme: "dark" });
    if (chosen) {
      await context.addInitScript((theme) => {
        localStorage.setItem("drawnosaurus:theme", theme);
      }, chosen);
    }
    const phone = await context.newPage();
    await phone.goto("/remote");
    await expect(phone.getByText(WORDS.phone.noCode)).toBeVisible();
    return phone.evaluate(() => document.documentElement.classList.contains("dark"));
  };
  expect(await dark(null)).toBe(true);
  expect(await dark("light")).toBe(false);
});

test("larger text in the phone's settings makes the notes larger, and Next stays", async ({
  page,
  browser,
}) => {
  const { phone } = await talkWithPhone(page, browser);
  const size = (selector: string): Promise<number> =>
    phone
      .locator(selector)
      .first()
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  const before = { notes: await size(".notes"), link: await size(".link") };
  const at = await next(phone).boundingBox();
  await phone.addStyleTag({ content: "html { font-size: 32px }" });
  expect(await size(".notes")).toBeCloseTo(before.notes * 2);
  expect(await size(".link")).toBeCloseTo(before.link * 2);
  expect(await next(phone).boundingBox()).toEqual(at);
  const end = (await phone.locator("button.end").boundingBox())!;
  expect(end.x + end.width).toBeLessThanOrEqual(390 - 12 + 0.5);
});

test("notes that do not fit fade where they are cut, until they are read to the end", async ({
  page,
  browser,
}) => {
  const long = "A sentence that goes on for a while. ".repeat(30);
  const { phone } = await talkWithPhone(page, browser, [long, "Short.", "End."]);
  const notes = phone.locator(".notes");
  await expect(notes).toHaveClass(/\bmore\b/);
  await notes.evaluate((el) => el.scrollTo(0, el.scrollHeight));
  await expect(notes).not.toHaveClass(/\bmore\b/);
  await next(phone).tap();
  await expect(phone.getByText("Short.")).toBeVisible();
  await expect(notes).not.toHaveClass(/\bmore\b/);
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
  await expectCameraOn(friend, 1, ROUND_IT);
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
  await expectCameraOn(friend, 1, ROUND_IT);
});

const timeline = (page: Page) => page.getByRole("region", { name: "Timeline" });
const scene = (page: Page): Promise<string> =>
  page.evaluate(() => window.__drawEngine!.exportJson());

/** Nothing is drawn over `locator`: its middle and its bottom edge are its own. */
async function expectOnTop(locator: Locator): Promise<void> {
  const own = await locator.evaluate((el) => {
    const { left, top, width, height, bottom } = el.getBoundingClientRect();
    const at = (y: number) => el.contains(document.elementFromPoint(left + width / 2, y));
    return [at(top + height / 2), at(bottom - 3), bottom <= window.innerHeight];
  });
  expect(own).toEqual([true, true, true]);
}

test("begun from the timeline: the card has the digits, the phone the show, and it is back after", async ({
  page,
  browser,
}) => {
  await refuseFullScreen(page);
  const relay = new RemoteRelay();
  await openTalk(page, relay);
  await shareLive(page);
  await page.keyboard.press("Alt+KeyB");
  const first = timeline(page).getByRole("button", { name: /^Scene 1: / });
  await expect(first).toBeFocused();
  const drawn = await scene(page);

  // The timeline has the keys as the show begins; from then on they are the show's.
  await page.keyboard.press("Control+Alt+p");
  await expect(bar(page)).toBeFocused();
  await expect(timeline(page)).toHaveCount(0);
  await bar(page).getByRole("button", { name: WORDS.open }).click();
  const link = await codeOn(page);
  await expect(box(page)).toBeFocused();
  for (const each of [card(page), bar(page), bar(page).getByRole("button", { name: WORDS.open })]) {
    await expectOnTop(each);
  }

  // The timeline's own key brings nothing up under the card, and takes nothing from it.
  await page.keyboard.press("Alt+KeyB");
  await expect(timeline(page)).toHaveCount(0);
  await expect(box(page)).toBeFocused();
  await expect(page.locator(".present-blank"), "it is no B: the slide stays").toHaveCount(0);

  const phone = await scan(browser, relay, link);
  await page.keyboard.type(await digitsOn(phone));
  await expect(card(page)).toBeHidden();
  await next(phone).tap();
  await expectCameraOn(page, 1);
  await prev(phone).tap();
  await expectCameraOn(page, 0);

  // Over, and the pairing lasts: the timeline is back, and the card stands over it.
  await page.keyboard.press("Escape");
  await expect(bar(page)).toBeHidden();
  await expect(timeline(page)).toBeVisible();
  await page.getByRole("button", { name: "Open main menu" }).click();
  await page.getByRole("menuitem", { name: WORDS.still }).click();
  const again = card(page).getByRole("button", { name: WORDS.card.present });
  await expect(again).toBeFocused();
  await expectOnTop(card(page));
  await page.keyboard.press("Alt+KeyB");
  await expect(timeline(page), "a key pressed in the card is not the timeline's").toBeVisible();
  // And with the keys in the timeline, a digit is nobody's.
  await first.focus();
  await page.keyboard.type("42");
  await expect(card(page)).toBeVisible();
  expect(await scene(page)).toBe(drawn);
  await again.click();
  await expect(timeline(page)).toHaveCount(0);
  await next(phone).tap();
  await expectCameraOn(page, 1);
});

test("with no show on, Escape closes the card from the board, and only then stops the scene", async ({
  page,
  browser,
}) => {
  await refuseFullScreen(page);
  await talkWithPhone(page, browser);
  await page.keyboard.press("Escape");
  await expect(bar(page)).toBeHidden();
  const board = page.getByRole("application");
  await expect(board).toBeFocused();
  const [first] = await frames(page);
  await page.evaluate(
    (id) => (window.__drawEngine as unknown as SelectHandle).select([id]),
    first!.id,
  );
  await page.getByRole("button", { name: "Open main menu" }).click();
  await page.getByRole("menuitem", { name: WORDS.still }).click();
  await expect(card(page)).toBeVisible();
  await board.focus();
  await page.evaluate(() => {
    const engine = window.__drawEngine as unknown as { clearPlayback(): void };
    const clear = engine.clearPlayback.bind(engine);
    const w = window as unknown as { __stopped: number };
    w.__stopped = 0;
    engine.clearPlayback = () => {
      w.__stopped += 1;
      clear();
    };
  });
  const stopped = (): Promise<number> =>
    page.evaluate(() => (window as unknown as { __stopped: number }).__stopped);
  await page.keyboard.press("Alt+KeyP");
  await page.keyboard.press("Escape");
  await expect(card(page)).toBeHidden();
  expect(await selection(page), "what is selected stays").toEqual([first!.id]);
  await expect(board).toBeFocused();
  expect(await stopped(), "one step a press").toBe(0);
  await page.keyboard.press("Escape");
  await expect.poll(stopped, "then the scene").toBeGreaterThan(0);
  expect(await selection(page)).toEqual([first!.id]);
});

test("in zen mode the show has its phone button, and the header says a phone is there", async ({
  page,
  browser,
}) => {
  await refuseFullScreen(page);
  const relay = new RemoteRelay();
  await openTalk(page, relay);
  await shareLive(page);
  await page.keyboard.press("Alt+KeyZ");
  await expect(page.getByRole("button", { name: /Exit zen mode/ })).toBeVisible();
  await page.keyboard.press("Control+Alt+p");
  await bar(page).getByRole("button", { name: WORDS.open }).click();
  const phone = await scan(browser, relay, await codeOn(page));
  await page.keyboard.type(await digitsOn(phone));
  await expect(next(phone)).toBeEnabled();
  await expect(card(page)).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(bar(page)).toBeHidden();
  await expect(page.getByLabel("Canvas header")).toContainText(WORDS.chip);
});

/** A long line across the top of each scene, and the right hand that draws it. */
async function drawnByHand(page: Page): Promise<void> {
  await page.evaluate(() => {
    const engine = window.__drawEngine as unknown as {
      exportJson(): string;
      loadScene(json: string): void;
      setDrawsWith(pen: string): void;
    };
    const whole = JSON.parse(engine.exportJson()) as { elements: Record<string, unknown>[] };
    const frames = whole.elements.filter(({ type }) => type === "frame");
    for (const [at, frame] of frames.entries()) {
      const [x, y, wide, tall] = [frame.x, frame.y, frame.width, frame.height] as number[];
      const length = wide! * 0.8;
      const points = Array.from({ length: 51 }, (_, i) => [(length * i) / 50, 0]);
      whole.elements.push({
        ...frame,
        id: `line-${at}`,
        type: "freedraw",
        frameId: frame.id,
        x: x! + wide! * 0.1,
        y: y! + tall! * 0.2,
        width: length,
        height: 0,
        strokeColor: "#e03131",
        strokeWidth: 6,
        points,
        pressures: points.map(() => 1),
        name: undefined,
        scene: undefined,
        pathStep: undefined,
        speed: "slow",
      });
    }
    engine.loadScene(JSON.stringify(whole));
    engine.setDrawsWith("right");
  });
}

test("a press while the hand is drawing leaves the board as the key does", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  const relay = new RemoteRelay();
  await openTalk(page, relay);
  await drawnByHand(page);
  await shareLive(page);
  await presentFromPhone(page);
  const phone = await scan(browser, relay, await codeOn(page));
  await page.keyboard.type(await digitsOn(phone));
  await expect(next(phone)).toBeEnabled();
  await expect(card(page)).toBeHidden();

  const canvas = (await page.locator("canvas").first().boundingBox())!;
  // Under the line, where only an arm ever is.
  const under = {
    x: canvas.x + canvas.width * 0.2,
    y: canvas.y + canvas.height * 0.45,
    width: canvas.width * 0.6,
    height: canvas.height * 0.35,
  };
  const inkUnder = async (): Promise<number> => {
    const { all, paper } = await regionMarks(page, under);
    return all - paper;
  };
  const picture = (): Promise<string> =>
    page.evaluate(() => document.querySelector("canvas")!.toDataURL());
  const drawn = await scene(page);

  const wholeSlide = async (at: number): Promise<{ picture: string; ink: number }> => {
    // A number typed takes the show back from the film; an arrow only moves the film.
    await page.keyboard.type(String(at + 1));
    await page.keyboard.press("Enter");
    await expectCameraOn(page, at);
    await expect(phone.getByText(`${at + 1} / 3`)).toBeVisible();
    await page.waitForTimeout(300);
    return { picture: await picture(), ink: await inkUnder() };
  };

  for (const way of [
    { from: 0, to: 1, key: "PageDown", tap: next(phone) },
    { from: 1, to: 0, key: "PageUp", tap: prev(phone) },
  ]) {
    const whole = await wholeSlide(way.to);
    let asTheKeyLeftIt = "";
    for (const press of [() => page.keyboard.press(way.key), () => way.tap.tap()]) {
      const rest = await wholeSlide(way.from);
      await bar(page).getByRole("button", { name: "Play the video" }).click();
      await expect.poll(inkUnder, "the arm is over the slide").toBeGreaterThan(rest.ink + 300);
      // Playing, the film goes to that scene and plays on (`playback.md` › `filmStep`).
      await press();
      await expect(bar(page).getByText(`${way.to + 1} / 3`)).toBeVisible();
      await expect(bar(page).getByRole("button", { name: "Pause the video" })).toBeVisible();
      await expectCameraOn(page, way.to);
      await expect(phone.getByText(`${way.to + 1} / 3`)).toBeVisible();

      // Paused with the arm over the slide, it goes there and stays paused: the phone as the key.
      await wholeSlide(way.from);
      await bar(page).getByRole("button", { name: "Play the video" }).click();
      await expect.poll(inkUnder, "the arm is over the slide").toBeGreaterThan(rest.ink + 300);
      await bar(page).getByRole("button", { name: "Pause the video" }).click();
      await press();
      await expect(bar(page).getByText(`${way.to + 1} / 3`)).toBeVisible();
      await expect(bar(page).getByRole("button", { name: "Play the video" })).toBeVisible();
      await expectCameraOn(page, way.to);
      await page.waitForTimeout(300);
      const left = await picture();
      asTheKeyLeftIt ||= left;
      expect(left === asTheKeyLeftIt, "the phone's press leaves what the key's did").toBe(true);
      // The player stands still, and is not late: it goes nowhere after.
      await page.waitForTimeout(600);
      expect((await picture()) === left, "it stands still").toBe(true);

      // The show taken back, the slide is whole and the arm is gone from it.
      const after = await wholeSlide(way.to);
      expect(after.picture === whole.picture, "whole, and no arm").toBe(true);
    }
  }
  expect(await scene(page)).toBe(drawn);
});

test("a big screen older than the site: the phone gives the show to its end, and writes nothing", async ({
  page,
  browser,
}) => {
  const { phone } = await talkWithPhone(page, browser);
  const slug = /\/boards\/([a-z2-7]+)/.exec(page.url())![1]!;
  await siteServes(page, NEWER);
  const told = page.waitForResponse("**/format.json");
  await comeBack(page);
  await told;
  // Its last save, of what was done before it knew.
  await page.waitForTimeout(1_500);
  const before = { scene: await scene(page), stored: await stored(page, slug) };
  expect(Object.keys(before.stored).length).toBeGreaterThan(0);
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET") sent.push(`${request.method()} ${request.url()}`);
  });

  await expect(behindNotice(page), "not in the middle of a show").toHaveCount(0);
  await next(phone).tap();
  await expectCameraOn(page, 1);
  await expect(phone.getByText("2 / 3")).toBeVisible();
  await prev(phone).tap();
  await expectCameraOn(page, 0);
  await phone.getByRole("button", { name: WORDS.phone.end }).tap();
  const sure = phone.getByRole("group", { name: WORDS.phone.endAsk });
  await sure.getByRole("button", { name: WORDS.phone.end }).tap();

  await expect(behindNotice(page)).toBeVisible();
  await expect(phone.getByText(/The presentation has ended\./)).toBeVisible();
  await expect(next(phone)).toHaveCount(0);
  await page.waitForTimeout(1_500);
  expect(await scene(page)).toBe(before.scene);
  expect(await stored(page, slug)).toEqual(before.stored);
  expect(sent).toEqual([]);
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
  // Nor the board, nor the timeline along its bottom.
  expect(asked.some((url) => /RemoteScreen/.test(url))).toBe(true);
  expect(asked.filter((url) => /DrawSurface|DrawBand|\/band|Board\.svelte/.test(url))).toEqual([]);
});

for (const [width, height] of [
  [390, 844],
  [844, 390],
  [360, 640],
  [320, 568],
  [568, 320],
] as const) {
  test(`Next stays where it is on every slide, in French, at ${width}x${height}`, async ({
    page,
    browser,
  }) => {
    test.setTimeout(60_000);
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
    // A thumb that rests in either bottom corner of an upright phone is on Next.
    if (height > width) {
      expect(first.next!.y).toBeGreaterThanOrEqual(first.prev!.y + first.prev!.height);
      expect(first.next!.width).toBeGreaterThanOrEqual(width - 24);
    } else {
      expect(first.prev!.height).toBeLessThan(first.next!.height * 0.6);
    }
    const same = async (): Promise<void> => {
      expect(await forward.boundingBox()).toEqual(first.next);
      expect(await back.boundingBox()).toEqual(first.prev);
      // Their words are inside them, each on one line, and over nothing else.
      for (const button of [forward, back, phone.locator("button.end")]) {
        const fits = await button.evaluate((el) => {
          const words = document.createRange();
          words.selectNodeContents(el);
          const [line, ...more] = [...words.getClientRects()].filter(({ width }) => width > 0);
          const box = el.getBoundingClientRect();
          return !!line && !more.length && line.left >= box.left && line.right <= box.right;
        });
        expect(fits, (await button.textContent()) ?? "").toBe(true);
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
    for (const answer of await phone.locator(".ask button").all()) {
      const at = (await answer.boundingBox())!;
      expect(at.y + at.height).toBeLessThanOrEqual(height);
    }
    await phone.locator(".ask button").last().tap();
    relay.cut("phone");
    await expect(forward).toBeDisabled();
    await same();
    // Not answered for ten seconds: the sentence is longer, and leaves the notes two lines.
    await expect(phone.locator(".line")).toHaveText(/\S/, { timeout: 15_000 });
    await same();
    expect((await phone.locator(".notes").boundingBox())!.height).toBeGreaterThanOrEqual(40);
    for (const dark of [true, false]) {
      await phone.evaluate((on) => document.documentElement.classList.toggle("dark", on), dark);
      await same();
    }
  });
}
