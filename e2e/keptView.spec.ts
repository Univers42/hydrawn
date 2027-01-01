import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  camera,
  focusBoard,
  openBoard,
  rectangleElement,
  relay,
  sceneElements,
  waitForCameraLanded,
  waitForCameraStable,
  wheelAt,
  type Board,
  type Camera,
  type SceneElement,
} from "./board.ts";
import { colleagueOf, goAway, reopen } from "./chatRoom.ts";
import { openLibrary, plusTile, select, tiles } from "./library.ts";
import { back, frame, openScenes, placeOf, pressMiddle, words } from "./sceneCards.ts";

/**
 * The view of a drawing is kept in this browser, and found again
 * (`docs/reference/camera.md` › "The view is kept, in this browser"). The public build's half,
 * with the gallery and the templates, is `public/keptView.spec.ts`.
 */

const KEY = "drawnosaurus:view:";
const FIRST: Camera = { x: 0, y: 0, scale: 1 };
const MIDDLE = { x: 800, y: 400 };
const SCENE = [rectangleElement("r1", 560, 300)];

/** A frame that is a slide, and something in it. */
const SLIDE = [
  {
    ...rectangleElement("f1", 500, 260),
    type: "frame",
    width: 320,
    height: 200,
    name: "One",
  } as SceneElement,
  { ...rectangleElement("r1", 560, 300), width: 80, height: 60, frameId: "f1" },
];

const keptIn = (page: Page, slug = "e2e"): Promise<Camera | null> =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "null") as Camera | null, KEY + slug); // prettier-ignore

/**
 * What is kept when the page goes in the middle of an eased move that `begin` starts from a
 * board at rest: on the first frame that has moved, and told by the page itself, for the move
 * is over in a few tenths of a second.
 */
async function keptMidway(page: Page, begin: () => Promise<unknown>): Promise<Camera | null> {
  const from = await waitForCameraStable(page);
  const moved = page.evaluate(
    (rest) =>
      new Promise<void>((done) => {
        const look = (): void => {
          const { x, y, scale } = window.__drawEngine!.camera;
          if (x === rest.x && y === rest.y && scale === rest.scale) {
            requestAnimationFrame(look);
            return;
          }
          window.dispatchEvent(new Event("pagehide"));
          done();
        };
        look();
      }),
    from,
  );
  await begin();
  await moved;
  return keptIn(page);
}

/** Pans and zooms by the wheel, as a hand does, and says where that left the board. */
async function wander(board: Board): Promise<Camera> {
  await wheelAt(board, MIDDLE, { x: 300, y: 250 });
  await wheelAt(board, MIDDLE, { y: -180 }, { ctrl: true });
  await expect.poll(async () => (await camera(board.page)).scale).toBeGreaterThan(1.05);
  const left = await waitForCameraStable(board.page);
  expect(Math.abs(left.x), "the wheel did not pan").toBeGreaterThan(100);
  return left;
}

test("a drawing is found as it was left: after a reload, and in a tab opened later", async ({
  page,
}) => {
  const left = await wander(await openBoard(page, "e2e", { scene: SCENE }));
  // At once: what is still to be written is written as the page goes.
  await reopen(page);
  expect(await camera(page), "after a reload").toEqual(left);

  const later = await page.context().newPage();
  await page.close();
  await openBoard(later, "e2e", { scene: SCENE });
  expect(await camera(later), "in a tab opened later").toEqual(left);
});

test("two drawings keep two views, and one never opened here has its first look", async ({
  page,
}) => {
  const one = await wander(await openBoard(page, "one", { scene: SCENE }));
  const second = await openBoard(page, "two", { scene: SCENE });
  expect(await camera(page), "never opened").toEqual(FIRST);
  await wheelAt(second, MIDDLE, { x: -140, y: 90 });
  await expect.poll(async () => (await camera(page)).x).toBe(140);
  const two = await camera(page);
  await openBoard(page, "one", { scene: SCENE });
  expect(await camera(page)).toEqual(one);
  await openBoard(page, "two", { scene: SCENE });
  expect(await camera(page)).toEqual(two);
});

test("a window of another size changes nothing of it, nor does a drawing that is elsewhere now", async ({
  page,
}) => {
  const left = await wander(await openBoard(page, "e2e", { scene: SCENE }));
  await page.setViewportSize({ width: 760, height: 600 });
  await reopen(page);
  expect(await camera(page), "in a smaller window").toEqual(left);

  await page.setViewportSize({ width: 1280, height: 800 });
  await openBoard(page, "e2e", { scene: [rectangleElement("r2", 90_000, 90_000)] });
  expect(await camera(page), "with nothing in it").toEqual(left);
  // The way back is offered, as it is to whoever pans away.
  await page.getByRole("button", { name: "Scroll back to content" }).click();
  await waitForCameraLanded(page);
  expect((await camera(page)).x).toBeLessThan(-10_000);
});

test("nothing is written while she pans, and once when she stops", async ({ page }) => {
  await page.addInitScript((prefix) => {
    const writes: string[] = [];
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key.startsWith(prefix)) writes.push(value);
      set.call(this, key, value);
    };
    Object.assign(window, { __viewWrites: writes });
  }, KEY);
  const writes = () =>
    page.evaluate(() => (window as unknown as { __viewWrites: string[] }).__viewWrites.length);
  await openBoard(page, "e2e", { scene: SCENE });

  // Ninety frames of it, one move a frame, counted by the page itself. A machine that gives no
  // frame for as long as a view waits has her stop there, and a write for that is right.
  const during = await page.evaluate(
    () =>
      new Promise<{ written: number; stops: number }>((done) => {
        let frames = 0;
        let stops = 0;
        let last = performance.now();
        const step = (): void => {
          const now = performance.now();
          if (now - last > 290) stops += 1;
          last = now;
          window.__drawEngine!.panBy(3, 2);
          frames += 1;
          if (frames < 90) requestAnimationFrame(step);
          else {
            const { length } = (window as unknown as { __viewWrites: string[] }).__viewWrites;
            done({ written: length, stops });
          }
        };
        requestAnimationFrame(step);
      }),
  );
  expect(during.written, "written while it moved").toBeLessThanOrEqual(during.stops);
  await expect.poll(writes).toBe(during.written + 1);
  expect(await keptIn(page)).toEqual({ x: 270, y: 180, scale: 1 });

  // Opened again and not moved, it is not written again.
  await reopen(page);
  expect(await camera(page)).toEqual({ x: 270, y: 180, scale: 1 });
  await page.waitForTimeout(800);
  expect(await writes(), "written with nothing moved").toBe(0);
});

test("what is not written yet is written as the page goes, and as the tab goes behind", async ({
  page,
}) => {
  await openBoard(page, "e2e", { scene: SCENE });
  const panned = (x: number) => page.evaluate((by) => window.__drawEngine!.panBy(by, 0), x);
  // No pause: the clock stands still, and the wait after the last move never ends.
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 60_000);
  await panned(50);
  expect(await keptIn(page)).toBeNull();
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  expect(await keptIn(page), "the page goes").toEqual({ x: 50, y: 0, scale: 1 });
  await panned(30);
  await goAway(page, true);
  expect(await keptIn(page), "the tab goes behind").toEqual({ x: 80, y: 0, scale: 1 });
});

test("an eased move is kept as where it is going: to a scene, and a fit", async ({ page }) => {
  const two = { ...SLIDE[0]!, id: "f2", name: "Two", x: 1900, y: 1300 } as SceneElement;
  const board = await openBoard(page, "e2e", { scene: [...SLIDE, two] });
  await wander(board);
  await focusBoard(board);
  const scene = await keptMidway(page, () => page.keyboard.press("Alt+PageDown"));
  const there = await waitForCameraStable(page);
  // A flight works its last step out too, and lands a rounding away from the end it was given.
  for (const part of ["x", "y", "scale"] as const)
    expect(scene![part], `the scene, ${part}`).toBeCloseTo(there[part], 6);
  const fit = await keptMidway(page, () => page.keyboard.press("Shift+Digit1"));
  expect(fit, "the fit").toEqual(await waitForCameraLanded(page));
  expect(fit, "it went nowhere").not.toEqual(scene);
  await reopen(page);
  expect(await camera(page)).toEqual(fit);
});

test("the view goes nowhere: in no request, and in no frame of the live link", async ({ page }) => {
  const sent: string[] = [];
  page.on("request", (request) => {
    if (!request.url().includes("/v1/")) return;
    sent.push(`${request.url()} ${request.postDataBuffer()?.toString("latin1") ?? ""}`);
  });
  const live = relay();
  const board = await openBoard(page, "e2e", { live: live.join, scene: SCENE });
  const left = await wander(board);
  await expect.poll(() => keptIn(page)).toEqual(left);
  // Something to save, so that there is a request to look in.
  await page.evaluate(() => window.__drawEngine!.insertDefaultShape("rectangle", 700, 400));
  await expect.poll(() => sent.some((each) => each.includes('"elements"'))).toBe(true);
  const everything = [...sent, ...live.frames].join("\n");
  for (const figure of [left.x, left.y, left.scale])
    expect(everything, "the view was sent").not.toContain(String(figure));
});

test("who opens the link has her own first look, not the host's view", async ({
  page,
  browser,
}) => {
  const live = relay();
  const left = await wander(await openBoard(page, "e2e", { live: live.join }));
  await expect.poll(() => keptIn(page)).toEqual(left);
  const guest = await colleagueOf(page, browser, live);
  expect(await camera(guest.page)).toEqual(FIRST);
  await guest.close();
});

test("a presentation's camera is not kept, nor is a film's", async ({ page }) => {
  const board = await openBoard(page, "e2e", { scene: SLIDE });
  const left = await wander(board);
  await expect.poll(() => keptIn(page)).toEqual(left);
  await focusBoard(board);
  await page.keyboard.press("Control+Alt+p");
  await expect.poll(async () => (await camera(page)).scale).toBeGreaterThan(2);
  await waitForCameraStable(page);
  // Longer than a view waits to be written.
  await page.waitForTimeout(600);
  expect(await keptIn(page), "the presentation's").toEqual(left);
  await reopen(page);
  expect(await camera(page), "left in the middle of the show").toEqual(left);

  await focusBoard(board);
  await page.keyboard.press("Alt+Shift+p");
  await expect.poll(async () => (await camera(page)).scale).toBeGreaterThan(2);
  await page.waitForTimeout(600);
  expect(await keptIn(page), "the film's").toEqual(left);
  await reopen(page);
  expect(await camera(page), "left in the middle of the film").toEqual(left);
});

test("what she is shown by following somebody is not kept", async ({ page, browser }) => {
  const live = relay();
  const board = await openBoard(page, "e2e", { live: live.join, scene: SLIDE });
  const left = await wander(board);
  await expect.poll(() => keptIn(page)).toEqual(left);
  const other = await colleagueOf(page, browser, live);
  // The drawing reaches her by the link: a show begun before it has come has no slide to follow.
  await expect.poll(async () => (await sceneElements(other.page)).length).toBe(SLIDE.length);
  await focusBoard({ ...board, page: other.page });
  await other.page.keyboard.press("Control+Alt+p");
  // Just after a pan of her own, which is still to be written when the other's camera moves hers.
  left.x += 7;
  await page
    .getByRole("button", { name: "Follow", exact: true })
    .evaluate((follow: HTMLElement) => {
      window.__drawEngine!.panBy(7, 0);
      follow.click();
    });
  await expect.poll(async () => (await camera(page)).scale).toBeGreaterThan(2);
  await waitForCameraStable(page);
  await page.waitForTimeout(600);
  expect(await keptIn(page)).toEqual(left);
  await reopen(page);
  expect(await camera(page)).toEqual(left);
  await other.close();
});

test("the library's own pictures keep no view", async ({ page }) => {
  // It keeps an item as a Blob, which Playwright's WebKit never finishes storing (`library.ts`).
  test.skip(process.env.E2E_BROWSER === "webkit", "no library in the image's WebKit");
  await openBoard(page, "e2e", { scene: SCENE });
  await select(page, ["r1"]);
  await openLibrary(page);
  await plusTile(page).click();
  await expect(tiles(page).first().locator("img")).toBeVisible();
  await page.waitForTimeout(600);
  const views = await page.evaluate(
    (prefix) => Object.keys(localStorage).filter((key) => key.startsWith(prefix)),
    KEY,
  );
  expect(views).toEqual([]);
});

test("a label being written is not where she left the board", async ({ page }) => {
  const board = await openBoard(page, "e2e", { scene: SCENE });
  await wheelAt(board, MIDDLE, { x: 40, y: 30 });
  await expect.poll(() => keptIn(page)).toEqual({ x: -40, y: -30, scale: 1 });
  // The keys before the selection: a press on the empty board lets go of what is selected.
  await focusBoard(board);
  await select(page, ["r1"]);
  await page.keyboard.press("Enter");
  await expect(page.locator("textarea")).toBeFocused();
  await expect.poll(async () => (await camera(page)).scale).toBeGreaterThan(1);
  await page.waitForTimeout(800);
  // Read here: as the page goes it is written again, and by then it could be right by that.
  expect(await keptIn(page), "while it is written").toEqual({ x: -40, y: -30, scale: 1 });
  const back = await keptMidway(page, () => page.keyboard.press("Escape"));
  expect(back, "on the way back from it").toEqual({ x: -40, y: -30, scale: 1 });
  await reopen(page);
  expect(await camera(page)).toEqual({ x: -40, y: -30, scale: 1 });
});

/**
 * A scene too small to be written on, turned over, and the board panned a little: pressed, its
 * card comes close (`docs/reference/flip.md` › "Coming close to write"). The view she had.
 */
async function smallCard(page: Page, live?: ReturnType<typeof relay>): Promise<Camera> {
  const scene = [frame("one", "Intro", 460, { y: 300, width: 80, height: 120 }), ...SLIDE];
  const board = await openBoard(page, "e2e", { scene, ...(live && { live: live.join }) });
  await focusBoard(board);
  await select(page, ["one"]);
  await page.keyboard.press("Alt+r");
  await expect(back(page, "Intro")).toBeVisible();
  await wheelAt(board, MIDDLE, { x: 40, y: 30 });
  const hers = { x: -40, y: -30, scale: 1 };
  await expect.poll(() => keptIn(page)).toEqual(hers);
  return hers;
}

/** Presses the card and waits until it has come close, and a view would have been written. */
async function writeClose(page: Page): Promise<Camera> {
  await pressMiddle(page, "one");
  await expect(words(page, "Intro")).toBeFocused();
  await expect.poll(async () => (await camera(page)).scale).toBeGreaterThan(2);
  const close = await waitForCameraLanded(page);
  await page.waitForTimeout(600);
  return close;
}

test("a small card being written on is not where she left the board", async ({ page }) => {
  const hers = await smallCard(page);
  expect(await keptMidway(page, () => pressMiddle(page, "one")), "on the way there").toEqual(hers);
  await expect.poll(async () => (await camera(page)).scale).toBeGreaterThan(2);
  await waitForCameraLanded(page);
  await page.waitForTimeout(600);
  await expect(words(page, "Intro")).toBeFocused();
  // Read here: as the page goes it is written again, and by then it could be right by that.
  expect(await keptIn(page), "while it is written").toEqual(hers);
  expect(await keptMidway(page, () => page.keyboard.press("Escape")), "on the way back").toEqual(
    hers,
  );
  await waitForCameraStable(page);
  await writeClose(page);
  await reopen(page);
  expect(await camera(page), "reloaded as she wrote").toEqual(hers);
});

test("a view she chose herself while she writes on a card is kept, and so is the close one once she goes on there", async ({
  page,
}) => {
  await smallCard(page);
  const close = await writeClose(page);
  // A drag on the board beside it: she has gone on working here, and the view stays.
  const { x, y, left, top } = await placeOf(page, "one");
  const at = { x: left + x - 60, y: top + y + 200 };
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x - 40, at.y + 40, { steps: 4 });
  await page.mouse.up();
  await expect(words(page, "Intro")).not.toBeFocused();
  await expect.poll(() => keptIn(page), "gone on there").toEqual(close);
  await pressMiddle(page, "one");
  await expect(words(page, "Intro")).toBeFocused();
  await page.evaluate(() => window.__drawEngine!.panBy(30, 0));
  const moved = await camera(page);
  await expect.poll(() => keptIn(page), "panned as she writes").toEqual(moved);
  await reopen(page);
  expect(await camera(page)).toEqual(moved);
});

test("a show begun from a card being written on keeps the view from before she wrote", async ({
  page,
}) => {
  const hers = await smallCard(page);
  await openScenes(page);
  await waitForCameraStable(page);
  const leave = page.getByRole("button", { name: "Exit presentation" });
  // As the phone remote begins one: no press that takes the keys from the words first.
  const present = page.getByRole("button", { name: "Present", exact: true });
  const begin = () => present.evaluate((button: HTMLElement) => button.click());

  // On the first frame that has moved, and told by the page itself: nothing is written yet.
  const begun = present.evaluate(
    (button: HTMLElement) =>
      new Promise<void>((done) => {
        const look = (): void => {
          if (window.__drawEngine!.camera.scale === 1) return void requestAnimationFrame(look);
          button.click();
          done();
        };
        look();
      }),
  );
  await pressMiddle(page, "one");
  await begun;
  await expect(leave).toBeVisible();
  await page.waitForTimeout(1500);
  expect(await keptIn(page), "during a show begun on the way there").toEqual(hers);
  await leave.click();
  await page.waitForTimeout(600);
  expect(await keptIn(page), "after it").toEqual(hers);

  await writeClose(page);
  await begin();
  await expect(leave).toBeVisible();
  await page.waitForTimeout(1500);
  expect(await keptIn(page), "during a show begun as she wrote").toEqual(hers);
  await leave.click();
  await page.waitForTimeout(600);
  expect(await keptIn(page), "after it").toEqual(hers);
  await reopen(page);
  expect(await camera(page)).toEqual(hers);
});

for (const begun of ["on the way there", "by a press, as she writes", "on the way back"]) {
  test(`a show begun with a label keeps and gives back the view from before it, ${begun}`, async ({
    page,
  }) => {
    const board = await openBoard(page, "e2e", { scene: SLIDE });
    await openScenes(page);
    await wheelAt(board, MIDDLE, { x: 40, y: 30 });
    await expect.poll(() => keptIn(page)).toEqual({ x: -40, y: -30, scale: 1 });
    const present = page.getByRole("button", { name: "Present", exact: true });
    const leave = page.getByRole("button", { name: "Exit presentation" });
    const editor = page.getByRole("textbox", { name: "Text editor" });
    // Given back by its ratio (`setCameraExact`), a zoom can be a last figure away.
    const rounded = (view: Camera | null): number[] | null =>
      view && [view.x, view.y, view.scale].map((value) => Math.round(value * 1000) / 1000);

    /** As the phone remote begins one, on the first frame that is no longer at `scale`. */
    const beginMidway = (scale: number): Promise<void> =>
      present.evaluate(
        (button: HTMLElement, rest) =>
          new Promise<void>((done) => {
            const look = (): void => {
              if (window.__drawEngine!.camera.scale === rest)
                return void requestAnimationFrame(look);
              button.click();
              done();
            };
            look();
          }),
        scale,
      );

    await focusBoard(board);
    await select(page, ["r1"]);
    const onTheWay = begun === "on the way there" ? beginMidway(1) : null;
    await page.keyboard.press("Enter");
    await onTheWay;
    if (!onTheWay) {
      await expect(editor).toBeFocused();
      await expect.poll(async () => (await camera(page)).scale).toBeGreaterThan(1.5);
      const { scale } = await waitForCameraStable(page);
      await page.keyboard.type("kept");
      if (begun === "on the way back") {
        const back = beginMidway(scale);
        await page.keyboard.press("Escape");
        await back;
      } else await present.click({ delay: 60 });
    }

    await expect(leave).toBeVisible();
    await expect(editor, "a text open over the show").toHaveCount(0);
    await page.waitForTimeout(1500);
    expect.soft(rounded(await keptIn(page)), "during the show").toEqual([-40, -30, 1]);
    await leave.click();
    await page.waitForTimeout(600);
    expect.soft(rounded(await camera(page)), "given back").toEqual([-40, -30, 1]);
    expect.soft(rounded(await keptIn(page)), "after the show").toEqual([-40, -30, 1]);
    const texts = (await sceneElements(page)).filter((element) => element.type === "text");
    expect(texts.map(({ text }) => text)).toEqual(onTheWay ? [] : ["kept"]);
    await reopen(page);
    expect(rounded(await camera(page)), "reloaded").toEqual([-40, -30, 1]);
  });
}

test("a show begun on the way to a scene keeps the view it gives back: where the flight was cut", async ({
  page,
}) => {
  const far = { ...SLIDE[0]!, id: "f2", name: "Two", x: 1900, y: 1300 } as SceneElement;
  const board = await openBoard(page, "e2e", { scene: [...SLIDE, far] });
  await wander(board);
  await focusBoard(board);
  const from = await waitForCameraStable(page);
  const begun = page.evaluate(
    (x) =>
      new Promise<void>((done) => {
        const look = (): void => {
          if (window.__drawEngine!.camera.x === x) return void requestAnimationFrame(look);
          const key = { key: "p", code: "KeyP", ctrlKey: true, altKey: true };
          document.activeElement!.dispatchEvent(
            new KeyboardEvent("keydown", { ...key, bubbles: true, cancelable: true }),
          );
          done();
        };
        look();
      }),
    from.x,
  );
  await page.keyboard.press("Alt+PageDown");
  await begun;
  const leave = page.getByRole("button", { name: "Exit presentation" });
  await expect(leave).toBeVisible();
  await page.waitForTimeout(600);
  const during = await keptIn(page);
  await leave.click();
  await page.waitForTimeout(600);
  expect(during).toEqual(await camera(page));
  expect(await keptIn(page)).toEqual(during);
});

test("a show she follows right after writing on a card keeps the view from before she wrote", async ({
  page,
  browser,
}) => {
  const live = relay();
  const hers = await smallCard(page, live);
  const other = await colleagueOf(page, browser, live);
  await expect.poll(async () => (await sceneElements(other.page)).length).toBe(3);
  await writeClose(page);
  await other.page.keyboard.press("Control+Alt+p");
  const follow = page.getByRole("button", { name: "Follow", exact: true });
  await expect(follow).toBeVisible();
  // The press takes the keys from the words, and the view is on its way back as it is let go.
  await follow.click({ delay: 120 });
  await page.waitForTimeout(1500);
  expect(await camera(page), "not followed").not.toEqual(hers);
  expect(await keptIn(page)).toEqual(hers);
  await reopen(page);
  expect(await camera(page)).toEqual(hers);
  await other.close();
});

for (const [what, kept] of [
  ["no JSON", "{x:1"],
  ["an older shape", '{"scrollX":5,"scrollY":6,"zoom":{"value":2}}'],
  ["a number that is not finite", '{"x":1e999,"y":0,"scale":1}'],
  ["a zoom past the engine's limits", '{"x":10,"y":10,"scale":1e12}'],
  ["no zoom at all", '{"x":10,"y":10,"scale":0}'],
] as const) {
  test(`a kept view that cannot be read, ${what}, is ignored without a word`, async ({ page }) => {
    const said: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error" || message.type() === "warning") said.push(message.text());
    });
    await page.addInitScript(
      ([key, value]) => localStorage.setItem(key!, value!),
      [`${KEY}e2e`, kept],
    );
    await openBoard(page, "e2e", { scene: SCENE });
    expect(await camera(page)).toEqual(FIRST);
    expect(said.filter((each) => /view|JSON|camera/i.test(each))).toEqual([]);
  });
}
