#!/usr/bin/env node
// Serves a built public site the way its host does — a file it does not have is answered with
// the page, 200 — and answers chosen files so on purpose, in Chromium, Firefox and WebKit:
// what a browser sees around a release (docs/reference/architecture.md › "A page before its
// files"). Run before the deploy (.github/workflows/deploy.yml).
//
//   node scripts/check-missed-files.mjs   (serves apps/web/build: `make build-public` first)
//   make check-missed-files               (the same, in the Playwright image)
//
// It is not one of the browser specs because they run on Vite's dev server, which links no
// stylesheet and serves every module under its own name: neither the missing stylesheet nor
// what a browser keeps of a missed chunk can be seen there.
import { createServer } from "node:http";
import { readdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { extname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { refusedFile, watchLeaving } from "./webkit-refusal.mjs";

const { chromium, firefox, webkit } = createRequire(import.meta.url)("@playwright/test");
// The one build this repository makes, and no argument: a path taken from the command line or
// from a request is a path somebody else chose.
const root = fileURLToPath(new URL("../apps/web/build", import.meta.url));
const ARRIVING = "A new version is arriving. One moment…";
const STOPPED = "The app could not open. Reload the page in a minute.";
const NO_ENGINE = "The drawing engine could not load.";
const NEW_VERSION = "A new version of the app is out. Reload the page to use this.";
const COULD_NOT = "This part could not load. Reload the page to use it.";
const OPENS_MS = 30_000;
const TYPES = {
  ".css": "text/css",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".wasm": "application/wasm",
  ".woff2": "font/woff2",
};

const index = await readFile(join(root, "index.html"), "utf8");
/**
 * Every file of the build by the address it is asked at, listed once from the folder itself:
 * what a request names is looked up here and never joined to a path.
 */
const files = new Map();
for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const file = join(entry.parentPath, entry.name);
  files.set(`/${relative(root, file).split(sep).join("/")}`, file);
}
/** The app's first file, and the stylesheets the document itself links. */
const start = /entry\/start\.[^"]+\.js/.exec(index)?.[0].replace(/^/, "/_app/immutable/");
if (!start) throw new Error(`${root}/index.html names no start of the app`);
const linked = [...index.matchAll(/<link href="([^"]+\.css)" rel="stylesheet">/g)].map((m) => m[1]);
if (linked.length === 0) throw new Error(`${root}/index.html links no stylesheet`);

/** The one chunk that `has` says is a feature's: their names change with every build. */
async function chunkWith(has) {
  const dir = "/_app/immutable/chunks";
  const found = [];
  for (const file of await readdir(join(root, dir))) {
    if (has(await readFile(join(root, dir, file), "utf8"))) found.push(`${dir}/${file}`);
  }
  if (found.length !== 1) throw new Error(`expected one chunk, found: ${found.join(", ")}`);
  return found[0];
}
const aiHost = await chunkWith((code) => /export\{[^}]*\bas startAiHost\b/.test(code));
const mermaid = await chunkWith((code) => /Syntax error in text/.test(code));
const engine = [...files.keys()].find((path) => /\/draw_engine_bg\.[^/]+\.wasm$/.test(path));
if (!engine) throw new Error(`${root} holds no engine`);
/**
 * The chunk the build made of one scene file. Every scene kept in the app starts the same way
 * (the story's, and each template's: nine more chunks like it stopped the release of
 * 2027-01-01), so one is known by what is in it: the id of every element of its source.
 */
async function sceneChunk(source) {
  const file = fileURLToPath(new URL(source, import.meta.url));
  const { elements } = JSON.parse(await readFile(file, "utf8"));
  const ids = elements.map(({ id }) => JSON.stringify(id));
  return chunkWith(
    (code) => code.startsWith('const e="osidraw"') && ids.every((id) => code.includes(id)),
  );
}
const story = await sceneChunk("../apps/web/src/lib/stories/worldTour.osidraw.json");
const template = await sceneChunk("../apps/web/src/lib/templates/flow-found.osidraw.json");

/** Which files are answered with the page now, or not at all, and every GET of a check. */
let missed = (_path) => false;
let broken = (_path) => false;
/** What the page itself is kept waiting for, once it has been asked for. */
let held = () => undefined;
let asked = [];
const documents = () => asked.filter((path) => path.startsWith("page ")).length;

const server = createServer(async (request, response) => {
  const path = decodeURIComponent(new URL(request.url ?? "/", "http://x").pathname);
  const answer = (type, body) => {
    response.writeHead(200, {
      "content-type": type,
      "cache-control": "public, max-age=0, must-revalidate",
    });
    response.end(request.method === "HEAD" ? undefined : body);
  };
  const isPage = request.headers["sec-fetch-dest"] === "document";
  if (request.method === "GET") asked.push(isPage ? `page ${path}` : path);
  if (isPage) await held();
  if (broken(path)) return request.socket.destroy();
  if (isPage || missed(path)) return answer(TYPES[".html"], index);
  const file = files.get(path);
  if (!file) return answer(TYPES[".html"], index);
  return answer(TYPES[extname(file)] ?? "application/octet-stream", await readFile(file));
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const url = `http://127.0.0.1:${server.address().port}/`;

function same(what, got, wanted) {
  if (got !== wanted) throw new Error(`${what}: ${JSON.stringify(got)}, not ${wanted}`);
}
const tools = (page) => page.getByRole("toolbar", { name: "Drawing tools" });
const opened = (page) => tools(page).waitFor({ timeout: OPENS_MS });
const said = (page, words) => page.getByText(words).first().waitFor({ timeout: 10_000 });
const styled = (page) =>
  page.evaluate(
    () => getComputedStyle(document.documentElement).getPropertyValue("--ink").trim() !== "",
  );
async function choose(page, item) {
  await page.getByRole("button", { name: "Open main menu" }).click();
  await page.getByRole("menuitem", { name: item }).click();
}
/** A button of the dialog that is open: the board under it has an "Insert image" of its own. */
const inDialog = (page, name) =>
  page.getByRole("dialog").getByRole("button", { name, disabled: false });

/** How many drawings this browser keeps (`lib/autosave/draftDb.ts`). */
const drawings = (page) =>
  page.evaluate(
    () =>
      new Promise((done, fail) => {
        const refuse = (what, cause) => fail(new Error(`${what}: ${cause?.message}`, { cause }));
        const open = indexedDB.open("drawnosaurus-drafts");
        open.onerror = () => refuse("the drawings kept here did not open", open.error);
        open.onsuccess = () => {
          const rows = open.result.transaction("drawings").objectStore("drawings").count();
          rows.onerror = () => refuse("the drawings kept here could not be counted", rows.error);
          rows.onsuccess = () => {
            open.result.close();
            done(rows.result);
          };
        };
      }),
  );

/** The page looks once more for a stylesheet it did not get, gets it, and opens with it. */
async function looksOnceForItsStyles(page) {
  await page.goto(url);
  await said(page, ARRIVING);
  await page.waitForFunction(
    () => getComputedStyle(document.documentElement).getPropertyValue("--ink").trim() !== "",
    undefined,
    { timeout: OPENS_MS },
  );
  await opened(page);
  same("pages loaded", documents(), 2);
  same("the sentence is gone", await page.getByText(ARRIVING).count(), 0);
}

/** What is checked, each in a browser context of its own. */
const CHECKS = {
  "with every file there, it opens at once": async (page) => {
    await page.goto(url);
    await opened(page);
    await page.waitForTimeout(2500);
    same("pages loaded", documents(), 1);
    same("styled", await styled(page), true);
  },
  "a stylesheet of the page's own that is missed is looked for again": async (page) => {
    missed = (path) => linked.includes(path) && documents() <= 1;
    await looksOnceForItsStyles(page);
    // Once by each load, and once afresh before the second.
    same("times it was asked for", asked.filter((path) => path === linked[0]).length, 3);
  },
  // Chromium and WebKit throw when the rules of such a sheet are read.
  "so is one whose connection broke": async (page) => {
    broken = (path) => linked.includes(path) && documents() <= 1;
    await looksOnceForItsStyles(page);
  },
  // The release of 2026-12-31 was stopped by this one, by luck, on a slow machine. The engine
  // is asked for half a second after the page began to leave, and the next page is not
  // answered before that was tried: what a slow start does now and then, every time.
  "an engine first asked for while the page leaves to look again is no error": async (
    page,
    { refused, name },
  ) => {
    const TRIED = "the engine was asked for on the way out";
    await page.addInitScript((words) => {
      if (sessionStorage.getItem("hydrawn-start-again") !== null) return;
      const leaving = new Promise((done) => {
        addEventListener("beforeunload", () => setTimeout(done, 500));
      });
      const ask = window.fetch;
      window.fetch = async (...what) => {
        if (!String(what[0]).endsWith(".wasm")) return ask(...what);
        await leaving;
        const answer = ask(...what);
        // Chromium answers nothing at all by then, so it is given half a second.
        const late = new Promise((done) => setTimeout(done, 500));
        const say = () => console.log(words);
        Promise.race([answer.catch(() => undefined), late]).then(say, say);
        return answer;
      };
    }, TRIED);
    const tried = page
      .waitForEvent("console", {
        predicate: (message) => message.text() === TRIED,
        timeout: OPENS_MS,
      })
      .catch(() => null);
    held = () => (documents() === 2 ? tried : undefined);
    missed = (path) => linked.includes(path) && documents() <= 1;
    await looksOnceForItsStyles(page);
    same("it was tried", (await tried) !== null, true);
    // Without this the case could pass because the race was not there.
    same("WebKit refused it", refused.includes(engine), name === "webkit");
  },
  // What the case above lets go is WebKit's sentence alone: an error is one in either page.
  "but what a page throws while it leaves, or after, is counted": async (page, { thrown }) => {
    await page.addInitScript(() => {
      const first = sessionStorage.getItem("hydrawn-start-again") === null;
      const fail = () => {
        throw new Error(first ? "on the way out" : "in the next page");
      };
      if (first) addEventListener("beforeunload", () => setTimeout(fail, 500));
      else setTimeout(fail, 0);
    });
    const out = page.waitForEvent("pageerror", { timeout: OPENS_MS }).catch(() => null);
    held = () => (documents() === 2 ? out : undefined);
    missed = (path) => linked.includes(path) && documents() <= 1;
    await looksOnceForItsStyles(page);
    same("counted", thrown.splice(0).join(" | "), "on the way out | in the next page");
  },
  "an engine that never comes, with no look under way, is said in words": async (page) => {
    broken = (path) => path === engine;
    await page.goto(url);
    await said(page, NO_ENGINE);
    await page.waitForTimeout(2500);
    same("pages loaded", documents(), 1);
    same("still said", await page.getByText(NO_ENGINE).isVisible(), true);
  },
  "a stylesheet that never comes stops being looked for, and the app is there without it": async (
    page,
  ) => {
    missed = (path) => linked.includes(path);
    await page.addInitScript((last) => {
      if (sessionStorage.getItem("hydrawn-start-again") === null) {
        sessionStorage.setItem("hydrawn-start-again", last);
      }
    }, "5");
    await page.goto(url);
    await said(page, ARRIVING);
    await opened(page);
    await page.waitForTimeout(2500);
    same("pages loaded", documents(), 2);
    same("nothing is said over it", await page.getByText(STOPPED).count(), 0);
    // And at the next load by hand, with the looks used up, there is nothing to wait for.
    await page.reload();
    await opened(page);
    same("pages loaded", documents(), 3);
  },
  // The stylesheet is let go, and a script that is missed too must still be able to say so.
  "one that never comes, and the app's start with it, ends in words": async (page) => {
    missed = (path) => linked.includes(path) || path === start;
    await page.addInitScript(() => sessionStorage.setItem("hydrawn-start-again", "6"));
    await page.goto(url);
    await said(page, STOPPED);
    await page.waitForTimeout(2500);
    same("pages loaded", documents(), 1);
  },
  "a stylesheet added after the page is up reloads nothing": async (page) => {
    await page.goto(url);
    await opened(page);
    missed = (path) => path.endsWith("/later.css");
    await page.evaluate(() => {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = "/_app/immutable/assets/later.css";
      document.head.append(link);
    });
    await page.waitForTimeout(2500);
    same("the stylesheet was asked for", asked.includes("/_app/immutable/assets/later.css"), true);
    same("pages loaded", documents(), 1);
    same("tools there", await tools(page).isVisible(), true);
  },
  "a missed feature says so where it was opened, and opens once it is back": async (page) => {
    await page.goto(url);
    await opened(page);
    missed = (path) => path === aiHost;
    await choose(page, "Connect your AI");
    await said(page, NEW_VERSION);
    await inDialog(page, "Reload").waitFor();
    missed = () => false;
    await page.keyboard.press("Escape");
    await choose(page, "Connect your AI");
    await inDialog(page, "Turn on").waitFor();
    same("pages loaded", documents(), 1);
  },
  "and one a browser keeps the miss of opens after its Reload": async (page) => {
    await page.goto(url);
    await opened(page);
    missed = (path) => path === mermaid;
    await choose(page, "Mermaid to diagram");
    await said(page, NEW_VERSION);
    missed = () => false;
    await inDialog(page, "Reload").click();
    await opened(page);
    await choose(page, "Mermaid to diagram");
    await inDialog(page, /^Insert/).waitFor();
    same("pages loaded", documents(), 2);
  },
  // The browser may keep the miss, and what it is asked again for has other names here
  // (`lib/host/feature.ts`): nothing brings the parser back but a reload. Not a new version's.
  "a network that dropped is no new version, and is asked over once": async (page, { context }) => {
    await page.goto(url);
    await opened(page);
    await context.setOffline(true);
    await choose(page, "Mermaid to diagram");
    await page.getByRole("dialog").getByRole("alert").waitFor();
    await context.setOffline(false);
    asked = asked.filter((path) => path.startsWith("page "));
    for (const node of ["B", "C", "D", "E"]) {
      await page.getByRole("dialog").getByRole("textbox").fill(`flowchart TD\n A-->${node}`);
      await page.waitForTimeout(1200);
      same("called a new version", await page.getByText(NEW_VERSION).count(), 0);
    }
    await inDialog(page, /^Insert/)
      .or(page.getByRole("dialog").getByText(COULD_NOT))
      .waitFor();
    // Asked for by its own address and by another one, or by its own alone.
    const copies = asked.filter((path) => path === mermaid).length;
    if (copies > 2) throw new Error(`the parser was fetched ${copies} times`);
    same("pages loaded", documents(), 1);
  },
  "a missed story says so beside it, and opens once it is back": async (page) => {
    await page.goto(`${url}gallery`);
    const card = page.getByRole("button", { name: /Mia & Pip go around the world/ });
    await card.waitFor({ timeout: OPENS_MS });
    missed = (path) => path === story;
    await card.click();
    await said(page, NEW_VERSION);
    missed = () => false;
    await card.click();
    await opened(page);
    same("pages loaded", documents(), 1);
  },
  "a missed template says so in its window, makes no drawing, and opens once it is back": async (
    page,
  ) => {
    await page.goto(url);
    await opened(page);
    const before = { address: page.url(), drawings: await drawings(page) };
    await choose(page, "Templates…");
    await inDialog(page, /^Flowchart: something is found/).click();
    missed = (path) => path === template;
    for (const choice of ["Open as a new drawing", "Add to this drawing"]) {
      await inDialog(page, choice).click();
      await said(page.getByRole("dialog").getByRole("alert"), NEW_VERSION);
      await inDialog(page, "Reload").waitFor();
      same("the window stays", await inDialog(page, choice).isVisible(), true);
    }
    same("the template was asked for", asked.includes(template), true);
    same("where she is", page.url(), before.address);
    same("drawings kept", await drawings(page), before.drawings);
    missed = () => false;
    await inDialog(page, "Open as a new drawing").click();
    await page.waitForURL((to) => to.href !== before.address);
    await opened(page);
    // Without this, a count that never moves would say that none was made.
    same("drawings kept, with this one", await drawings(page), before.drawings + 1);
    same("pages loaded", documents(), 1);
  },
};

let failed = false;
for (const [name, browser] of Object.entries({ chromium, firefox, webkit })) {
  const running = await browser.launch();
  for (const [what, check] of Object.entries(CHECKS)) {
    missed = broken = () => false;
    held = () => undefined;
    asked = [];
    const context = await running.newContext({ locale: "en-US" });
    const page = await context.newPage();
    page.setDefaultTimeout(10_000);
    const thrown = [];
    const refused = [];
    const leaving = watchLeaving(page);
    page.on("pageerror", (error) => {
      const file = refusedFile(error, url);
      if (file !== null) refused.push(file);
      if (file !== null && leaving()) return;
      thrown.push(error.message.split("\n")[0]);
    });
    try {
      await check(page, { context, name, thrown, refused });
      if (thrown.length > 0) throw new Error(`the page threw: ${thrown.join(" | ")}`);
      console.log(`ok   ${name}: ${what}`);
    } catch (error) {
      failed = true;
      const why = [...error.message.split("\n").filter(Boolean).slice(0, 3), ...thrown];
      console.error(`FAIL ${name}: ${what}\n       ${why.join("\n       ")}`);
    }
    await context.close();
  }
  await running.close();
}
server.close();
process.exit(failed ? 1 : 0);
