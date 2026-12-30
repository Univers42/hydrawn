import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures.ts";
import { DRAWING_URL, drawingReady, openApp } from "./drawing.ts";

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
  // Nothing of the app can be shown, its error page neither: this is `src/error.html`.
  await expect(page.getByRole("link", { name: "Load it again" })).toBeVisible();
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

test.describe("in a French browser", () => {
  test.use({ locale: "fr-FR" });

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
