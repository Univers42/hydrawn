#!/usr/bin/env node
// Opens the live site as somebody would, in Chromium, Firefox and WebKit, and fails when the
// board does not come up: the last step of a release (.github/workflows/deploy.yml).
//
//   node scripts/check-live-site.mjs [url] [app sha]
//
// With a sha it first waits until the site serves that build, so it is the new release that
// is looked at and not the one before. A page that says a new version is arriving is given
// the time to fetch it. What fails is a page that never shows the tools, one that threw in
// the load it ended on, and one that showed an error at any moment — also an error it then
// got over by itself: a visitor saw "500 Internal Error" all the same.
//
// What this is not: a gate. The release is live when it runs, and a failure takes nothing
// back. It looks from one place, some seconds after the deploy, at one page.
import { createRequire } from "node:module";
import { refusedFile, watchLeaving } from "./webkit-refusal.mjs";

const { chromium, firefox, webkit } = createRequire(import.meta.url)("@playwright/test");
const url = (process.argv[2] ?? "https://hydrawn-app.pages.dev").replace(/\/$/, "");
const sha = process.argv[3] ?? "";
/** How long the new build may take to be the one served, and a page to open. */
const SERVED_MS = 180_000;
const OPENS_MS = 60_000;
/** What no visitor may be left looking at, nor shown on the way. */
const BROKEN = /Internal Error|could not open|could not load/i;
/** Where the page keeps what it saw, across the loads it makes by itself. */
const SAW = "check-live-site-saw";

/**
 * Runs in the page, before anything of it, on every load: notes the first error it shows.
 * Looked for ten times a second in what is visible, so one shown for less than that is
 * missed, and one drawn but hidden is no error.
 */
function watchForErrors([pattern, flags, key]) {
  const broken = new RegExp(pattern, flags);
  setInterval(() => {
    const shown = document.body?.innerText ?? "";
    if (!broken.test(shown)) return;
    try {
      if (sessionStorage.getItem(key) === null) {
        sessionStorage.setItem(key, shown.replace(/\s+/g, " ").slice(0, 200));
      }
    } catch {
      // No storage, nothing kept: the words read at the end still count.
    }
  }, 100);
}

/** The page's words once its tools are there; throws with what it showed when they never are. */
async function opened(page) {
  await page.goto(`${url}/`, { waitUntil: "load" });
  const tools = page.getByRole("toolbar", { name: "Drawing tools" });
  try {
    await tools.waitFor({ timeout: OPENS_MS });
  } catch {
    const shown = (
      await page
        .locator("body")
        .innerText()
        .catch(() => "")
    ).replace(/\s+/g, " ");
    throw new Error(`the tools never came; the page shows: "${shown.slice(0, 200)}"`);
  }
  await page.getByRole("button", { name: "Open main menu" }).click();
  return (await page.locator("body").innerText()).replace(/\s+/g, " ");
}

let failed = false;
for (const [name, browser] of Object.entries({ chromium, firefox, webkit })) {
  const running = await browser.launch();
  try {
    const began = Date.now();
    for (;;) {
      const context = await running.newContext();
      await context.addInitScript(watchForErrors, [BROKEN.source, BROKEN.flags, SAW]);
      const page = await context.newPage();
      // Of the load the page ended on: one that looked again by itself threw in the load
      // before, and that is the miss it got over — unless it showed an error meanwhile.
      const thrown = [];
      page.on("request", (request) => {
        if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
          thrown.length = 0;
        }
      });
      const leaving = watchLeaving(page);
      page.on("pageerror", (error) => {
        // A file asked for by the page before, on its way out: WebKit's line, and no error.
        if (leaving() && refusedFile(error, url) !== null) return;
        thrown.push(error.message.split("\n")[0]);
      });
      const words = await opened(page);
      const saw = await page.evaluate((key) => sessionStorage.getItem(key), SAW).catch(() => null);
      await context.close();
      if (BROKEN.test(words)) throw new Error(`it shows an error: "${words.slice(0, 200)}"`);
      const served = /\bapp (\w+)/.exec(words)?.[1] ?? "unknown";
      if (!sha || served === sha) {
        if (saw !== null) throw new Error(`it showed an error before it opened: "${saw}"`);
        if (thrown.length > 0) throw new Error(`the page threw: ${thrown.join(" | ")}`);
        console.log(`ok   ${name}: the board opens, build ${served}`);
        break;
      }
      if (Date.now() - began > SERVED_MS) {
        throw new Error(`still serving build ${served}, not ${sha}`);
      }
      await new Promise((done) => setTimeout(done, 5000));
    }
  } catch (error) {
    failed = true;
    console.error(`FAIL ${name}: ${error.message}`);
  } finally {
    await running.close();
  }
}
if (failed) {
  console.error(
    [
      "",
      "This release is live all the same: the check runs after the deploy and takes nothing back.",
      "Open the site yourself first: a red line here can be a few bad seconds that are over.",
      "If it does not open, roll back to the deployment before this one in the host's",
      "dashboard (Pages project, Deployments), or push the fix.",
    ].join("\n"),
  );
}
process.exit(failed ? 1 : 0);
