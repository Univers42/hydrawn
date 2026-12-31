import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../fixtures.ts";
import { sceneElements } from "../board.ts";
import {
  DRAWING_URL,
  drawingReady,
  drawRectangle,
  fillableQuota,
  openApp,
  saveLine,
} from "./drawing.ts";
import { webAgent } from "./webAgent.ts";

/**
 * A page that is there before its files are: for a few seconds after a release the site
 * answers a script it does not have yet with the page itself, and the window stayed white
 * until somebody reloaded it (`apps/web/src/app.html`).
 */

/** The app's own start, and the file of one of its pages: the second is asked for by the first. */
const START = /\/(start|client-entry|entry)[^/]*\.js(\?.*)?$|\/entry\/start\.[^/]*$/;
const A_PAGE = /\/nodes\/\d+(\.[^/]*)?\.js(\?.*)?$/;
/** The file of a page itself: not the layout's nor the error page's, which are the first two. */
const ITS_OWN = /\/nodes\/([2-9]|\d\d+)(\.[^/]*)?\.js(\?.*)?$/;
/** What the site answers for a file it does not have: the page, and a 200. */
const THE_PAGE = { status: 200, contentType: "text/html", body: "<!doctype html>" };
const ARRIVING = "A new version is arriving. One moment…";
const STOPPED = "The app could not open. Reload the page in a minute.";
const COUNT = "hydrawn-start-again";
/** Over the board, once a Reload pressed in it waits for the last save. */
const STOPPED_TO_RELOAD = "Editing has stopped, to reload the page.";

/**
 * How many times the page has been loaded, from here on. What it asked the site for, and not
 * its `load` events: Firefox has one of those for the blank page a test starts on.
 */
function loadsOf(page: Page): () => number {
  let loaded = 0;
  page.on("request", (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) loaded += 1;
  });
  return () => loaded;
}

/**
 * Answers `file` with a page for the first `loads` loads of the page, as the site does for one
 * it does not have yet, and says how many times the page has been loaded.
 *
 * Counted in loads and not in requests: WebKit asked for each page file twice here and made
 * nothing of the first answer, so "the first two requests" were two answers nobody read and
 * the app opened without a word.
 */
async function notYet(page: Page, loads: number, file = START): Promise<() => number> {
  const loaded = loadsOf(page);
  await page.route(file, (route) =>
    loaded() > loads ? route.fallback() : route.fulfill(THE_PAGE),
  );
  return loaded;
}

/**
 * The same for the page a load is sent on to: the page it enters opens — `/` does, in this
 * build, with the bar at its top — and the files of the drawing it then goes to are the ones
 * not there yet, `late` milliseconds after they were asked for.
 */
async function nextPageNotYet(page: Page, loads: number, late = 0): Promise<() => number> {
  let loaded = 0;
  let entered = "";
  page.on("request", (request) => {
    if (!request.isNavigationRequest() || request.frame() !== page.mainFrame()) return;
    loaded += 1;
    entered = "";
  });
  await page.route(ITS_OWN, async (route) => {
    const file = new URL(route.request().url()).pathname;
    entered ||= file;
    if (loaded > loads || file === entered) return route.fallback();
    if (late > 0) await new Promise((done) => setTimeout(done, late));
    // The page may have loaded itself again meanwhile, and its request gone with it.
    return route.fulfill(THE_PAGE).catch(() => undefined);
  });
  return () => loaded;
}

test("a page that is there before its files says so, looks again by itself, and opens", async ({
  page,
}) => {
  const loaded = await notYet(page, 2);
  await page.goto("/");
  await expect(page.getByRole("status")).toHaveText(ARRIVING);
  // Two looks: a second and a half, then three.
  await expect(page.locator("canvas").first()).toBeVisible({ timeout: 20_000 });
  await drawingReady(page);
  expect(loaded(), "it looked twice, and the third load opened").toBe(3);
  await expect(page.getByText("A new version is arriving")).toHaveCount(0);
});

test("one whose files never come stops looking, and says what to do", async ({ page }) => {
  await notYet(page, Number.POSITIVE_INFINITY);
  await page.addInitScript(() => sessionStorage.setItem("hydrawn-start-again", "6"));
  const loads = loadsOf(page);
  await page.goto("/");
  await expect(page.getByRole("status")).toHaveText(STOPPED);
  await page.waitForTimeout(3000);
  expect(loads()).toBe(1);
});

// The start was there and the files of its pages were not, the layout's first. The start asks
// for that one without waiting for it, so what is seen is what the start's own miss shows.
test("a page whose own file is not there yet is no error: it says so, looks again, and opens", async ({
  page,
}) => {
  const loaded = await notYet(page, 2, A_PAGE);
  await page.goto("/");
  await expect(page.getByRole("status")).toHaveText(ARRIVING);
  await expect(page.getByText("Internal Error")).toBeHidden();
  await expect(page.locator("canvas").first()).toBeVisible({ timeout: 20_000 });
  await drawingReady(page);
  expect(loaded(), "it looked twice, and the third load opened").toBe(3);
  await expect(page.getByText("A new version is arriving")).toHaveCount(0);
});

// The layout was there and the drawing's file was not: the app had started, caught the miss
// itself and showed "500 Internal Error", which nothing looked at again (Safari, 2026-12-30).
// This is the one only `hooks.client.ts` cures: nothing is unhandled, and the page is not empty.
test("the drawing `/` sends on to, its file not there yet, is no error either", async ({
  page,
}) => {
  const loaded = await nextPageNotYet(page, 2);
  await page.goto("/");
  await expect(page.getByRole("status")).toHaveText(ARRIVING);
  await expect(page.getByText("Internal Error")).toBeHidden();
  await expect(page.locator("canvas").first()).toBeVisible({ timeout: 20_000 });
  await drawingReady(page);
  expect(loaded(), "it looked twice, and the third load opened").toBe(3);
  await expect(page.getByText("A new version is arriving")).toHaveCount(0);
});

test("a drawing opened at its own address, its file not there yet, the same", async ({ page }) => {
  await openApp(page);
  const address = page.url();
  const loaded = await notYet(page, 1, ITS_OWN);
  await page.goto(address);
  await expect(page.getByRole("status")).toHaveText(ARRIVING);
  await expect(page.locator("canvas").first()).toBeVisible({ timeout: 20_000 });
  await drawingReady(page);
  expect(loaded(), "it looked once, and the second load opened").toBe(2);
  await expect(page).toHaveURL(DRAWING_URL);
});

// A link the pointer rests on is fetched ahead (`data-sveltekit-preload-data`), and a miss
// there is told to the same hook. Nobody asked for that page: a board that works stays.
test("resting on a link whose page is not there loads nothing again", async ({ page }) => {
  await openApp(page);
  const loaded = await notYet(page, Number.POSITIVE_INFINITY, ITS_OWN);
  await page.getByRole("button", { name: "Open main menu" }).click();
  await page.getByRole("menuitem", { name: "My drawings" }).hover();
  await page.waitForTimeout(2500);
  expect(loaded(), "no load").toBe(0);
  await expect(page.getByRole("status").filter({ hasText: "arriving" })).toHaveCount(0);
  await expect(page.getByRole("toolbar", { name: "Drawing tools" })).toBeVisible();
});

test("following it is asking: the page says so, looks again, and that page opens", async ({
  page,
}) => {
  await openApp(page);
  const loaded = await notYet(page, 0, ITS_OWN);
  await page.getByRole("button", { name: "Open main menu" }).click();
  await page.getByRole("menuitem", { name: "My drawings" }).click();
  await expect(page.getByRole("status")).toHaveText(ARRIVING);
  await expect(page.getByRole("heading", { name: "Your Boards" })).toBeVisible({
    timeout: 20_000,
  });
  expect(loaded(), "one look").toBe(1);
  await expect(page.getByText("A new version is arriving")).toHaveCount(0);
});

// "module" is in every browser's sentence for a missing file, and in this address too.
test("an address that is no page says so, whatever its words, and is not looked for again", async ({
  page,
}) => {
  const loads = loadsOf(page);
  await page.goto("/modules/42");
  await expect(page.getByRole("alert")).toHaveText("There is no page at this address.");
  await expect(page.getByRole("link", { name: "Go to your drawing" })).toBeVisible();
  await page.waitForTimeout(2500);
  expect(loads()).toBe(1);
});

test("a page whose own file never comes stops looking too, and says what to do", async ({
  page,
}) => {
  await notYet(page, Number.POSITIVE_INFINITY, A_PAGE);
  await page.addInitScript(() => sessionStorage.setItem("hydrawn-start-again", "6"));
  const loads = loadsOf(page);
  await page.goto("/");
  await expect(page.getByRole("status")).toHaveText(STOPPED);
  // Nothing of the app can be shown, its error page neither: this is `src/error.html`, which
  // holds its link in two languages and shows one.
  await expect(page.getByRole("link", { name: "Load it again", exact: true })).toBeVisible();
  await expect(page.getByText("Recharger la page")).toBeHidden();
  await expect(page.getByText("Internal Error")).toBeHidden();
  await expect(page.getByText("500")).toBeHidden();
  await page.waitForTimeout(3000);
  expect(loads()).toBe(1);
});

// What follows the # is a shared drawing's key, and a link to "" loads the page without it.
test("its way on loads the page as it stands, the key of a shared drawing with it", async ({
  page,
}) => {
  await notYet(page, Number.POSITIVE_INFINITY, A_PAGE);
  await page.addInitScript((count) => sessionStorage.setItem(count, "6"), COUNT);
  const loads = loadsOf(page);
  await page.goto("/#room=k3y,s3cret");
  await page.getByRole("link", { name: "Load it again" }).click();
  await expect.poll(loads).toBe(2);
  await expect(page.getByRole("status")).toHaveText(STOPPED);
  expect(new URL(page.url()).hash).toBe("#room=k3y,s3cret");
});

// A reload alone is not a look in WebKit: it keeps the page it was handed for a file it had
// fetched ahead, and Safari waited out every look on a file that was there by the second one.
test("before it looks again it asks for its files afresh", async ({ page }) => {
  const afresh: string[] = [];
  page.on("request", (request) => {
    if (request.resourceType() === "fetch" && /\.js(\?|$)/.test(request.url())) {
      afresh.push(request.url());
    }
  });
  const loaded = await notYet(page, 1, A_PAGE);
  await page.goto("/");
  await expect(page.getByRole("status")).toHaveText(ARRIVING);
  await expect(page.locator("canvas").first()).toBeVisible({ timeout: 20_000 });
  expect(loaded()).toBe(2);
  expect(
    afresh.some((file) => A_PAGE.test(file)),
    "the file that was missed among them",
  ).toBe(true);
});

// Looking again is counted across the loads: a page that keeps failing is not loaded for ever.
test("each look is counted, so one that keeps failing ends", async ({ page }) => {
  await notYet(page, Number.POSITIVE_INFINITY, A_PAGE);
  await page.addInitScript((count) => {
    if (sessionStorage.getItem(count) === null) sessionStorage.setItem(count, "5");
  }, COUNT);
  await page.goto("/");
  await expect(page.getByRole("status")).toHaveText(STOPPED, { timeout: 25_000 });
  expect(await page.evaluate((count) => sessionStorage.getItem(count), COUNT)).toBe("7");
});

// The count was cleared five seconds after a load that had anything on the page. `/` has its
// bar on the page at once, so a miss that came later than that started the count again, each
// time: the page loaded itself for ever.
test("a miss that comes late is counted too: a page with its bar on it is no start", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await nextPageNotYet(page, Number.POSITIVE_INFINITY, 6000);
  await page.addInitScript((count) => {
    if (sessionStorage.getItem(count) === null) sessionStorage.setItem(count, "5");
  }, COUNT);
  await page.goto("/");
  await expect(page.getByRole("status")).toHaveText(STOPPED, { timeout: 60_000 });
  expect(await page.evaluate((count) => sessionStorage.getItem(count), COUNT)).toBe("7");
});

// What ends the count is time: it is of one release, and the next one starts from nothing.
test("a count from before is forgotten, and the page looks again", async ({ page }) => {
  await notYet(page, Number.POSITIVE_INFINITY);
  await page.addInitScript((count) => {
    if (sessionStorage.getItem(`${count}-since`) !== null) return;
    sessionStorage.setItem(count, "7");
    sessionStorage.setItem(`${count}-since`, String(Date.now() - 6 * 60_000));
  }, COUNT);
  await page.goto("/");
  await expect(page.getByRole("status")).toHaveText(ARRIVING);
});

/** A file that is there and throws: a fault of ours, not of the release. */
const broken = {
  status: 200,
  contentType: "text/javascript",
  body: 'throw new Error("on purpose");',
};

// Anything else that breaks a page is said in words, with a way on: never a bare number.
test("a page that breaks for another reason says so in words, and offers to load it again", async ({
  page,
}) => {
  await page.route(ITS_OWN, (route) => route.fulfill(broken));
  const loads = loadsOf(page);
  await page.goto("/");
  await expect(page.getByRole("alert")).toHaveText("This page could not open.");
  await expect(page.getByText("Your drawings are kept in this browser.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Load it again" })).toBeVisible();
  await expect(page.getByText("Internal Error")).toBeHidden();
  await page.waitForTimeout(2500);
  expect(loads(), "and it does not load itself again").toBe(1);
});

/**
 * What a board fetches only when it is asked for: the AI link, the Mermaid parser, a story.
 * In a tab left open across a release those files are gone, and the site answers with the
 * page. The board is up and somebody is drawing on it: nothing reloads by itself, and the
 * person is told where they pressed.
 *
 * On the built site, where a browser may keep a miss: `scripts/check-missed-files.mjs`.
 */
const AI_HOST = /\/ai\/aiHost\.ts(\?.*)?$/;
const MERMAID = /excalidraw_mermaid-to-excalidraw\.js(\?.*)?$/;
const STORY = /\/worldTour\.osidraw\.json(\?.*)?$/;
const NEW_VERSION = "A new version of the app is out. Reload the page to use this.";
const FLOW = "flowchart TD\n A-->B";
/** What is said when Reload is pressed and the site does not answer. */
const AWAY =
  "The site does not answer, so the page was left as it is. Try again when you are back online.";

const aiDialog = (page: Page): Locator => page.getByRole("dialog", { name: "Connect your AI" });
const mermaidDialog = (page: Page): Locator =>
  page.getByRole("dialog", { name: "Mermaid to diagram" });

async function choose(page: Page, item: string | RegExp): Promise<void> {
  await page.getByRole("button", { name: "Open main menu" }).click();
  await page.getByRole("menuitem", { name: item }).click();
}

const aiAnswer = (page: Page): Locator => page.getByRole("dialog", { name: "Draw with your AI" });

async function openAiAnswer(page: Page): Promise<Locator> {
  await page.keyboard.press("Control+/");
  await page.keyboard.type("draw with your ai");
  await page.keyboard.press("Enter");
  return aiAnswer(page).getByLabel("The AI's answer");
}

/** `text` pasted on the board, as the browser hands it over. */
async function paste(page: Page, text: string): Promise<void> {
  await page
    .locator("canvas")
    .first()
    .evaluate((canvas, pasted) => {
      const data = new DataTransfer();
      data.setData("text/plain", pasted);
      const event = new ClipboardEvent("paste", { bubbles: true, cancelable: true });
      // Firefox gives an event made by a page an empty one, whatever it is made with.
      Object.defineProperty(event, "clipboardData", { value: data });
      canvas.dispatchEvent(event);
    }, text);
}

test("the AI link whose file is gone says so in its dialog, and opens once it is back", async ({
  page,
}) => {
  await openApp(page);
  const loaded = loadsOf(page);
  await page.route(AI_HOST, (route) => route.fulfill(THE_PAGE));
  await choose(page, /^Connect your AI/);
  await expect(aiDialog(page).getByRole("alert")).toContainText(NEW_VERSION);
  await expect(aiDialog(page).getByRole("button", { name: "Reload" })).toBeEnabled();
  await expect(aiDialog(page).getByRole("button", { name: "Turn on" })).toBeDisabled();

  await page.unroute(AI_HOST);
  await page.keyboard.press("Escape");
  await choose(page, /^Connect your AI/);
  await expect(aiDialog(page).getByRole("button", { name: "Turn on" })).toBeEnabled();
  await expect(aiDialog(page).getByRole("alert")).toHaveCount(0);
  expect(loaded(), "and nothing was loaded again").toBe(0);
});

test("so does Mermaid to diagram, which converts at the next try", async ({ page }) => {
  await openApp(page);
  const loaded = loadsOf(page);
  await page.route(MERMAID, (route) => route.fulfill(THE_PAGE));
  await choose(page, /^Mermaid to diagram/);
  const dialog = mermaidDialog(page);
  await expect(dialog.getByRole("alert")).toContainText(NEW_VERSION);
  await expect(dialog.getByRole("alert")).not.toContainText("module");
  await expect(dialog.getByRole("button", { name: "Reload" })).toBeEnabled();

  await page.unroute(MERMAID);
  await dialog.getByRole("textbox").fill(FLOW);
  await expect(dialog.getByRole("button", { name: /^Insert/ })).toBeEnabled({ timeout: 20_000 });
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  expect(loaded(), "and nothing was loaded again").toBe(0);
});

test("a pasted diagram goes in as its text, and the board says why", async ({ page }) => {
  await openApp(page);
  const loaded = loadsOf(page);
  await page.route(MERMAID, (route) => route.fulfill(THE_PAGE));
  await paste(page, FLOW);
  const notice = page.getByRole("status").filter({ hasText: NEW_VERSION });
  await expect(notice.getByRole("button", { name: "Reload" })).toBeVisible();
  const placed = await sceneElements(page);
  expect(placed.map(({ type }) => type)).toEqual(["text", "text"]);
  expect(
    placed.map(({ text }) => text?.trim()),
    "a line each, as any text",
  ).toEqual(FLOW.split("\n").map((line) => line.trim()));
  expect(loaded()).toBe(0);

  await notice.getByRole("button", { name: "Reload" }).click();
  await expect.poll(loaded, "its Reload is one").toBe(1);
  await drawingReady(page);
  expect((await sceneElements(page)).map(({ type }) => type)).toEqual(["text", "text"]);
});

// The answer is in the AI's own window as it was given, and nowhere as she changed it.
test("Draw with your AI says so too, and its Reload keeps what is in the box", async ({ page }) => {
  await openApp(page);
  await page.route(MERMAID, (route) => route.fulfill(THE_PAGE));
  await (await openAiAnswer(page)).fill(FLOW);
  const alert = aiAnswer(page).getByRole("alert");
  await expect(alert).toContainText(NEW_VERSION);
  await expect(alert).not.toContainText("module");
  const loaded = loadsOf(page);
  await alert.getByRole("button", { name: "Reload" }).click();
  await expect.poll(loaded).toBe(1);
  await drawingReady(page);
  await page.unroute(MERMAID);
  await expect(await openAiAnswer(page)).toHaveValue(FLOW);
  await expect(aiAnswer(page).getByRole("button", { name: /^Insert/ })).toBeEnabled({
    timeout: 20_000,
  });
  // For the Reload, and not for good: the next time it is opened it is empty, as ever.
  await page.keyboard.press("Escape");
  await expect(await openAiAnswer(page)).toHaveValue("");
});

test("an AI that asks for a diagram is told it is the app's part that is missing, and the person too", async ({
  page,
}) => {
  const agent = await webAgent(page);
  await page.addInitScript(() => localStorage.setItem("hydrawn:web-tools", "true"));
  await openApp(page);
  await expect.poll(agent.registered).toContain("add_mermaid");
  await page.route(MERMAID, (route) => route.fulfill(THE_PAGE));
  const said = await agent.call("add_mermaid", { code: FLOW }).catch(String);
  expect(said).toContain("could not be loaded");
  expect(said, "nothing read the definition").not.toContain("Mermaid could not read");
  const notice = page.getByRole("status").filter({ hasText: NEW_VERSION });
  await expect(notice.getByRole("button", { name: "Reload" })).toBeVisible();
  expect(await sceneElements(page)).toEqual([]);
});

// `pageMustNotThrow` is what holds this: a rejection nobody caught is thrown.
test("the browser's own AI, let at the board before and its file gone now, is no error of the page", async ({
  page,
}) => {
  const agent = await webAgent(page);
  await page.addInitScript(() => localStorage.setItem("hydrawn:web-tools", "true"));
  let asked = 0;
  await page.route(AI_HOST, (route) => {
    asked += 1;
    return route.fulfill(THE_PAGE);
  });
  await openApp(page);
  await expect.poll(() => asked, "setup: asked for as the page opened").toBeGreaterThan(0);
  await page.unroute(AI_HOST);
  await choose(page, /^Connect your AI/);
  await expect(aiDialog(page).getByRole("button", { name: "Turn on" })).toBeEnabled();
  expect(await agent.registered()).toEqual([]);
});

test("pressing its switch with the file gone says so, and leaves it off", async ({ page }) => {
  await webAgent(page);
  await openApp(page);
  await page.route(AI_HOST, (route) => route.fulfill(THE_PAGE));
  await choose(page, /^Connect your AI/);
  const dialog = aiDialog(page);
  await expect(dialog.getByRole("alert")).toContainText(NEW_VERSION);
  let answer = (): void => {};
  const answered = new Promise<void>((done) => (answer = done));
  await page.unroute(AI_HOST);
  await page.route(AI_HOST, async (route) => {
    await answered;
    await route.fulfill(THE_PAGE);
  });
  await dialog.getByRole("switch").click();
  await expect(dialog.getByRole("alert"), "what was said of the last try is gone").toHaveCount(0);
  answer();
  await expect(dialog.getByRole("alert")).toContainText(NEW_VERSION);
  await expect(dialog.getByRole("switch")).toHaveAttribute("aria-checked", "false");
});

test("a story whose file is gone says so beside it, and opens at the next press", async ({
  page,
}) => {
  await page.goto("/gallery");
  const stories = page.getByRole("region", { name: "Stories" });
  const story = stories.getByRole("button", { name: /Mia & Pip go around the world/ });
  const loaded = loadsOf(page);
  await page.route(STORY, (route) => route.fulfill(THE_PAGE));
  await story.click();
  await expect(stories.getByRole("alert")).toContainText(NEW_VERSION);
  await expect(stories.getByRole("button", { name: "Reload" })).toBeVisible();
  await page.unroute(STORY);
  await story.click();
  await expect(page).toHaveURL(DRAWING_URL);
  await drawingReady(page);
  expect(loaded(), "and nothing was loaded again").toBe(0);
});

test("the stories' Reload loads the gallery again, once the site answers", async ({
  page,
  context,
}) => {
  await page.goto("/gallery");
  const stories = page.getByRole("region", { name: "Stories" });
  await page.route(STORY, (route) => route.fulfill(THE_PAGE));
  await stories.getByRole("button", { name: /Mia & Pip go around the world/ }).click();
  const loaded = loadsOf(page);
  const button = stories.getByRole("button", { name: "Reload" });
  await expect(button).toBeVisible();
  await context.setOffline(true);
  await button.click();
  await expect(stories.getByRole("alert")).toContainText(AWAY);
  expect(loaded()).toBe(0);
  await context.setOffline(false);
  await button.click();
  await expect.poll(loaded).toBe(1);
  await expect(page.getByRole("heading", { name: "Your Boards" })).toBeVisible();
});

test("its Reload loads the page again, with what was drawn a moment before", async ({ page }) => {
  const { board } = await openApp(page);
  await page.route(AI_HOST, (route) => route.fulfill(THE_PAGE));
  await drawRectangle(board);
  await choose(page, /^Connect your AI/);
  const loaded = loadsOf(page);
  await aiDialog(page).getByRole("button", { name: "Reload" }).click();
  await expect.poll(loaded).toBe(1);
  await drawingReady(page);
  await expect
    .poll(async () => (await sceneElements(page)).map((element) => element.type))
    .toEqual(["rectangle"]);
});

// The one above does not prove the wait: the page lives on while its files are asked for
// afresh, and the ordinary save lands meanwhile. A save that cannot land does.
test("and it waits for the save: with no room for it, the page stays and says so", async ({
  page,
}) => {
  const fillQuota = await fillableQuota(page);
  const { board } = await openApp(page);
  await page.route(AI_HOST, (route) => route.fulfill(THE_PAGE));
  await choose(page, /^Connect your AI/);
  await expect(aiDialog(page).getByRole("button", { name: "Reload" })).toBeVisible();
  await page.keyboard.press("Escape");
  await fillQuota();
  await drawRectangle(board);
  await expect(saveLine(page)).toHaveText("Unsaved changes");
  await choose(page, /^Connect your AI/);
  const loaded = loadsOf(page);
  await aiDialog(page).getByRole("button", { name: "Reload" }).click();
  const notice = page.getByRole("alert").filter({ hasText: STOPPED_TO_RELOAD });
  await expect(notice).toContainText("Your last changes could not be saved.");
  // Past the four seconds a reload waits for the page's files.
  await page.waitForTimeout(5_000);
  expect(loaded(), "reloaded over a drawing that is not saved").toBe(0);
  expect((await sceneElements(page)).map(({ type }) => type)).toEqual(["rectangle"]);
});

// A board that works with no network is not swapped for the browser's "you are offline".
test("with the site gone since, Reload leaves the board, says why, and works once it is back", async ({
  page,
  context,
}) => {
  const { board } = await openApp(page);
  await page.route(MERMAID, (route) => route.fulfill(THE_PAGE));
  await choose(page, /^Mermaid to diagram/);
  const alert = mermaidDialog(page).getByRole("alert");
  await expect(alert).toContainText(NEW_VERSION);
  const loaded = loadsOf(page);
  await context.setOffline(true);
  await alert.getByRole("button", { name: "Reload" }).click();
  await expect(alert).toContainText(AWAY);
  await page.keyboard.press("Escape");
  await drawRectangle(board);
  expect((await sceneElements(page)).map(({ type }) => type)).toEqual(["rectangle"]);
  expect(loaded()).toBe(0);
  await context.setOffline(false);
  await choose(page, /^Mermaid to diagram/);
  await alert.getByRole("button", { name: "Reload" }).click();
  await expect.poll(loaded).toBe(1);
  await drawingReady(page);
});

// With no network nothing is known of a new version, and a reload would leave no board.
test("with the site out of reach nothing is said of a new version", async ({ page, context }) => {
  await openApp(page);
  await context.setOffline(true);
  await choose(page, /^Connect your AI/);
  await expect(aiDialog(page).getByRole("alert")).toContainText("could not load");
  await expect(aiDialog(page).getByText(NEW_VERSION)).toHaveCount(0);
  await expect(aiDialog(page).getByRole("button", { name: "Reload" })).toHaveCount(0);
  await context.setOffline(false);
  await page.keyboard.press("Escape");
  await choose(page, /^Connect your AI/);
  await expect(aiDialog(page).getByRole("button", { name: "Turn on" })).toBeEnabled();
});

test.describe("in a French browser", () => {
  test.use({ locale: "fr-FR" });

  test("a feature that is gone says so in French", async ({ page }) => {
    await openApp(page);
    await page.route(AI_HOST, (route) => route.fulfill(THE_PAGE));
    await choose(page, /^Connect your AI/);
    await expect(aiDialog(page).getByRole("alert")).toContainText(
      "Une nouvelle version de l'application est sortie. Rechargez la page pour utiliser cette fonction.",
    );
    await expect(aiDialog(page).getByRole("button", { name: "Recharger" })).toBeVisible();
  });

  test("a page that broke is in French, all of it", async ({ page }) => {
    await page.route(ITS_OWN, (route) => route.fulfill(broken));
    await page.goto("/");
    // The layout's is a main too.
    const said = page.getByRole("main").getByRole("main");
    await expect(said.getByRole("alert")).toHaveText("Cette page n'a pas pu s'ouvrir.");
    await expect(said).toContainText("Vos dessins sont gardés dans ce navigateur.");
    await expect(said.getByRole("button", { name: "Recharger la page" })).toBeVisible();
    await expect(said).toHaveAttribute("lang", "fr");
    await expect(page).toHaveTitle("Cette page n'a pas pu s'ouvrir · Hydrawn");
  });

  test("so is an address that is no page", async ({ page }) => {
    await page.goto("/nowhere/42");
    const said = page.getByRole("main").getByRole("main");
    await expect(said.getByRole("alert")).toHaveText("Il n'y a pas de page à cette adresse.");
    await expect(said.getByRole("link", { name: "Aller à votre dessin" })).toBeVisible();
    await expect(page).toHaveTitle("Page introuvable · Hydrawn");
  });

  test("and the page shown when nothing of the app is there", async ({ page }) => {
    await notYet(page, Number.POSITIVE_INFINITY, A_PAGE);
    await page.addInitScript((count) => sessionStorage.setItem(count, "6"), COUNT);
    await page.goto("/");
    await expect(page.getByRole("status")).toHaveText(
      "L'application n'a pas pu s'ouvrir. Rechargez la page dans une minute.",
    );
    await expect(page.getByRole("link", { name: "Recharger la page" })).toBeVisible();
    await expect(page.getByText("Load it again")).toBeHidden();
  });
});
