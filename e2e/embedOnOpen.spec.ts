import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { boardServer, camera, openBoard, relay, type Board, type SceneElement } from "./board.ts";

/**
 * A board that already holds an embed shows it as it opens, with nobody touching the board.
 *
 * `embed.spec.ts` puts its embeds on a board that is open, which reports the change and
 * places the page. A board *opened* with one reports nothing — the page handed the scene in —
 * and its embeds were asked for before the canvas had taken it: an empty box until the
 * first pan. Nothing here moves the pointer or the camera before it has looked.
 */

const IFRAME = 'iframe[title="Embedded page"]';

const STYLE = {
  angle: 0,
  strokeColor: "#1e1e1e",
  backgroundColor: "transparent",
  fillStyle: "solid",
  strokeWidth: 2,
  strokeStyle: "solid",
  roughness: 0,
  opacity: 100,
  roundness: null,
  seed: 1,
  groupIds: [],
  version: 1,
  versionNonce: 1,
  updated: 0,
  isDeleted: false,
};

type Saved = SceneElement & Record<string, unknown>;

const VIDEO: Saved = {
  ...STYLE,
  id: "video",
  type: "embed",
  x: 500,
  y: 220,
  width: 480,
  height: 270,
  embedUrl: "https://www.youtube.com/embed/dQw4w9WgXcQ?enablejsapi=1",
};
/** The room's chat, pinned: an embed whose box the page fills itself. */
const CHAT: Saved = { ...VIDEO, id: "chat", embedUrl: "hydrawn:chat" };
const FRAME: Saved = {
  ...STYLE,
  id: "scene",
  type: "frame",
  x: 460,
  y: 180,
  width: 560,
  height: 350,
  name: "One",
};

/** No spec reaches the network: the player is answered here, and the loads are counted. */
async function stubPlayer(page: Page): Promise<{ loads: number }> {
  const seen = { loads: 0 };
  await page.route(/^https:\/\/www\.youtube\.com\//, async (route) => {
    seen.loads += 1;
    await route.fulfill({ status: 200, contentType: "text/html", body: "<p>player</p>" });
  });
  return seen;
}

/** The page is on screen, over the box the engine says it has. */
async function expectShown(board: Board): Promise<void> {
  const { page } = board;
  await expect(page.locator(".embed-frame"), "the embed's page is not on screen").toHaveCount(1);
  await expect(page.frameLocator(IFRAME).locator("p")).toHaveText("player");
  const { shown, said } = await page.evaluate(() => {
    const canvas = document.querySelector("canvas")!.getBoundingClientRect();
    const box = document.querySelector(".embed-frame")!.getBoundingClientRect();
    const [frame] = JSON.parse(window.__drawEngine!.embedFramesJson()) as {
      x: number;
      y: number;
      width: number;
      height: number;
    }[];
    return {
      shown: [box.x - canvas.x, box.y - canvas.y, box.width, box.height],
      said: [frame!.x, frame!.y, frame!.width, frame!.height],
    };
  });
  shown.forEach((value, i) => expect(value).toBeCloseTo(said[i]!, 0));
}

test("a board opened with an embed on it shows the page, untouched", async ({ page }) => {
  await stubPlayer(page);
  await expectShown(await openBoard(page, "e2e", { scene: [VIDEO] }));
});

/**
 * The first report of the board's size also places the embeds, and would hide an opening
 * that does not: kept from the page here, what is left is the opening's own read.
 */
test("the opening places the page by itself, before any size is reported", async ({ page }) => {
  await page.addInitScript(() => {
    window.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
  });
  await stubPlayer(page);
  await expectShown(await openBoard(page, "e2e", { scene: [VIDEO] }));
});

test("and with the embed in a frame", async ({ page }) => {
  await stubPlayer(page);
  await expectShown(
    await openBoard(page, "e2e", { scene: [FRAME, { ...VIDEO, frameId: FRAME.id }] }),
  );
});

test("the chat pinned on a board is there as it opens", async ({ page }) => {
  await openBoard(page, "e2e", { scene: [CHAT] });
  await expect(
    page.locator('.embed-frame [data-panel="chat"]'),
    "the pinned chat is not on screen",
  ).toHaveCount(1);
});

test("a reload shows the page again", async ({ page }) => {
  const player = await stubPlayer(page);
  const board = await openBoard(page, "e2e", { scene: [VIDEO] });
  const before = player.loads;
  await page.reload();
  await page.waitForFunction(() => window.__drawEngine !== undefined);
  await expectShown(board);
  expect(player.loads).toBeGreaterThan(before);
});

test("someone who opens the shared link sees the page too", async ({ page, browser }) => {
  const live = relay();
  const server = boardServer();
  server.merge([VIDEO]);
  await stubPlayer(page);
  await openBoard(page, "e2e", { live: live.join, server });
  await expect.poll(() => new URL(page.url()).hash).toMatch(/^#room=/);
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    const guest = await context.newPage();
    await stubPlayer(guest);
    const hash = new URL(page.url()).hash;
    // Looked at behind the invitation: joining the room may bring a patch, which places it.
    await expectShown(
      await openBoard(guest, "e2e", { live: live.join, server, hash, joinAs: false }),
    );
  } finally {
    await context.close();
  }
});

test("presented straight after it opened, the page is on the slide", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await stubPlayer(page);
  const board = await openBoard(page, "e2e", {
    scene: [FRAME, { ...VIDEO, frameId: FRAME.id }],
  });
  const before = await camera(page);
  await page.keyboard.press("Control+Alt+p");
  await expect(page.getByRole("group", { name: "Presentation controls" })).toBeVisible();
  await expect.poll(async () => (await camera(page)).scale).not.toBe(before.scale);
  await expectShown(board);
});

test("an embed out of sight is not loaded until it is looked at", async ({ page }) => {
  const player = await stubPlayer(page);
  await openBoard(page, "e2e", { scene: [{ ...VIDEO, x: 9000 }] });
  // Two frames past the opening: the embeds have been asked for by then.
  await page.evaluate(
    () =>
      new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(null)))),
  );
  await expect(page.locator(".embed-frame")).toHaveCount(0);
  expect(player.loads).toBe(0);

  await page.evaluate(() => window.__drawEngine!.panBy(-8500, 0));
  await expect(page.locator(".embed-frame")).toHaveCount(1);
});

/**
 * A larger window is a look at more of the board with the camera where it was: neither the
 * camera nor the scene has anything to report, and the page was an empty box until a pan.
 */
for (const [what, before, after] of [
  ["a window made larger", { width: 700, height: 600 }, { width: 1400, height: 800 }],
  ["a phone turned on its side", { width: 390, height: 844 }, { width: 844, height: 390 }],
] as const) {
  test(`${what} shows the page of an embed it brings into view`, async ({ page }) => {
    const player = await stubPlayer(page);
    await page.setViewportSize(before);
    const board = await openBoard(page, "e2e", { scene: [{ ...VIDEO, x: before.width + 60 }] });
    await expect(page.locator(".embed-frame")).toHaveCount(0);
    expect(player.loads).toBe(0);
    const held = await camera(page);

    await page.setViewportSize(after);

    await expectShown(board);
    expect(await camera(page)).toEqual(held);
  });
}
