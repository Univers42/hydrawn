import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  boardServer,
  invitation,
  OPEN_CANVAS,
  openBoard,
  pickTool,
  rectangleElement,
  relay,
  type Board,
  type SceneElement,
} from "./board.ts";
import { SCENE_ID, sceneFrame, tracing } from "./traceCard.ts";

/**
 * What the page says of a board that has just opened, with nobody touching it.
 *
 * The engine is handed to the page before the board is in it, and a scene the page hands in
 * is not reported back: what the page read as the engine arrived was read of an empty board
 * and stood until the first pan or edit. `embedOnOpen.spec.ts` holds the same for embeds.
 */

/** A shape far to the right of any window: the board opens on nothing. */
const FAR = rectangleElement("far", 9000, 300);

const back = (page: Page) => page.getByRole("button", { name: "Scroll back to content" });

const TRACED = [
  sceneFrame(),
  {
    ...sceneFrame("card"),
    type: "image",
    name: undefined,
    frameId: SCENE_ID,
    dataUrl:
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    underlay: true,
    locked: true,
    opacity: 30,
  },
] as unknown as SceneElement[];

test("a board opened away from what is on it offers the way back, untouched", async ({ page }) => {
  await openBoard(page, "e2e", { scene: [FAR] });
  await expect(back(page), "nothing on screen, and no way back to it").toBeVisible();

  await back(page).click();
  await expect(back(page)).toHaveCount(0);
});

/**
 * The first report of the board's size reads it too, and would hide an opening that does
 * not: kept from the page here, what is left is the opening's own read.
 */
test("the opening reads the board by itself, before any size is reported", async ({ page }) => {
  await page.addInitScript(() => {
    window.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
  });
  await openBoard(page, "e2e", { scene: [FAR] });
  await expect(back(page), "nothing on screen, and no way back to it").toHaveCount(1);
});

test("and so does one that is reloaded", async ({ page }) => {
  await openBoard(page, "e2e", { scene: [FAR] });
  await page.reload();
  await page.waitForFunction(() => window.__drawEngine !== undefined);
  await expect(back(page), "nothing on screen, and no way back to it").toBeVisible();
});

test("and so does the shared link, to whoever opens it", async ({ page, browser }) => {
  const live = relay();
  const server = boardServer();
  server.merge([FAR]);
  await openBoard(page, "e2e", { live: live.join, server });
  await expect.poll(() => new URL(page.url()).hash).toMatch(/^#room=/);
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    const guest = await context.newPage();
    const hash = new URL(page.url()).hash;
    await openBoard(guest, "e2e", { live: live.join, server, hash, joinAs: false });
    // Behind the invitation: joining the room may bring a patch, or a camera with it.
    await expect(invitation(guest)).toBeVisible();
    await expect(
      guest.locator('button[aria-label="Scroll back to content"]'),
      "nothing on screen, and no way back to it",
    ).toHaveCount(1);
  } finally {
    await context.close();
  }
});

test("a board opened on what is on it offers no way back", async ({ page }) => {
  await openBoard(page, "e2e", { scene: [rectangleElement("near", 600, 300)] });
  await expect(back(page)).toHaveCount(0);
});

/** A window made larger or smaller moves neither the camera nor anything on the board. */
test("the way back goes as a larger window brings the board into sight, and returns", async ({
  page,
}) => {
  const [small, large] = [
    { width: 1100, height: 700 },
    { width: 1500, height: 800 },
  ];
  await page.setViewportSize(small);
  await openBoard(page, "e2e", { scene: [rectangleElement("edge", 1200, 300)] });
  await expect(back(page)).toBeVisible();

  await page.setViewportSize(large);
  await expect(back(page), "the board is in sight").toHaveCount(0);
  await page.setViewportSize(small);
  await expect(back(page), "the board is out of sight again").toBeVisible();
});

/** A rectangle, drawn where the board is in sight. */
async function drawInSight({ page, box }: Board): Promise<void> {
  await pickTool(page, "Rectangle");
  await page.mouse.move(box.x + OPEN_CANVAS.left + 60, box.y + OPEN_CANVAS.top + 60);
  await page.mouse.down();
  await page.mouse.move(box.x + OPEN_CANVAS.left + 260, box.y + OPEN_CANVAS.top + 200, {
    steps: 5,
  });
  await page.mouse.up();
}

test("the way back goes as something is drawn in sight, and returns as it is deleted", async ({
  page,
}) => {
  const board = await openBoard(page, "e2e", { scene: [FAR] });
  await expect(back(page)).toBeVisible();

  await drawInSight(board);
  await expect(back(page), "what was drawn is in sight").toHaveCount(0);
  await page.keyboard.press("Delete");
  await expect(back(page), "nothing is in sight again").toBeVisible();
});

test("and as someone else draws there, and deletes it", async ({ page, browser }) => {
  const live = relay();
  const server = boardServer();
  server.merge([FAR]);
  const board = await openBoard(page, "e2e", { live: live.join, server });
  await expect.poll(() => new URL(page.url()).hash).toMatch(/^#room=/);
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    const guest = await context.newPage();
    const hash = new URL(page.url()).hash;
    await openBoard(guest, "e2e", { live: live.join, server, hash });
    await expect(back(guest)).toBeVisible();

    await drawInSight(board);
    await expect(back(guest), "what someone drew is in sight").toHaveCount(0);
    await page.keyboard.press("Delete");
    await expect(back(guest), "nothing is in sight again").toBeVisible();
  } finally {
    await context.close();
  }
});

test("the tracing picture of a board just opened is hidden by its key", async ({ page }) => {
  await openBoard(page, "e2e", { scene: TRACED });
  expect((await tracing(page)).shown).toBe(true);
  await page.keyboard.press("Alt+t");
  await expect
    .poll(async () => (await tracing(page)).shown, "Alt+T did nothing on a board just opened")
    .toBe(false);
});

test("and by the palette", async ({ page }) => {
  await openBoard(page, "e2e", { scene: TRACED });
  await page.keyboard.press("Control+/");
  await page.getByRole("combobox", { name: "Command palette" }).fill("tracing pictures");
  await expect(
    page.getByRole("option", { name: /^Show or hide the tracing pictures/ }),
    "the palette does not know of the picture",
  ).toBeVisible();
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await tracing(page)).shown).toBe(false);
});
