import type { Browser, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  camera,
  openBoard,
  rectangleElement,
  relay,
  sceneElements,
  shownZoomPercent,
  waitForCameraStable,
  wheelAt,
  type Board,
  type SceneElement,
} from "./board.ts";
import { boardPanel, filmProgress, openDownload } from "./film.ts";
import { aiRelay, type Bridge } from "./public/aiLink.ts";

/**
 * What the page places by the camera — the zoom's figure, the scenes' numbers, the others'
 * cursors and what they are told of ours — once a video has been made, when the window had
 * another size meanwhile.
 *
 * While its pictures are taken the engine looks through the film's camera, and it gives the
 * board's back without a word. A presentation fits its slide to the window again when the
 * window is resized, and a video is made in one that nobody watches: that fit moved the
 * film's camera, was reported as any move is, and the page went by it from then on.
 */

const FRAME = { x: 380, y: 160 };

const sceneOf = (hold: number): SceneElement =>
  ({
    ...rectangleElement("scene", FRAME.x, FRAME.y),
    type: "frame",
    width: 280,
    height: 160,
    name: "One",
    scene: { hold },
  }) as SceneElement;

/** Long enough to be still in the making whenever it is cancelled. */
const LONG = 400_000;

interface Spot {
  x: number;
  y: number;
}

/** Where what `selector` finds is on the canvas, in whole pixels. */
const placeOf = (page: Page, selector: string): Promise<Spot[]> =>
  page.evaluate((selector) => {
    const canvas = document.querySelector("canvas")!.getBoundingClientRect();
    return [...document.querySelectorAll(selector)].map((found) => {
      const box = found.getBoundingClientRect();
      return { x: Math.round(box.x - canvas.x), y: Math.round(box.y - canvas.y) };
    });
  }, selector);

const badges = (page: Page): Promise<Spot[]> => placeOf(page, ".path-badge");
/** A scene's number is set 6 px into its frame's corner (`.path-badge`). */
const ON_THE_FRAME = [{ x: FRAME.x + 6, y: FRAME.y + 6 }];

const download = (page: Page) =>
  boardPanel(page).getByRole("button", { name: "Download the video", exact: true });

/** Presses the button, and is back once the video's pictures are being taken. */
async function filmed(page: Page): Promise<void> {
  await download(page).click();
  const bar = filmProgress(page).getByRole("progressbar");
  await expect(bar).toBeVisible();
  // The first figure is a hundredth of a long film, which a busy machine takes its time over.
  await expect
    .poll(async () => Number(await bar.getAttribute("aria-valuenow")), { timeout: 40_000 })
    .toBeGreaterThan(0);
}

async function startFilm(page: Page): Promise<void> {
  await openDownload(page);
  await filmed(page);
}

/** The window has another size, and whatever that asked for has been done. */
async function resizeWindow(page: Page, width: number, height: number): Promise<void> {
  await page.setViewportSize({ width, height });
  await page.evaluate(
    () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );
}

const cancelFilm = async (page: Page): Promise<void> => {
  await filmProgress(page).getByRole("button", { name: "Cancel" }).click();
  await expect(filmProgress(page)).toHaveCount(0);
};

/** Another person at the same board, from a window of her own. */
async function joinedBy(page: Page, browser: Browser, join: ReturnType<typeof relay>["join"]) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const other = await context.newPage();
  const board = await openBoard(other, "e2e", {
    live: join,
    hash: new URL(page.url()).hash,
    scene: [sceneOf(LONG)],
  });
  return { board, close: () => context.close() };
}

/** The canvas as it stands: a resized window has moved its corner. */
async function onScreen(page: Page): Promise<Board> {
  const canvas = page.locator("canvas").first();
  return { page, canvas, box: (await canvas.boundingBox())! };
}

const pointAt = (board: Board, at: Spot): Promise<void> =>
  board.page.mouse.move(board.box.x + at.x, board.box.y + at.y, { steps: 3 });

const OUTCOMES = [
  { how: "cancelled", hold: LONG, end: cancelFilm },
  {
    how: "made to its end",
    hold: 60_000,
    end: (page: Page) => expect(filmProgress(page)).toHaveCount(0, { timeout: 90_000 }),
  },
  {
    how: "given up by the browser's encoder",
    hold: LONG,
    end: async (page: Page) => {
      await page.evaluate(() => {
        VideoEncoder.prototype.encode = () => {
          throw new Error("no more");
        };
      });
      await expect(filmProgress(page)).toHaveCount(0);
    },
  },
] as const;

for (const { how, hold, end } of OUTCOMES) {
  test(`the zoom and the scene's number are the board's after a video ${how}, in a window resized meanwhile`, async ({
    page,
  }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width: 1000, height: 700 });
    await openBoard(page, "e2e", { scene: [sceneOf(hold)] });
    const held = await camera(page);
    await openDownload(page);
    await expect.poll(() => badges(page)).toEqual(ON_THE_FRAME);

    await startFilm(page);
    await resizeWindow(page, 1500, 800);
    await expect(filmProgress(page), "over before the window was resized").toBeVisible();
    await end(page);

    await expect.poll(() => badges(page), "the scene's number").toEqual(ON_THE_FRAME);
    expect(await shownZoomPercent(page), "the zoom that is shown").toBe(100);
    expect(await camera(page), "the board moved").toEqual(held);

    // And it is hers to move at once.
    await wheelAt(await onScreen(page), { x: 700, y: 600 }, { y: 50 });
    await expect
      .poll(() => badges(page), "the number does not follow a pan")
      .toEqual([{ x: ON_THE_FRAME[0]!.x, y: ON_THE_FRAME[0]!.y - 50 }]);
  });
}

test("two people see each other's cursor where it is after a video made in a window resized meanwhile", async ({
  page,
  browser,
}) => {
  const live = relay();
  await openBoard(page, "e2e", { live: live.join, scene: [sceneOf(LONG)] });
  const { board: other, close } = await joinedBy(page, browser, live.join);
  const theirs = { x: 500, y: 420 };
  await pointAt(other, theirs);
  await expect.poll(() => placeOf(page, ".cursor-wrapper")).toEqual([theirs]);

  await startFilm(page);
  await resizeWindow(page, 1500, 900);
  expect(await placeOf(page, ".cursor-wrapper"), "moved by the film's camera").toEqual([theirs]);
  await expect(
    other.page.getByText("is presenting"),
    "told of a presentation nobody gives",
  ).toHaveCount(0);
  await cancelFilm(page);

  await expect.poll(() => placeOf(page, ".cursor-wrapper"), "their cursor here").toEqual([theirs]);
  const mine = { x: 620, y: 470 };
  await pointAt(await onScreen(page), mine);
  await expect
    .poll(() => placeOf(other.page, ".cursor-wrapper"), "this cursor there")
    .toEqual([mine]);
  await expect(other.page.getByText("is presenting")).toHaveCount(0);
  await close();
});

test("a window resized before the first picture leaves the board where it is, and nobody is told of a show", async ({
  page,
  browser,
}) => {
  const live = relay();
  await openBoard(page, "e2e", { live: live.join, scene: [sceneOf(LONG)] });
  const { board: other, close } = await joinedBy(page, browser, live.join);
  const held = await camera(page);
  await openDownload(page);
  // In the press itself: the board has been made ready for the film, which has not begun.
  const after = await download(page).evaluate((button: HTMLButtonElement) => {
    button.click();
    window.dispatchEvent(new Event("resize"));
    const { x, y, scale } = window.__drawEngine!.camera;
    return { x, y, scale };
  });
  expect(after, "the board went to a slide").toEqual(held);
  await expect(filmProgress(page)).toBeVisible();
  await cancelFilm(page);
  // Said after it on the same wire: once it is here, the show would have been.
  await pointAt(await onScreen(page), { x: 620, y: 470 });
  await expect(other.page.locator(".cursor-wrapper")).toHaveCount(1);
  await expect(other.page.getByText("is presenting")).toHaveCount(0);
  await close();
});

/** The scene a flight goes to, far enough for the flight to last well into the film. */
const FAR = { ...sceneOf(LONG), id: "far", x: 4000, y: 3000, name: "Two" } as SceneElement;

/** Presses a key with the board holding the keys. */
async function pressOnBoard(page: Page, key: string): Promise<void> {
  await page.locator('.draw-chrome [role="application"]').focus();
  await page.keyboard.press(key);
}

/** The zoom that is shown and the scenes' numbers are where the board's camera has them. */
async function expectBoardsCamera(page: Page): Promise<void> {
  const { x, y, scale } = await camera(page);
  await expect
    .poll(() => badges(page))
    .toEqual(
      [FRAME, FAR].map((at) => ({
        x: Math.round(at.x * scale + x + 6),
        y: Math.round(at.y * scale + y + 6),
      })),
    );
  expect(await shownZoomPercent(page)).toBe(Math.round(scale * 100));
}

test("a video begun while the camera flies to a scene ends the flight: the page goes by the board's camera after it", async ({
  page,
}) => {
  await openBoard(page, "e2e", { scene: [sceneOf(LONG), FAR] });
  await openDownload(page);
  await pressOnBoard(page, "Alt+PageDown");
  await filmed(page);
  await cancelFilm(page);
  await expectBoardsCamera(page);
});

test("a flight stops as the video is asked for, not when its first picture is taken", async ({
  page,
}) => {
  const words = {
    ...rectangleElement("words", 420, 200),
    type: "text",
    text: "Hello",
    fontSize: 20,
  } as SceneElement;
  await openBoard(page, "e2e", { scene: [sceneOf(LONG), FAR, words] });
  await openDownload(page);
  // The face of its text is slow to come, which the video waits for before it begins.
  await page.evaluate(() => {
    document.fonts.check = () => false;
    document.fonts.load = () =>
      new Promise((come) => window.addEventListener("face", () => come([]), { once: true }));
  });
  await pressOnBoard(page, "Alt+PageDown");
  const asked = await download(page).evaluate((make: HTMLButtonElement) => {
    make.click();
    const { x, y, scale } = window.__drawEngine!.camera;
    return { x, y, scale };
  });
  expect(await waitForCameraStable(page), "the flight went on").toEqual(asked);
  await expect(filmProgress(page), "not waited for").toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event("face")));
  await expect(filmProgress(page)).toBeVisible();
  await cancelFilm(page);
  await expectBoardsCamera(page);
});

test("a flight a video cut short is over: the next key goes on from the scene in view", async ({
  page,
}) => {
  await openBoard(page, "e2e", { scene: [sceneOf(LONG), FAR] });
  await openDownload(page);
  // The key and the press in one go, so that the flight has yet to leave the first scene.
  await page.locator('.draw-chrome [role="application"]').focus();
  await download(page).evaluate((make: HTMLButtonElement) => {
    document.activeElement!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "PageDown",
        code: "PageDown",
        altKey: true,
        bubbles: true,
      }),
    );
    make.click();
  });
  await expect(filmProgress(page)).toBeVisible();
  await cancelFilm(page);
  expect((await waitForCameraStable(page)).x, "the flight went on").toBeGreaterThan(-1000);
  await pressOnBoard(page, "Alt+PageDown");
  await expect
    .poll(async () => (await camera(page)).x, "the key did not go to the second scene")
    .toBeLessThan(-10_000);
});

test("a video begun while a label is typed ends the text first: it is kept, and the board is back where it was before the label", async ({
  page,
}) => {
  const note = {
    ...rectangleElement("note", 700, 420),
    width: 120,
    height: 80,
    backgroundColor: "#a5d8ff",
    fillStyle: "solid",
  } as SceneElement;
  await openBoard(page, "e2e", { scene: [sceneOf(LONG), FAR, note] });
  await page.evaluate(() => window.__drawEngine!.select(["note"]));
  await openDownload(page);
  const held = await camera(page);
  await pressOnBoard(page, "Enter");
  const editor = page.getByRole("textbox", { name: "Text editor" });
  await expect(editor).toBeFocused();
  expect((await waitForCameraStable(page)).scale, "not brought to the label").toBeCloseTo(2);
  await page.keyboard.type("kept");
  await filmed(page);
  await expect(editor, "a text open over the film").toHaveCount(0);
  await cancelFilm(page);
  const { x, y, scale } = await waitForCameraStable(page);
  const left = [x, y, scale].map((value) => Math.round(value * 1000) / 1000 + 0);
  expect(left, "left where the label was typed").toEqual([held.x, held.y, held.scale]);
  await expectBoardsCamera(page);
  const texts = (await sceneElements(page)).filter((element) => element.type === "text");
  expect(texts, "the label is not as it was typed").toMatchObject([{ text: "kept" }]);
});

test("whatever moves the camera while a video is made, the page goes by the board's", async ({
  page,
  browser,
}) => {
  const live = relay();
  await openBoard(page, "e2e", { live: live.join, scene: [sceneOf(LONG), FAR] });
  const { board: other, close } = await joinedBy(page, browser, live.join);
  const theirs = { x: 500, y: 420 };
  await pointAt(other, theirs);
  await expect.poll(() => placeOf(page, ".cursor-wrapper")).toEqual([theirs]);
  const held = await camera(page);
  await startFilm(page);
  // Nothing a person can reach does this: it stands for the next thing that will.
  await page.evaluate(async () => {
    window.__drawEngine!.zoomAt(100, 100, 3);
    window.__drawEngine!.panBy(200, 90);
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
  expect(await placeOf(page, ".cursor-wrapper"), "moved by the film's camera").toEqual([theirs]);
  await expect(filmProgress(page), "over before it was looked at").toBeVisible();
  await cancelFilm(page);
  expect(await camera(page), "the board moved").toEqual(held);
  await expectBoardsCamera(page);
  expect(await placeOf(page, ".cursor-wrapper"), "their cursor after").toEqual([theirs]);
  await close();
});

test("a presentation begun by someone else is offered after the video, not over it", async ({
  page,
  browser,
}) => {
  const live = relay();
  await openBoard(page, "e2e", { live: live.join, scene: [sceneOf(LONG), FAR] });
  const { board: other, close } = await joinedBy(page, browser, live.join);
  const held = await camera(page);
  await startFilm(page);
  await pressOnBoard(other.page, "Control+Alt+p");
  // Said after it on the same wire: once their cursor is here, their show is known of.
  await pointAt(other, { x: 500, y: 420 });
  await expect(page.locator(".cursor-wrapper")).toHaveCount(1);
  const follow = page.getByRole("button", { name: "Follow", exact: true });
  await expect(follow, "offered over the film").toHaveCount(0);
  await cancelFilm(page);
  expect(await camera(page), "the board moved").toEqual(held);
  await expectBoardsCamera(page);

  await follow.click();
  await expect
    .poll(async () => (await camera(page)).scale, "not taken to their slide")
    .toBeGreaterThan(2);
  await waitForCameraStable(page);
  await expectBoardsCamera(page);
  await close();
});

/** Connects an AI to the board, and lets it in. */
async function connectAi(page: Page): Promise<Bridge> {
  const linked = await aiRelay(page);
  await page.getByRole("button", { name: "Open main menu" }).click();
  await page.getByRole("menuitem", { name: /^Connect your AI/ }).click();
  const dialog = page.getByRole("dialog", { name: "Connect your AI" });
  await dialog.getByRole("button", { name: "Turn on" }).click();
  await expect(dialog.getByRole("status")).toHaveText("Waiting for your AI…");
  const command = await dialog.locator(".cmd code").nth(1).textContent();
  const bridge = linked.bridge(/hydrawn1-[A-Za-z0-9_-]+/.exec(command ?? "")![0]);
  const first = bridge.call("get_board");
  await dialog.getByRole("button", { name: "Allow" }).click();
  expect((await first).isError).toBe(false);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  return bridge;
}

test("an AI that draws while a video is made is told to wait, and the page goes by the board's camera after", async ({
  page,
}) => {
  await openBoard(page, "e2e", { scene: [sceneOf(LONG), FAR] });
  const bridge = await connectAi(page);
  const held = await camera(page);
  const drawing = { code: "flowchart TD\n A-->B\n B-->C", at: { x: 2500, y: 2500 } };
  await startFilm(page);
  const meanwhile = await bridge.call("add_mermaid", drawing);
  await cancelFilm(page);
  expect(await waitForCameraStable(page), "the board moved").toEqual(held);
  await expectBoardsCamera(page);
  expect(meanwhile.isError, "drawn into the film").toBe(true);
  expect(JSON.stringify(meanwhile.content), "not told why").toContain("making a video");
  expect(await sceneElements(page)).toHaveLength(2);

  expect((await bridge.call("add_mermaid", drawing)).isError).toBe(false);
  await waitForCameraStable(page);
  await expectBoardsCamera(page);
  expect((await sceneElements(page)).length).toBeGreaterThan(2);
  bridge.stop();
});
