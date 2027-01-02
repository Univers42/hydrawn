import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { openBoard, rectangleElement, type SceneElement } from "./board.ts";

/**
 * The presentation's bar while a film plays: out of the picture two seconds after the
 * pointer last moved, however the play was started and from scene to scene, and back at
 * whatever a person does (`docs/reference/presentation.md` › "The bar"). What is asked is
 * what an eye, a click and a screen reader find there, never which class the bar wears.
 */

const SCENES = 9;
const HOLD_MS = 1_800;

/** Nine scenes side by side, each with a box, each held long enough to outlast the bar. */
const FILM: SceneElement[] = Array.from({ length: SCENES }, (_, index) => [
  {
    ...rectangleElement(`scene-${index}`, index * 1_200, 0),
    type: "frame",
    width: 960,
    height: 540,
    name: `Scene ${index + 1}`,
    scene: { hold: HOLD_MS, transition: "cut" },
  } as SceneElement,
  {
    ...rectangleElement(`box-${index}`, index * 1_200 + 300, 150),
    width: 360,
    height: 240,
    backgroundColor: "#a5d8ff",
    frameId: `scene-${index}`,
    enter: { kind: "none" },
  } as SceneElement,
]).flat();

/** Whether the bar is there to be seen, now: painted at all, whatever its class says. */
const seen = (page: Page): Promise<boolean> =>
  page.evaluate(() => {
    const bar = document.querySelector(".present-bar");
    if (!bar) return false;
    const { opacity, visibility } = getComputedStyle(bar);
    return visibility === "visible" && Number(opacity) > 0;
  });

/** Looks at the bar at every frame for `ms`: in how many of them it was seen. */
const framesSeen = (page: Page, ms: number): Promise<{ seen: number; of: number }> =>
  page.evaluate(
    (ms) =>
      new Promise((done) => {
        const count = { seen: 0, of: 0 };
        const until = performance.now() + ms;
        const look = (): void => {
          const style = getComputedStyle(document.querySelector(".present-bar")!);
          count.of += 1;
          if (style.visibility === "visible" && Number(style.opacity) > 0) count.seen += 1;
          if (performance.now() < until) requestAnimationFrame(look);
          else done(count);
        };
        look();
      }),
    ms,
  );

const scene = (page: Page): Promise<string> =>
  page.evaluate(() => document.querySelector(".present-bar .counter")?.textContent ?? "");

/** What has the keys, and whether it is the bar or in it. */
const barHasFocus = (page: Page): Promise<boolean> =>
  page.evaluate(() => document.activeElement?.closest(".present-bar") !== null);

/** Gone two seconds after the pointer stopped, and the quarter of a second it fades in. */
const expectGone = (page: Page): Promise<void> =>
  expect.poll(() => seen(page), { timeout: 3_500 }).toBe(false);

const expectSeen = (page: Page, why: string): Promise<void> =>
  expect.poll(() => seen(page), { message: why, timeout: 1_000 }).toBe(true);

const byTheBar = async (page: Page): Promise<void> => {
  await page.keyboard.press("Control+Alt+p");
  await page.getByRole("button", { name: "Play the video" }).click();
};
const byThePanel = async (page: Page): Promise<void> => {
  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  await page.getByRole("button", { name: "▶ Play" }).click();
};
const byTheChord = (page: Page): Promise<void> => page.keyboard.press("Alt+Shift+p");

for (const [how, play] of [
  ["the bar's button", byTheBar],
  ["the panel's Play", byThePanel],
  ["the chord", byTheChord],
] as const) {
  test(`played by ${how}, the bar leaves the picture two seconds after the pointer stops, and stays away from scene to scene`, async ({
    page,
  }) => {
    await openBoard(page, "bar", { scene: FILM });
    await play(page);
    await expectSeen(page, "it is up");
    await expectGone(page);
    const from = await scene(page);
    const count = await framesSeen(page, HOLD_MS * 2);
    expect(count.seen, `of ${count.of} frames`).toBe(0);
    expect(await scene(page), "scenes changed meanwhile").not.toBe(from);

    // Gone for everyone: a screen reader, the keys, and a press meant for the picture.
    await expect(page.getByRole("group", { name: "Presentation controls" })).toHaveCount(0);
    expect(await barHasFocus(page)).toBe(false);
    expect(
      await page.evaluate(() => {
        const box = document.querySelector(".present-bar")!.getBoundingClientRect();
        const at = [box.x + box.width / 2, box.y + box.height / 2] as const;
        return document.elementFromPoint(...at)?.closest(".present-bar") === null;
      }),
    ).toBe(true);

    await page.mouse.move(400, 300);
    await page.mouse.move(410, 300);
    await expectSeen(page, "the pointer moved");
    await expectGone(page);
  });
}

test("with the keys alone: each one the show answers works on a bar that is away, and brings it back", async ({
  page,
}) => {
  await openBoard(page, "bar", { scene: FILM });
  await byTheChord(page);
  await expectGone(page);

  await page.keyboard.press("ArrowRight");
  await expectSeen(page, "an arrow");
  await expectGone(page);

  // A key the show has no use for is not a person asking for the bar.
  await page.keyboard.press("x");
  expect((await framesSeen(page, 300)).seen).toBe(0);

  await page.keyboard.press("Space");
  await expect(page.getByRole("button", { name: "Play the video" })).toBeVisible();
  await expectSeen(page, "paused");
  const paused = await framesSeen(page, 2_800);
  expect(paused.seen, "paused, it stays").toBe(paused.of);

  await page.keyboard.press("Space");
  await expect(page.getByRole("button", { name: "Pause the video" })).toBeVisible();
  await expectGone(page);

  // Tab is how the controls are reached: they are seen before one has the focus.
  await page.keyboard.press("Tab");
  await expectSeen(page, "Tab");
  await expect(page.getByRole("button", { name: "Previous slide" })).toBeFocused();
  await expectGone(page);
  expect(await barHasFocus(page)).toBe(false);
  // The keys are the board's now, and no ring goes round the picture to say so.
  const ring = await page.evaluate(() => {
    const keys = document.activeElement!;
    return {
      on: keys.getAttribute("role"),
      line: getComputedStyle(keys).outlineStyle,
      // The one Tab gives the board, drawn inside its edge (`draw-chrome.css`).
      inside: getComputedStyle(keys, "::after").content,
    };
  });
  expect(ring).toEqual({ on: "application", line: "none", inside: "none" });

  await page.keyboard.press("Escape");
  await expect(page.locator(".present-bar")).toHaveCount(0);
});

test("the end of the film brings it back, for good", async ({ page }) => {
  await openBoard(page, "bar", { scene: FILM.slice(0, 4) });
  await byTheChord(page);
  await expectGone(page);
  await expect(page.getByRole("button", { name: "Play the video" })).toBeVisible({
    timeout: 15_000,
  });
  await expectSeen(page, "over");
  const over = await framesSeen(page, 2_800);
  expect(over.seen).toBe(over.of);

  // From here the scenes are stepped by hand again, and the bar is as it is by hand.
  await sentAwayByAPress(page);
  await expectAwayAtEachStep(page, ["ArrowLeft", "ArrowRight"]);
});

/** A press on the picture takes the keys from the bar, which then fades as it always did. */
const sentAwayByAPress = async (page: Page): Promise<void> => {
  await page.mouse.click(600, 300);
  await expectGone(page);
};

/** Each key steps, and in none of the frames after it is the bar over the scene. */
const expectAwayAtEachStep = async (page: Page, keys: readonly string[]): Promise<void> => {
  for (const key of keys) {
    const from = await scene(page);
    await page.keyboard.press(key);
    const after = await framesSeen(page, 700);
    expect(after.seen, `${key}: seen in ${after.seen} of ${after.of} frames`).toBe(0);
    expect(await scene(page), `${key} stepped`).not.toBe(from);
  }
};

test("stepped by hand, a bar that a press on the picture sent away is not brought back by the keys that step", async ({
  page,
}) => {
  await openBoard(page, "bar", { scene: FILM });
  await page.keyboard.press("Control+Alt+p");
  await expectSeen(page, "it is up");
  // It has the keys, and stays for as long as it has them.
  const kept = await framesSeen(page, 2_800);
  expect(kept.seen, "with the keys, it stays").toBe(kept.of);

  await sentAwayByAPress(page);
  await expectAwayAtEachStep(page, ["ArrowRight", "PageDown", "ArrowLeft"]);

  // The pointer is how it is asked for.
  await page.mouse.move(400, 300);
  await page.mouse.move(410, 300);
  await expectSeen(page, "the pointer moved");
});

test("asked for less motion, it cuts", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openBoard(page, "bar", { scene: FILM });
  await byTheChord(page);
  await expectGone(page);
  const between = await page.evaluate(
    () => getComputedStyle(document.querySelector(".present-bar")!).transitionDuration,
  );
  expect(between.split(", ").every((each) => parseFloat(each) < 0.001)).toBe(true);
});

test.describe("by touch", () => {
  test.use({ hasTouch: true });

  test("a tap where the bar was brings it back and presses none of its buttons", async ({
    page,
  }) => {
    await openBoard(page, "bar", { scene: FILM });
    await byTheChord(page);
    await expectGone(page);
    const exit = await page.evaluate(() => {
      const box = document.querySelector(".present-bar .exit")!.getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    });
    await page.touchscreen.tap(exit.x, exit.y);
    await expectSeen(page, "it is up");
    await page.waitForTimeout(600);
    await expect(page.locator(".present-bar"), "the show goes on").toHaveCount(1);

    // And once it is there, its buttons are buttons.
    await page.touchscreen.tap(exit.x, exit.y);
    await expect(page.locator(".present-bar")).toHaveCount(0);
  });
});
