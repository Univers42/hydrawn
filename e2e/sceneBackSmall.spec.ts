import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { camera, focusBoard, openBoard, waitForCameraLanded } from "./board.ts";
import {
  about,
  back,
  frame,
  noteOf,
  openScenes,
  placeOf,
  pressMiddle,
  selection,
  together,
  turner,
  words,
} from "./sceneCards.ts";

/**
 * Writing on a card too small to be read (`docs/reference/flip.md` › "Coming close to
 * write"): the view comes near enough, and goes back to where it was when she is done.
 */

const TYPED = "Two shapes meet";

const scene = (width: number, height: number, x = 150) =>
  frame("one", "Intro", x, { y: 300, width, height });

/** Opens a board with one scene of that size, turned over by the key, whatever its button. */
async function turned(page: Page, width: number, height: number, x?: number) {
  const opened = await openBoard(page, "e2e", { scene: [scene(width, height, x)] });
  await page.evaluate(() => window.__drawEngine!.select(["one"]));
  await focusBoard(opened);
  await page.evaluate(() => window.__drawEngine!.select(["one"]));
  await page.keyboard.press("Alt+r");
  await expect(page.locator('[data-back="one"]')).toBeVisible();
  await expect(page.locator(".card[data-way]")).toHaveCount(0);
  return opened;
}

/** The field as it is on the screen, and how much of what is in it is out of sight. */
const field = (page: Page) =>
  words(page, "Intro").evaluate((box: HTMLTextAreaElement) => {
    const { left, top, right, bottom, width, height } = box.getBoundingClientRect();
    return {
      width,
      height,
      hidden: box.scrollHeight - box.clientHeight,
      off: Math.max(-left, -top, right - innerWidth, bottom - innerHeight),
    };
  });

/** Presses the middle, types, and finds all of it in a field large enough to read. */
async function writes(page: Page) {
  await pressMiddle(page, "one");
  await expect(words(page, "Intro")).toBeFocused();
  await waitForCameraLanded(page);
  await page.keyboard.type(TYPED);
  await expect(words(page, "Intro")).toHaveValue(TYPED);
  const seen = await field(page);
  expect(seen.width, "wide enough").toBeGreaterThanOrEqual(280);
  expect(seen.height, "high enough").toBeGreaterThanOrEqual(90);
  expect(seen.hidden, "all of what is typed").toBeLessThanOrEqual(1);
  expect(seen.off, "in the window").toBeLessThanOrEqual(0);
}

test.describe("on a desktop", () => {
  for (const [width, height, close] of [
    // No nearer than it takes: 320 wide, or 240 high.
    [80, 120, { width: 320 }],
    [200, 130, { height: 240 }],
    [40, 900, { width: 320 }],
    [1600, 60, { height: 240 }],
  ] as const) {
    test(`a scene of ${width} by ${height} is come close to`, async ({ page }) => {
      await turned(page, width, height, 460);
      await writes(page);
      const place = await placeOf(page, "one");
      for (const [side, size] of Object.entries(close)) {
        expect(place[side as "width" | "height"]).toBeCloseTo(size, 0);
      }
    });
  }

  test("the view goes back where it was when she is done, and the words are kept", async ({
    page,
  }) => {
    await turned(page, 80, 120, 460);
    const before = await camera(page);
    await writes(page);
    expect((await camera(page)).scale).toBeGreaterThan(before.scale * 2);
    await page.keyboard.press("Escape");
    await expect.poll(async () => (await camera(page)).scale).toBeCloseTo(before.scale, 4);
    const after = await waitForCameraLanded(page);
    expect(after.x).toBeCloseTo(before.x, 1);
    expect(after.y).toBeCloseTo(before.y, 1);
    expect(await noteOf(page, "one")).toBe(TYPED);
    await expect(page.locator('[data-back="one"]')).toBeVisible();
  });

  test("Tab to what it shows is still writing: the view stays close, and goes back after", async ({
    page,
  }) => {
    await turned(page, 80, 120, 460);
    const before = await camera(page);
    await writes(page);
    const close = await camera(page);
    await page.keyboard.press("Tab");
    await expect(about(page, "Intro")).toBeFocused();
    // Nothing typed yet: a letter brings the view close by itself.
    await page.waitForTimeout(700);
    expect(await camera(page)).toEqual(close);
    await page.keyboard.press("Shift+Tab");
    await expect(words(page, "Intro")).toBeFocused();
    await page.waitForTimeout(700);
    expect(await camera(page)).toEqual(close);
    await page.keyboard.press("Escape");
    await expect.poll(async () => (await camera(page)).scale).toBeCloseTo(before.scale, 4);
  });

  test("the panel that opens for the scene is counted from the first: the card is beside it", async ({
    page,
  }) => {
    // Near enough to write on, it is as wide as nearly all of the window.
    await turned(page, 600, 120, 460);
    await page.evaluate(() => window.__drawEngine!.clearSelection());
    const panel = page.getByRole("complementary", { name: "Style inspector" });
    await expect(panel).toHaveCount(0);
    await pressMiddle(page, "one");
    await expect(words(page, "Intro")).toBeFocused();
    await expect(panel).toBeVisible();
    const close = await waitForCameraLanded(page);
    const { clear } = await page.evaluate(() =>
      window.__drawEngine!.sceneBoxes().find(({ id }) => id === "one")!,
    );
    expect(clear, "none of its words under the panel").toBe(true);
    // And there is nothing left to put right at the next key.
    await page.keyboard.press("Tab");
    await expect(about(page, "Intro")).toBeFocused();
    await page.waitForTimeout(700);
    expect(await camera(page)).toEqual(close);
  });

  test("a click on the board is done too; a drag there keeps the view", async ({ page }) => {
    await turned(page, 80, 120, 460);
    const before = await camera(page);
    await writes(page);
    const beside = async () => {
      const { x, y, left, top } = await placeOf(page, "one");
      return { x: left + x - 60, y: top + y + 200 };
    };
    let at = await beside();
    await page.mouse.click(at.x, at.y);
    await expect.poll(async () => (await camera(page)).scale).toBeCloseTo(before.scale, 4);

    await waitForCameraLanded(page);
    await pressMiddle(page, "one");
    await expect(words(page, "Intro")).toBeFocused();
    const close = await waitForCameraLanded(page);
    at = await beside();
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x - 40, at.y + 40, { steps: 4 });
    await page.mouse.up();
    await expect(words(page, "Intro")).not.toBeFocused();
    await page.waitForTimeout(400);
    expect((await camera(page)).scale).toBeCloseTo(close.scale, 4);
  });

  test("a view she moved herself is hers: it stays when she is done", async ({ page }) => {
    await turned(page, 80, 120, 460);
    await writes(page);
    await page.evaluate(() => window.__drawEngine!.panBy(30, 0));
    const hers = await camera(page);
    await page.keyboard.press("Escape");
    await expect(words(page, "Intro")).not.toBeFocused();
    await page.waitForTimeout(400);
    expect(await camera(page)).toEqual(hers);
  });

  test("zoomed out while she writes, the next letter brings it close again", async ({ page }) => {
    await turned(page, 80, 120, 460);
    await writes(page);
    await page.evaluate(() => {
      const engine = window.__drawEngine!;
      const { x, y, width, height } = engine.sceneBoxes()[0]!;
      engine.zoomAt(x + width / 2, y + height / 2, 0.2);
    });
    const hers = await camera(page);
    await expect(words(page, "Intro")).toBeFocused();
    await expect.poll(async () => (await field(page)).width).toBeLessThan(100);
    await page.keyboard.type("!");
    await expect.poll(async () => (await field(page)).width).toBeGreaterThanOrEqual(280);
    await waitForCameraLanded(page);
    expect((await field(page)).hidden).toBeLessThanOrEqual(1);
    await page.keyboard.press("Escape");
    // Back to the view she chose last, and not to the one before it.
    await expect.poll(async () => (await camera(page)).scale).toBeCloseTo(hers.scale, 4);
    expect(await noteOf(page, "one")).toBe(`${TYPED}!`);
  });

  test("a letter typed as she zooms out, before the page has looked again, does too", async ({
    page,
  }) => {
    await turned(page, 80, 120, 460);
    await writes(page);
    await page.evaluate(() => {
      const engine = window.__drawEngine!;
      const { x, y, width, height } = engine.sceneBoxes()[0]!;
      engine.zoomAt(x + width / 2, y + height / 2, 0.2);
      const field = document.activeElement as HTMLTextAreaElement;
      field.value += "!";
      field.dispatchEvent(new InputEvent("input", { bubbles: true }));
    });
    await expect.poll(async () => (await field(page)).width).toBeGreaterThanOrEqual(280);
  });

  test("one with room enough is written on where it is", async ({ page }) => {
    await turned(page, 320, 200, 460);
    const before = await camera(page);
    await pressMiddle(page, "one");
    await expect(words(page, "Intro")).toBeFocused();
    await page.waitForTimeout(400);
    expect(await camera(page)).toEqual(before);
  });
});

/** Where the board is empty, beside the card as it is now. */
async function beside(page: Page) {
  const { x, y, left, top } = await placeOf(page, "one");
  return { x: left + x - 60, y: top + y + 200 };
}

type View = Awaited<ReturnType<typeof camera>>;

function isThe(view: View, other: View) {
  expect(view.scale).toBeCloseTo(other.scale, 4);
  expect(view.x).toBeCloseTo(other.x, 1);
  expect(view.y).toBeCloseTo(other.y, 1);
}

/** The view is the one she had. */
async function isBack(page: Page, before: View) {
  await expect.poll(async () => (await camera(page)).scale).toBeCloseTo(before.scale, 4);
  isThe(await waitForCameraLanded(page), before);
}

/**
 * Presses Escape in the page itself, in the moment the engine begins to move the view: how long
 * that move takes is the machine's to say, and a key from out here may miss it. Whether the
 * view was on its way then. It listens once this has come back, and not before: a key sent
 * together with it can be there first.
 */
async function escapeOnTheWay(page: Page): Promise<() => Promise<boolean>> {
  const listening = await page.evaluateHandle(() => ({
    onItsWay: new Promise<boolean>((done) => {
      const engine = window.__drawEngine!;
      const go = engine.zoomToWriteOn.bind(engine);
      const escape = () => {
        done(engine.cameraTarget.scale !== engine.camera.scale);
        const key = { key: "Escape", bubbles: true, cancelable: true };
        document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", key));
      };
      engine.zoomToWriteOn = (...asked) => {
        engine.zoomToWriteOn = go;
        const went = go(...asked);
        queueMicrotask(escape);
        return went;
      };
    }),
  }));
  return () => listening.evaluate(({ onItsWay }) => onItsWay);
}

test.describe("the way back", () => {
  test("is taken from the middle of coming close too", async ({ page }) => {
    await turned(page, 80, 120, 460);
    const before = await camera(page);
    const onItsWay = await escapeOnTheWay(page);
    await page.keyboard.press("Enter");
    expect(await onItsWay()).toBe(true);
    await expect(words(page, "Intro")).toHaveCount(0);
    await page.waitForTimeout(600);
    await isBack(page, before);
  });

  test("gives way to a show, which has its slide, and gives her own view back", async ({
    page,
  }) => {
    await turned(page, 80, 120, 460);
    const before = await camera(page);
    const present = async () => {
      await page.getByRole("button", { name: "Open main menu" }).click();
      await page.getByRole("menuitem", { name: /^Present(?!ation)/ }).click();
      await expect(page.getByRole("button", { name: "Exit presentation" })).toBeVisible();
      await page.waitForTimeout(2000);
      const slide = await waitForCameraLanded(page);
      await page.getByRole("button", { name: "Exit presentation" }).click();
      return slide;
    };
    const plain = await present();
    await isBack(page, before);
    await writes(page);
    isThe(await present(), plain);
    await page.waitForTimeout(600);
    await isBack(page, before);
    expect(await noteOf(page, "one")).toBe(TYPED);
  });

  test("is hers after a show begun with the cursor still in the words", async ({ page }) => {
    await turned(page, 80, 120, 460);
    await openScenes(page);
    const before = await camera(page);
    await pressMiddle(page, "one");
    await expect(words(page, "Intro")).toBeFocused();
    await waitForCameraLanded(page);
    // As the phone remote begins one: no press that takes the keys first.
    await page
      .getByRole("button", { name: "Present", exact: true })
      .evaluate((button: HTMLElement) => button.click());
    await expect(page.getByRole("button", { name: "Exit presentation" })).toBeVisible();
    await page.waitForTimeout(2000);
    await page.getByRole("button", { name: "Exit presentation" }).click();
    await page.waitForTimeout(600);
    await isBack(page, before);
  });

  test("gives way to somebody else's show she follows", async ({ page, browser }) => {
    const { colleague, close } = await together(page, browser);
    await page.evaluate(() => window.__drawEngine!.zoomAt(600, 400, 0.3));
    await turner(page, "Intro").click();
    await colleague.page.keyboard.press("Control+Alt+p");
    const follow = page.getByRole("status").getByRole("button", { name: "Follow" });
    await follow.click();
    await page.waitForTimeout(2000);
    const slide = await waitForCameraLanded(page);
    await colleague.page.keyboard.press("Escape");
    await expect(follow).toHaveCount(0);

    await page.evaluate(() => window.__drawEngine!.zoomAt(600, 400, 0.1));
    await expect(back(page, "Intro")).toBeVisible();
    await pressMiddle(page, "one");
    await expect(words(page, "Intro")).toBeFocused();
    await waitForCameraLanded(page);
    await colleague.page.keyboard.press("Control+Alt+p");
    await follow.click();
    await page.waitForTimeout(2000);
    isThe(await waitForCameraLanded(page), slide);
    await close();
  });

  test("is not taken while another window has the keys", async ({ page }) => {
    await turned(page, 80, 120, 460);
    const before = await camera(page);
    await writes(page);
    const close = await camera(page);
    // What the browser tells a field whose window is left: it is the page's field still.
    await words(page, "Intro").evaluate((field) => field.dispatchEvent(new FocusEvent("blur")));
    await page.waitForTimeout(600);
    expect(await camera(page)).toEqual(close);
    await words(page, "Intro").evaluate((field) => field.dispatchEvent(new FocusEvent("focus")));
    await page.keyboard.press("Escape");
    await isBack(page, before);
  });

  test("is to where she was from a second card, pressed on the way back from the first", async ({
    page,
  }) => {
    await openBoard(page, "e2e", {
      scene: [scene(80, 120, 460), { ...scene(80, 120, 560), id: "two", name: "Beach" }],
    });
    for (const id of ["one", "two"]) {
      await page.evaluate((id) => window.__drawEngine!.select([id]), id);
      await page.keyboard.press("Alt+r");
      await expect(page.locator(`[data-back="${id}"]`)).toBeVisible();
    }
    await expect(page.locator(".card[data-way]")).toHaveCount(0);
    const before = await camera(page);
    await writes(page);
    const near = await camera(page);
    // In the page: the way back is over in less than half a second.
    await page.evaluate(async () => {
      const key = (key: string) =>
        document.activeElement!.dispatchEvent(
          new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
        );
      const engine = window.__drawEngine!;
      const { scale } = engine.camera;
      key("Escape");
      await new Promise<void>((done) => {
        const look = () => (engine.camera.scale === scale ? void setTimeout(look) : done());
        look();
      });
      engine.select(["two"]);
      key("Enter");
    });
    await expect(words(page, "Beach")).toBeFocused();
    await expect.poll(async () => (await camera(page)).scale).toBeCloseTo(near.scale, 4);
    await waitForCameraLanded(page);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(600);
    await isBack(page, before);
  });

  test("is not taken after a right-click, whose menu is of that place, nor by a later click", async ({
    page,
  }) => {
    await turned(page, 80, 120, 460);
    await writes(page);
    const close = await camera(page);
    const at = await beside(page);
    const menu = page.getByRole("menu", { name: "Canvas menu" });
    await page.mouse.click(at.x, at.y, { button: "right" });
    await expect(menu).toBeVisible();
    await page.waitForTimeout(600);
    expect(await camera(page)).toEqual(close);
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await page.mouse.click(at.x - 30, at.y + 30);
    await page.waitForTimeout(600);
    expect(await camera(page)).toEqual(close);
    expect(await noteOf(page, "one")).toBe(TYPED);
    expect(await selection(page)).toEqual([]);
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("a scene of 60 by 100 is come close to", async ({ page }) => {
    await turned(page, 60, 100);
    await writes(page);
    await expect(back(page, "Intro")).toBeInViewport({ ratio: 0.95 });
  });
});
