import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { inkArea, patchedElements, rectangleElement, type SceneElement } from "./board.ts";
import {
  SMALL_SCREENS,
  comeBack,
  draw,
  drawThrough,
  keysToBoard,
  level,
  nextFrame,
  sceneFrame,
  shapeRows,
  strokesOf,
  widthAt,
} from "./pen.ts";

/**
 * A line of one width, which is what the Draw tool draws until she says otherwise, and the
 * Pressure row that says otherwise (`docs/reference/drawing.md` › Constant and Variable).
 *
 * The engine proves the law and every carry (`ci_freehand_even.rs`). Here: the glass, the
 * host's word for a pen, and what the browser remembers.
 */

const pressure = (page: Page) => page.getByRole("group", { name: "Pressure" });
const NOTICE = "Pen found: the line now follows pressure.";

/** A pen or a finger drawn along a level line, as the browser reports one. */
async function drag(
  page: Page,
  kind: "pen" | "touch",
  y: number,
  { x: from = 500, press = 0.3 } = {},
): Promise<void> {
  const browser = page.context().browser()?.browserType().name();
  test.skip(browser !== "chromium", "only Chromium's protocol can press a pen or a finger");
  const board = (await page.locator("canvas").first().boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  const places = level(from, y, 160);
  for (const [index, [x, at]] of [...places, places.at(-1)!].entries()) {
    const [first, last] = [index === 0, index === places.length];
    const place = { x: board.x + x, y: board.y + at };
    const force = last ? 0 : press + (0.6 * index) / places.length;
    if (kind === "touch") {
      await cdp.send("Input.dispatchTouchEvent", {
        type: first ? "touchStart" : last ? "touchEnd" : "touchMove",
        touchPoints: last ? [] : [{ ...place, force: 1 }],
      });
    } else {
      await cdp.send("Input.dispatchMouseEvent", {
        type: first ? "mousePressed" : last ? "mouseReleased" : "mouseMoved",
        ...place,
        button: "left",
        buttons: last ? 0 : 1,
        clickCount: 1,
        pointerType: "pen",
        force,
      });
    }
    await nextFrame(page);
  }
  await cdp.detach();
}

test("a line drawn with a mouse is one width from end to end, and its ends are round", async ({
  page,
}) => {
  const board = await draw(page);
  await page
    .getByRole("group", { name: "Stroke width" })
    .getByRole("button", { name: "L", exact: true })
    .click();
  await drawThrough(board, level(500, 300, 160));
  for (const along of [5, 80, 155]) {
    const wide = await widthAt(page, 500 + along, 300);
    expect(Math.abs(wide - 4), `${wide} at ${along}`).toBeLessThan(0.3);
  }
  const long = (await inkArea(page, { left: 480, right: 680, top: 299, bottom: 301 })) / 2;
  expect(Math.abs(long - 164), `${long} long: 160, and half a width at each end`).toBeLessThan(1);
  const [stroke] = await strokesOf(page);
  expect(stroke!.strokeOptions).toEqual({ variability: "constant" });
  await expect
    .poll(async () => (await patchedElements(page)).at(-1)?.strokeOptions, "and it is saved")
    .toEqual({ variability: "constant" });
});

test("Pressure makes a stroke even or not, and is kept for the next visit", async ({ page }) => {
  const board = await draw(page);
  await expect(pressure(page).getByRole("button", { name: "Constant" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await pressure(page).getByRole("button", { name: "Variable" }).click();
  await drawThrough(board, level(500, 300, 160));
  expect((await strokesOf(page))[0]!.strokeOptions).toEqual({ variability: "variable" });
  await comeBack(page);
  await expect(pressure(page).getByRole("button", { name: "Variable" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("a stroke of before is as it was, and one press of Constant makes it even", async ({
  page,
}) => {
  const old = {
    ...rectangleElement("old", 520, 300),
    type: "freedraw",
    width: 300,
    height: 1,
    strokeWidth: 12,
    points: Array.from({ length: 16 }, (_, i) => [i * 20, 0]),
  } as SceneElement;
  await draw(page, [old]);
  expect(Math.abs((await widthAt(page, 660, 300)) - 4.8), "thinned by its speed").toBeLessThan(0.5);
  await page.evaluate(() => window.__drawEngine!.select(["old"]));
  await expect(pressure(page).getByRole("button", { name: "Variable" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  // Smoothing is for the strokes to come: there is no row for one already drawn.
  await expect(page.getByRole("slider", { name: "Smoothing" })).toHaveCount(0);
  await pressure(page).getByRole("button", { name: "Constant" }).click();
  await nextFrame(page);
  expect((await strokesOf(page))[0]!.strokeOptions).toEqual({ variability: "constant" });
  await keysToBoard(page);
  await page.keyboard.press("ControlOrMeta+z");
  expect("strokeOptions" in (await strokesOf(page))[0]!).toBe(false);
});

test("the first real pen turns the row to Variable, says so once, and is remembered", async ({
  page,
}) => {
  await draw(page);
  await drag(page, "pen", 300);
  await expect(page.getByText(NOTICE)).toBeVisible();
  await expect(pressure(page).getByRole("button", { name: "Variable" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const [first] = await strokesOf(page);
  expect(first!.strokeOptions).toEqual({ variability: "variable" });
  expect(first!.pressures!.length).toBe(first!.points!.length);
  // She sets it back, and it stays: with a pen in hand, and on the next visit.
  await pressure(page).getByRole("button", { name: "Constant" }).click();
  await drag(page, "pen", 360);
  expect((await strokesOf(page))[1]!.strokeOptions).toEqual({ variability: "constant" });
  await comeBack(page);
  await drag(page, "pen", 420);
  expect((await strokesOf(page)).at(-1)!.strokeOptions).toEqual({ variability: "constant" });
  await expect(page.getByText(NOTICE)).toHaveCount(0);
});

test("the notice of a pen opens the row it is about, folded away or not", async ({ page }) => {
  await draw(page);
  const panel = page.getByRole("complementary", { name: "Style inspector" });
  await panel.getByRole("button", { name: "Style", exact: true }).click();
  await expect(pressure(page)).toHaveCount(0);
  await drag(page, "pen", 300);
  await page.getByRole("button", { name: "Change it", exact: true }).click();
  await expect(pressure(page).getByRole("button", { name: "Variable" })).toBeInViewport();
  await expect(page.getByText(NOTICE)).toHaveCount(0);
});

test("the Draw entrance draws an even line as wide as it will be", async ({ page }) => {
  const line = {
    ...rectangleElement("line", 520, 300),
    type: "freedraw",
    width: 300,
    height: 1,
    strokeWidth: 12,
    frameId: "scene",
    strokeOptions: { variability: "constant" },
    points: Array.from({ length: 16 }, (_, i) => [i * 20, 0]),
  } as SceneElement;
  await draw(page, [{ ...sceneFrame(440, 190, 480, 360), pathStep: 0 }, line]);
  const show = async (at: number) => {
    await page.evaluate((t) => window.__drawEngine!.setPlayback("scene", t), at);
    await nextFrame(page);
    await nextFrame(page);
  };
  const drawMs = await page.evaluate(() => window.__drawEngine!.scenePlan()[0]!.drawMs);
  await show(drawMs * 0.5);
  expect(Math.abs((await widthAt(page, 540, 300)) - 12), "what there is of it").toBeLessThan(0.5);
  expect(await widthAt(page, 815, 300), "and not all of it").toBeLessThan(0.5);
  await show(drawMs + 10_000);
  expect(Math.abs((await widthAt(page, 815, 300)) - 12), "all of it").toBeLessThan(0.5);
});

for (const form of SMALL_SCREENS) {
  test.describe(form.name, () => {
    test.use(form.use);

    test("the notice of a pen opens the rows at Pressure, which are behind two taps", async ({
      page,
    }) => {
      await draw(page);
      await drag(page, "pen", 300, { x: 80 });
      await page.getByRole("button", { name: "Change it", exact: true }).tap();
      const choice = shapeRows(page).getByRole("group", { name: "Pressure" });
      await expect(choice.getByRole("button", { name: "Variable" })).toBeInViewport();
      await choice.getByRole("button", { name: "Constant" }).tap();
      await expect(choice.getByRole("button", { name: "Constant" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
    });

    test("has Pressure and Smoothing behind More", async ({ page }) => {
      await draw(page);
      await form.opener(page).tap();
      const rows = shapeRows(page);
      await expect(rows.getByRole("group", { name: "Pressure" })).toHaveCount(0);
      const more = rows.getByRole("button", { name: "More", exact: true });
      await more.tap();
      await expect(more).toHaveAttribute("aria-expanded", "true");
      await rows.getByRole("button", { name: "Variable", exact: true }).tap();
      await expect(rows.getByRole("button", { name: "Variable", exact: true })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      // A finger's smoothing before anything has been drawn: the screen is a finger's.
      await expect(rows.getByText("Smoothing — 20%", { exact: true })).toBeVisible();
      await rows.getByRole("slider", { name: "Smoothing" }).fill("60");
      await expect(rows.getByText("Smoothing — 60%", { exact: true })).toBeVisible();
    });
  });
}

test.describe("a finger", () => {
  test.use({ viewport: { width: 1180, height: 820 }, hasTouch: true });

  test("draws the even line too, however hard its glass says it presses", async ({ page }) => {
    await draw(page);
    await drag(page, "touch", 300);
    const [stroke] = await strokesOf(page);
    expect(stroke!.strokeOptions).toEqual({ variability: "constant" });
    await expect(page.getByText(NOTICE)).toHaveCount(0);
    for (const along of [5, 80, 155]) {
      expect(Math.abs((await widthAt(page, 500 + along, 300)) - 2), `${along}`).toBeLessThan(0.3);
    }
  });
});
