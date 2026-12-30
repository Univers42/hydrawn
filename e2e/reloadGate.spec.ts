import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  OPEN_CANVAS,
  openBoard,
  patchedElements,
  pickTool,
  relay,
  sceneElements,
  selection,
  type Board,
} from "./board.ts";
import {
  aheadNotice,
  BEHIND,
  behindNotice,
  buildAt,
  buildBeforeTheNumber,
  comeBack,
  NEWER,
  OURS,
  siteServes,
  stoppedNotice,
} from "./formats.ts";
import { needsRecorder } from "./voice.ts";

/**
 * A tab older than the site stops editing, and says so (`lib/reloadGate.ts`,
 * `docs/collaboration.md` › "A tab older than the app").
 *
 * An older build drops the fields it does not know when it opens a board, and its next
 * save writes the elements back without them. So the tab asks which build the site serves
 * when the person comes back to it and every five minutes, and once it is behind nothing
 * it holds changes and nothing leaves it.
 */

const AT = { x: OPEN_CANVAS.left + 60, y: OPEN_CANVAS.top + 60 };

async function drag(board: Board, from: { x: number; y: number }, by = 120): Promise<void> {
  const { page, box } = board;
  await page.mouse.move(box.x + from.x, box.y + from.y);
  await page.mouse.down();
  await page.mouse.move(box.x + from.x + by, box.y + from.y + by, { steps: 6 });
  await page.mouse.up();
}

/** A rectangle on the board, saved. */
async function drawn(board: Board): Promise<void> {
  await pickTool(board.page, "Rectangle");
  await drag(board, AT);
  await expect.poll(() => saves(board.page)).toBe(1);
}

/** How many elements this page has sent to be saved. */
const saves = async (page: Page): Promise<number> => (await patchedElements(page)).length;
/** Past the autosave's debounce (800 ms) and then some: a save would have left by now. */
const pastTheDebounce = (page: Page): Promise<void> => page.waitForTimeout(1_500);

test("a tab behind the site moves nothing, saves nothing, says so and offers Reload", async ({
  page,
}) => {
  const board = await openBoard(page);
  await drawn(board);
  const before = await sceneElements(page);
  const saved = await saves(page);

  await siteServes(page, NEWER);
  await comeBack(page);
  await expect(behindNotice(page)).toBeVisible();

  // The rectangle's own top edge, with the tool that drew it put away.
  await drag(board, { x: AT.x + 60, y: AT.y });
  await page.keyboard.press("r");
  await drag(board, { x: AT.x + 250, y: AT.y + 200 });
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Delete");
  await page.keyboard.press("ControlOrMeta+z");
  await pastTheDebounce(page);
  expect(await sceneElements(page), "the board changed under a tab that is behind").toEqual(before);
  expect(await saves(page), "a save left a tab that is behind").toBe(saved);

  // Reload brings the new build, and it edits.
  await siteServes(page, OURS);
  await Promise.all([
    page.waitForEvent("load"),
    behindNotice(page).getByRole("button", { name: "Reload" }).click(),
  ]);
  await page.waitForFunction(() => window.__drawEngine !== undefined);
  await expect(behindNotice(page)).toHaveCount(0);
  await pickTool(page, "Rectangle");
  await drag(board, AT);
  await expect.poll(async () => (await sceneElements(page)).length).toBe(1);
});

test("a tab nobody leaves asks every five minutes", async ({ page }) => {
  await page.clock.install();
  await openBoard(page);
  let asked = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/format.json")) asked += 1;
  });
  await siteServes(page, OURS);
  await page.clock.runFor("04:50");
  expect(asked).toBe(0);
  await page.clock.runFor("00:15");
  await expect.poll(() => asked).toBe(1);
  await expect(behindNotice(page)).toHaveCount(0);

  await siteServes(page, NEWER);
  await page.clock.runFor("05:00");
  await expect(behindNotice(page)).toBeVisible();
});

test("the words she was typing and the shape she had just drawn are kept and saved", async ({
  page,
}) => {
  const board = await openBoard(page);
  await pickTool(page, "Rectangle");
  await drag(board, AT);
  await pickTool(page, "Text");
  await page.mouse.click(board.box.x + AT.x + 300, board.box.y + AT.y + 200);
  await page.keyboard.type("half a sentence");

  await siteServes(page, NEWER);
  await comeBack(page);
  await expect(behindNotice(page)).toBeVisible();
  // A key meant for the text does not press the button that reloads.
  await page.keyboard.press("Space");
  await page.keyboard.press("Enter");

  await expect
    .poll(async () => (await patchedElements(page)).find(({ type }) => type === "text")?.text)
    .toBe("half a sentence");
  expect((await patchedElements(page)).some(({ type }) => type === "rectangle")).toBe(true);
  await expect(page.getByRole("textbox", { name: "Text editor" })).toHaveCount(0);
  await expect(behindNotice(page)).toBeVisible();
});

test("a move under way when the tab learns of it ends there, saved, and nothing stays held", async ({
  page,
}) => {
  const board = await openBoard(page);
  await drawn(board);
  const [before] = await sceneElements(page);
  const { box } = board;
  await page.mouse.move(box.x + AT.x + 60, box.y + AT.y);
  await page.mouse.down();
  await page.mouse.move(box.x + AT.x + 100, box.y + AT.y + 80, { steps: 4 });
  // Under way: the engine has taken it this far.
  await expect.poll(async () => (await sceneElements(page))[0]!.x).toBe(before!.x + 40);
  await siteServes(page, NEWER);
  await comeBack(page);
  await expect(behindNotice(page)).toBeVisible();
  await page.mouse.move(box.x + AT.x + 200, box.y + AT.y + 160, { steps: 4 });
  await page.mouse.up();
  await pastTheDebounce(page);
  const [after] = await sceneElements(page);
  expect([after!.x - before!.x, after!.y - before!.y], "where Escape would have left it").toEqual([
    40, 80,
  ]);
  expect((await patchedElements(page)).at(-1), "not what was saved").toMatchObject({
    x: after!.x,
    y: after!.y,
  });
  expect(await selection(page)).toEqual([]);
});

/** A newer build has saved the board: the server refuses this one's saves. How many so far. */
async function serverRefuses(page: Page): Promise<() => number> {
  let refused = 0;
  await page.route("**/v1/boards/*/elements", async (route) => {
    refused += 1;
    await route.fulfill({
      status: 422,
      json: { error: { code: "older_app", message: "saved by a newer build" } },
    });
  });
  return () => refused;
}

test("a save the server refuses as older stops the tab, whatever the site answers", async ({
  page,
}) => {
  const board = await openBoard(page);
  await siteServes(page, OURS);
  const refused = await serverRefuses(page);
  await pickTool(page, "Rectangle");
  await drag(board, AT);
  await expect(behindNotice(page)).toBeVisible();
  await pastTheDebounce(page);
  expect(refused(), "asked again after a final answer").toBe(1);
  // What she drew last is nowhere but on this screen, and Reload is what loses it.
  await expect(behindNotice(page)).toContainText("Your last changes could not be saved.");
});

test("a last save the server drops is tried again until it lands", async ({ page }) => {
  const board = await openBoard(page);
  let tries = 0;
  // A release: the API is restarting as the site gets the new build.
  await page.route("**/v1/boards/*/elements", async (route) => {
    tries += 1;
    if (tries <= 2) {
      await route.fulfill({
        status: 503,
        json: { error: { code: "down", message: "restarting" } },
      });
    } else await route.fallback();
  });
  await pickTool(page, "Rectangle");
  await drag(board, AT);
  await siteServes(page, NEWER);
  await comeBack(page);
  await expect(behindNotice(page)).toContainText(
    "Your last changes are not saved yet. Trying again.",
  );
  await expect
    .poll(async () => (await patchedElements(page)).map(({ type }) => type), { timeout: 10_000 })
    .toEqual(["rectangle"]);
  await expect(behindNotice(page)).not.toContainText("Your last changes");
  await expect(behindNotice(page).getByRole("button", { name: "Reload" })).toBeEnabled();
});

test.describe("a recording under way", () => {
  const inspector = (page: Page) => page.getByRole("complementary", { name: "Style inspector" });
  const pill = (page: Page) => page.getByRole("status", { name: /^Recording, / });

  async function record(page: Page): Promise<void> {
    await needsRecorder(page);
    await page.getByRole("button", { name: "Board panel", exact: true }).click();
    await inspector(page).getByRole("button", { name: "Record the board" }).click();
    await expect(pill(page)).toBeVisible();
    await page.waitForTimeout(1_200);
  }

  test("ends with the tab, and is kept past the reload", async ({ page }) => {
    await drawn(await openBoard(page, "rec"));
    await record(page);
    await siteServes(page, NEWER);
    await comeBack(page);
    await expect(behindNotice(page)).toBeVisible();
    await expect(pill(page), "still recording, with its Stop out of reach").toHaveCount(0);

    await siteServes(page, OURS);
    await Promise.all([
      page.waitForEvent("load"),
      behindNotice(page).getByRole("button", { name: "Reload" }).click(),
    ]);
    await page.waitForFunction(() => window.__drawEngine !== undefined);
    await page.getByRole("button", { name: "Board panel", exact: true }).click();
    await expect(
      inspector(page).getByRole("list", { name: "Recordings" }).getByRole("listitem"),
    ).toHaveCount(1);
  });

  test("this browser has no room for is offered for download first", async ({ page }) => {
    await page.addInitScript(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (...given: Parameters<typeof put>) {
        if (this.name === "recordings") throw new DOMException("full", "QuotaExceededError");
        return put.apply(this, given);
      };
    });
    await drawn(await openBoard(page, "rec"));
    await record(page);
    await siteServes(page, NEWER);
    await comeBack(page);
    const notice = behindNotice(page);
    await expect(notice).toContainText("Download it before you reload.");
    const downloading = page.waitForEvent("download");
    await notice.getByRole("button", { name: "Download" }).click();
    expect((await downloading).suggestedFilename()).toMatch(/\.(webm|mp4)$/);
  });
});

test("what was open over the board is shut, and the bars look out of reach", async ({ page }) => {
  await openBoard(page);
  await page.getByRole("button", { name: "Open main menu" }).click();
  const menu = page.getByRole("menu", { name: "Main menu" });
  await expect(menu).toBeVisible();
  const tools = page.getByRole("toolbar", { name: "Drawing tools" });
  const shown = () =>
    tools
      .getByRole("button")
      .first()
      .evaluate((tool) => Number(getComputedStyle(tool).opacity));
  expect(await shown()).toBe(1);

  await siteServes(page, NEWER);
  await comeBack(page);
  await expect(behindNotice(page)).toBeVisible();
  await expect(menu, "open, and out of reach of its own close").toHaveCount(0);
  expect(await shown()).toBeLessThan(0.6);
});

/** Reload, pressed on the bar, and the page that comes back. */
async function pressReload(page: Page): Promise<void> {
  await Promise.all([
    page.waitForEvent("load"),
    stoppedNotice(page).getByRole("button", { name: "Reload" }).click(),
  ]);
  await page.waitForFunction(() => window.__drawEngine !== undefined);
}

/** What a tab says once Reload has already brought this same build back. */
const notYetNotice = (page: Page) =>
  stoppedNotice(page).filter({ hasText: "the new version is not here yet" });

test("Reload that brings the same build back says so, and does not ask the same again", async ({
  page,
}) => {
  await openBoard(page);
  await siteServes(page, NEWER);
  await comeBack(page);
  await pressReload(page);
  await comeBack(page);
  await expect(notYetNotice(page)).toContainText("Try again in a minute.");
  await expect(notYetNotice(page).getByRole("button", { name: "Reload" })).toBeEnabled();
});

test("once the site has said this build is current, a later stop asks for Reload afresh", async ({
  page,
}) => {
  await openBoard(page);
  await siteServes(page, NEWER);
  await comeBack(page);
  await pressReload(page);
  // The release was taken back; the next one comes later.
  await siteServes(page, OURS);
  const answered = page.waitForResponse("**/format.json");
  await comeBack(page);
  await answered;
  await expect(stoppedNotice(page)).toHaveCount(0);
  await siteServes(page, NEWER);
  // The question under way is joined, not asked again: come back until the new answer is in.
  await expect(async () => {
    await comeBack(page);
    await expect(stoppedNotice(page)).toBeVisible({ timeout: 500 });
  }).toPass();
  await expect(behindNotice(page)).toBeVisible();
});

/**
 * A build that is not out yet has saved the board. The site serves this one, and says so
 * when asked; the server refuses its saves all the same, and Reload cannot help.
 */
test("a server that refuses again after Reload is not answered with the same Reload", async ({
  page,
}) => {
  const board = await openBoard(page);
  await siteServes(page, OURS);
  await serverRefuses(page);
  await pickTool(page, "Rectangle");
  await drag(board, AT);
  await expect(behindNotice(page)).toBeVisible();
  await pressReload(page);

  const answered = page.waitForResponse("**/format.json");
  await comeBack(page);
  await answered;
  await expect(stoppedNotice(page), "nothing has refused her yet").toHaveCount(0);
  await pickTool(page, "Rectangle");
  await drag(board, AT);
  await expect(notYetNotice(page)).toBeVisible();
});

/**
 * The day this ships, and the day the next field does: a tab from before builds had a
 * number, which nothing can stop, in a room with a newer one.
 */
for (const [ours, taken] of [
  [1, true],
  [2, false],
] as const) {
  test(`a friend's tab from before the number, and one at ${ours}: ${taken ? "drawn together" : "told why not"}`, async ({
    page,
    browser,
  }) => {
    const live = relay();
    await buildBeforeTheNumber(page);
    const friend = await openBoard(page, "e2e", { live: live.join });
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const newer = await context.newPage();
    await buildAt(newer, ours);
    await openBoard(newer, "e2e", { live: live.join, hash: new URL(page.url()).hash });

    await pickTool(page, "Rectangle");
    await drag(friend, AT);
    const told = newer.getByText("Someone here has an older tab open", { exact: false });
    if (taken) {
      await expect.poll(async () => (await sceneElements(newer)).length).toBe(1);
      await expect(told).toHaveCount(0);
    } else {
      await expect(told).toBeVisible();
      await expect(told).toContainText("Ask them to reload.");
      expect(await sceneElements(newer)).toEqual([]);
    }
    await expect(behindNotice(page)).toHaveCount(0);
    await context.close();
  });
}

test("a site that does not answer, or answers with its page, stops nobody", async ({ page }) => {
  const board = await openBoard(page);
  let asked = 0;
  const answers = [
    { status: 200, contentType: "text/html", body: "<!doctype html><title>Hydrawn</title>" },
    { status: 503, contentType: "application/json", body: '{"format":9}' },
    { status: 200, contentType: "application/json", body: '{"format":"9"}' },
    { status: 200, contentType: "application/json", body: "null" },
  ];
  await page.route("**/format.json", async (route) => {
    const answer = answers[asked];
    asked += 1;
    if (answer) await route.fulfill(answer);
    else await route.abort();
  });
  for (let times = 1; times <= answers.length + 1; times += 1) {
    // Again until it is asked: a question joins the one before while that is unanswered.
    await expect(async () => {
      if (asked < times) await comeBack(page);
      expect(asked).toBe(times);
    }).toPass();
  }
  await drawn(board);
  await expect(behindNotice(page)).toHaveCount(0);
});

test("a show is not interrupted: the sentence waits for its end", async ({ page }) => {
  const board = await openBoard(page);
  await drawn(board);
  await page.keyboard.press("ControlOrMeta+Alt+p");
  const bar = page.getByRole("group", { name: "Presentation controls" });
  await expect(bar).toBeVisible();
  const asked = page.waitForResponse("**/format.json");
  await siteServes(page, NEWER);
  await comeBack(page);
  await asked;
  await page.waitForTimeout(300);
  await expect(behindNotice(page)).toHaveCount(0);

  await bar.getByRole("button", { name: "Exit presentation" }).click();
  await expect(behindNotice(page)).toBeVisible();
});

for (const released of [true, false]) {
  test(`someone on a newer build joins, ${released ? "which the site serves: this tab stops" : "which is not out yet: this tab goes on, and says so"}`, async ({
    page,
    browser,
  }) => {
    const live = relay();
    const board = await openBoard(page, "e2e", { live: live.join });
    await drawn(board);
    const saved = await saves(page);
    if (released) await siteServes(page, NEWER);
    await expect(behindNotice(page)).toHaveCount(0);

    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const theirs = await context.newPage();
    await buildAt(theirs, NEWER);
    const newer = await openBoard(theirs, "e2e", {
      live: live.join,
      hash: new URL(page.url()).hash,
    });
    await expect(released ? behindNotice(page) : aheadNotice(page)).toBeVisible();
    await expect(aheadNotice(page)).toHaveCount(released ? 0 : 1);
    await expect(stoppedNotice(page)).toHaveCount(released ? 1 : 0);
    await expect(stoppedNotice(theirs), "the newer one goes on").toHaveCount(0);

    const theirTypes = async () => (await sceneElements(theirs)).map(({ type }) => type);
    const before = (await theirTypes()).length;
    await pickTool(theirs, "Ellipse");
    await drag(newer, { x: AT.x + 300, y: AT.y + 200 });
    await expect.poll(async () => (await theirTypes()).slice(before)).toEqual(["ellipse"]);
    await pastTheDebounce(page);
    expect(
      (await sceneElements(page)).map(({ type }) => type),
      "theirs, taken by a tab that drops what it does not know",
    ).toEqual(["rectangle"]);
    expect(await saves(page)).toBe(saved);

    if (!released) {
      await pickTool(page, "Diamond");
      await drag(board, { x: AT.x + 300, y: AT.y + 60 });
      await expect.poll(async () => (await patchedElements(page)).at(-1)?.type).toBe("diamond");
    }
    await context.close();
  });
}

test("someone who joins a room of newer builds is the one who stops", async ({ page, browser }) => {
  const live = relay();
  await buildAt(page, NEWER);
  await openBoard(page, "e2e", { live: live.join });

  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const theirs = await context.newPage();
  await siteServes(theirs, NEWER);
  await openBoard(theirs, "e2e", { live: live.join, hash: new URL(page.url()).hash });
  await expect(behindNotice(theirs)).toBeVisible();
  await expect(behindNotice(page)).toHaveCount(0);
  await context.close();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test("the sentence and its button are on the screen", async ({ page }) => {
    await openBoard(page);
    await siteServes(page, NEWER);
    await comeBack(page);
    const notice = behindNotice(page);
    await expect(notice).toBeVisible();
    for (const part of [notice, notice.getByRole("button", { name: "Reload" })]) {
      const at = (await part.boundingBox())!;
      expect(at.x).toBeGreaterThanOrEqual(0);
      expect(at.x + at.width).toBeLessThanOrEqual(360);
      expect(at.y).toBeGreaterThanOrEqual(0);
    }
  });
});

test.describe("in a browser set to French", () => {
  test.use({ locale: "fr-FR" });

  test("the sentence and its button are in French", async ({ page }) => {
    await openBoard(page);
    await siteServes(page, NEWER);
    await comeBack(page);
    const notice = page.getByRole("alert").filter({
      hasText: "Cet onglet est plus ancien que l'application. Rechargez la page pour modifier.",
    });
    await expect(notice).toBeVisible();
    await expect(notice.getByRole("button", { name: "Recharger" })).toBeVisible();
    await expect(page.getByText(BEHIND)).toHaveCount(0);
  });
});
