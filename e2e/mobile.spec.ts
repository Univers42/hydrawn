import { expect, type Locator, type Page, test } from "@playwright/test";
import {
  activeTool,
  camera,
  elementKinds,
  openBoard,
  pickEraser,
  rectangleElement,
  regionInk,
  sceneElements,
  selection,
  waitForCameraLanded,
  type Board,
  type SceneElement,
  way,
  wayRow,
} from "./board.ts";
import {
  WALKING_LEG,
  legInk,
  nothingIsCutOff,
  theLegIsShownWhereItWent,
  theTapMovedTheAct,
} from "./smallRig.ts";
import { plannedPictureScene, setsTheOrderByATap } from "./pictures.ts";
import { colourFilm } from "./film.ts";
import {
  aPinchLeavesTheTool,
  aSlowStartIsAStroke,
  oneTapShutsTheMenu,
  pinchBetween,
} from "./hands.ts";

/**
 * The phone layout.
 *
 * The brief's contract: a phone instead of a scaled-down desktop — a bottom tool bar, a
 * compact style strip that covers nothing the person drew, overlays that fit the narrowest
 * screen this suite runs, and touch that draws with one finger and pans and pinches with
 * two. Viewports are fixed, `/v1/**` is stubbed (`openBoard`), and every gesture is real
 * touch input through CDP, so a failure here means the layout or the input handling
 * changed — never the viewport, the data, or the network.
 */

type Point = { x: number; y: number };

/** Everything fixed chrome that floats over the board, with a name for failure messages. */
interface ChromeBox {
  name: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

async function chromeBoxes(page: Page): Promise<ChromeBox[]> {
  return page.evaluate(() => {
    const nodes = Array.from(
      document.querySelectorAll<HTMLElement>(
        ".draw-chrome header.draw-header, .draw-chrome [data-viewport-ui]",
      ),
    );
    return nodes
      .map((node) => {
        const r = node.getBoundingClientRect();
        return {
          name: node.getAttribute("aria-label") ?? node.tagName.toLowerCase(),
          left: r.left,
          top: r.top,
          right: r.right,
          bottom: r.bottom,
        };
      })
      .filter((box) => box.right > box.left && box.bottom > box.top);
  });
}

function expectInside(box: ChromeBox, size: { width: number; height: number }): void {
  const slack = 0.5; // half-pixel rounding in the compositor, no more.
  expect(box.left, `${box.name} left edge`).toBeGreaterThanOrEqual(-slack);
  expect(box.right, `${box.name} right edge`).toBeLessThanOrEqual(size.width + slack);
  expect(box.top, `${box.name} top edge`).toBeGreaterThanOrEqual(-slack);
  expect(box.bottom, `${box.name} bottom edge`).toBeLessThanOrEqual(size.height + slack);
}

function boxesIntersect(
  a: ChromeBox,
  b: { left: number; top: number; right: number; bottom: number },
): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

/**
 * The touch input pipeline, driven by hand: CDP is the only way this suite can hold two
 * fingers down, and it goes through Chromium's own input pipeline, so the page sees the
 * same PointerEvents a real finger produces.
 */
function touch(page: Page) {
  return page.context().newCDPSession(page);
}

function single(pts: { x: number; y: number }): { x: number; y: number; id: number }[] {
  return [{ x: Math.round(pts.x), y: Math.round(pts.y), id: 1 }];
}

function pair(a: { x: number; y: number }, b: { x: number; y: number }) {
  return [
    { x: Math.round(a.x), y: Math.round(a.y), id: 1 },
    { x: Math.round(b.x), y: Math.round(b.y), id: 2 },
  ];
}

/** One finger down, along, up — a stroke drawn the way a thumb does it. */
async function touchStroke(page: Page, from: Point, to: Point, steps = 6): Promise<void> {
  const session = await touch(page);
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: single(from) });
  for (let step = 1; step <= steps; step++) {
    await session.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: single({
        x: from.x + ((to.x - from.x) * step) / steps,
        y: from.y + ((to.y - from.y) * step) / steps,
      }),
    });
  }
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

/** A pinch: two symmetric fingers spreading from `from` px apart to `to` px apart. */
async function pinch(
  page: Page,
  at: Point,
  spread: { from: number; to: number },
  steps = 4,
): Promise<void> {
  const session = await touch(page);
  const points = (half: number) => pair({ x: at.x - half, y: at.y }, { x: at.x + half, y: at.y });
  await session.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: points(spread.from / 2),
  });
  for (let step = 1; step <= steps; step++) {
    await session.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: points((spread.from + ((spread.to - spread.from) * step) / steps) / 2),
    });
  }
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

/** A two-finger drag: two fingers held one distance apart, moved together. */
async function twoFingerDrag(page: Page, at: Point, delta: Point, steps = 4): Promise<void> {
  const session = await touch(page);
  const points = (dx: number, dy: number) =>
    pair({ x: at.x - 40 + dx, y: at.y + dy }, { x: at.x + 40 + dx, y: at.y + dy });
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: points(0, 0) });
  for (let step = 1; step <= steps; step++) {
    await session.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: points((delta.x * step) / steps, (delta.y * step) / steps),
    });
  }
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

/** A long press: one finger down, still, until the menu-timeout runs out under it. */
async function longPress(page: Page, at: Point): Promise<void> {
  const session = await touch(page);
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: single(at) });
  await page.waitForTimeout(700);
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

/** Where the canvas is clear of chrome, in viewport coordinates. */
function openArea(board: Board): { x: number; y: number } {
  const midX = board.box.x + board.box.width / 2;
  const midY = board.box.y + 90 + (board.box.height - 220) / 2;
  return { x: midX, y: midY };
}

/**
 * A shape's on-screen box, taken from the engine — not from a formula of ours.
 *
 * The same conversion `clickElement` trusted before this spec existed: the element's
 * model box through the camera, on the canvas element's client rect.
 */
async function shapeScreenBox(page: Page, index: number) {
  return page.evaluate((which) => {
    const engine = window.__drawEngine!;
    const element = JSON.parse(engine.exportJson()).elements[which];
    const canvas = document.querySelector("canvas")!.getBoundingClientRect();
    const { x, y, scale } = engine.camera;
    return {
      name: `shape ${element.type}`,
      left: canvas.left + element.x * scale + x,
      top: canvas.top + element.y * scale + y,
      right: canvas.left + (element.x + element.width) * scale + x,
      bottom: canvas.top + (element.y + element.height) * scale + y,
    };
  }, index);
}

/** Asserts a shape's screen box is clear of every floating bar. */
async function expectShapeUncovered(page: Page, index: number): Promise<void> {
  const shape = await shapeScreenBox(page, index);
  for (const chrome of await chromeBoxes(page)) {
    expect(boxesIntersect(chrome, shape), `${chrome.name} covers ${shape.name}`).toBe(false);
  }
}

/**
 * The Animate and Scene sheets (`docs/reference/mobile.md` › "Animate and Scene"): a
 * scene with a body and an arm whose left end lies over the body, so a joint put on that
 * end is pinned to the body.
 */
const SCENE_FRAME = {
  ...rectangleElement("scene", -160, -200),
  type: "frame",
  width: 320,
  height: 300,
  name: "One",
} as SceneElement;

const part = (
  id: string,
  at: { x: number; y: number; width: number; height: number },
  more: Partial<SceneElement> = {},
): SceneElement =>
  ({
    ...rectangleElement(id, at.x, at.y),
    ...at,
    backgroundColor: "#a5d8ff",
    fillStyle: "solid",
    frameId: "scene",
    ...more,
  }) as SceneElement;

const BODY = part("body", { x: -120, y: -100, width: 90, height: 140 });
const ARM = part("arm", { x: -40, y: -70, width: 150, height: 20 });
const RIG = [SCENE_FRAME, BODY, ARM];

/** Opens the scene, fitted to the screen, with `ids` selected. */
async function openRig(page: Page, ids: string[], scene: SceneElement[] = RIG): Promise<void> {
  await openBoard(page, "small", { scene });
  await page.evaluate(() => window.__drawEngine!.zoomToFit());
  await waitForCameraLanded(page);
  await page.evaluate((which) => window.__drawEngine!.select(which), ids);
}

const strip = (page: Page) => page.getByRole("toolbar", { name: "Shape actions" });

/** Taps a button of the strip and answers the sheet it opens. */
async function openSheet(page: Page, name: string): Promise<Locator> {
  await strip(page).getByRole("button", { name, exact: true }).tap();
  const sheet = page.getByRole("dialog", { name, exact: true });
  await expect(sheet, `the ${name} sheet`).toBeVisible();
  // Animate and Scene bring the scene above themselves: where a thing is, is asked after.
  await waitForCameraLanded(page);
  return sheet;
}

const choice = (sheet: Locator, group: string, name: string) =>
  sheet.getByRole("group", { name: group }).getByRole("button", { name, exact: true });

const elementById = async (page: Page, id: string) =>
  (await sceneElements(page)).find((element) => element.id === id)!;

/** Where a point of the board is on the screen: the engine's camera, on the canvas's box. */
function onScreen(page: Page, world: Point): Promise<Point> {
  return page.evaluate((at) => {
    const engine = window.__drawEngine!;
    const canvas = document.querySelector("canvas")!.getBoundingClientRect();
    const { x, y, scale } = engine.camera;
    return { x: canvas.left + at.x * scale + x, y: canvas.top + at.y * scale + y };
  }, world);
}

/** One finger down and up where it is: a tap, through the same pipeline as the strokes. */
async function tapAt(page: Page, at: Point): Promise<void> {
  const session = await touch(page);
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: single(at) });
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

/** The bar over the board while the next tap is the sheet's. */
const pickBar = (page: Page) => page.locator(".pick-hint");

/** The leg both small screens walk (`smallRig.ts`), under this spec's body. */
const LEG = WALKING_LEG;
const WALKER = [SCENE_FRAME, BODY, LEG];

test.describe("phone portrait 390×844", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("the chrome stays inside the screen and the bars do not overlap", async ({ page }) => {
    await openBoard(page);
    const boxes = await chromeBoxes(page);
    expect(boxes.length, "there is chrome at all").toBeGreaterThan(0);
    const size = page.viewportSize()!;
    for (const box of boxes) expectInside(box, size);
    for (const a of boxes) {
      for (const b of boxes) {
        if (a === b) continue;
        expect(boxesIntersect(a, b), `${a.name} overlaps ${b.name}`).toBe(false);
      }
    }
  });

  test("has no timeline yet: no button for it, and its key opens none", async ({ page }) => {
    const board = await openBoard(page, "e2e", { scene: colourFilm([{ holdMs: 1000 }]) });
    await expect(page.getByRole("button", { name: /timeline/i })).toHaveCount(0);
    const area = openArea(board);
    await page.touchscreen.tap(area.x, area.y);
    await page.keyboard.press("Alt+KeyB");
    // The tick a press would have been drawn in, and one more.
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );
    await expect(page.getByRole("region", { name: "Timeline" })).toHaveCount(0);
  });

  test("a rectangle drawn by touch is never covered by chrome", async ({ page }) => {
    const board = await openBoard(page);
    const area = openArea(board);

    // The shapes button on the bottom bar opens its popover; pick the rectangle.
    await page.getByRole("button", { name: /^Shapes \(/ }).click();
    await page.getByRole("menuitemradio", { name: "Rectangle" }).click();
    await touchStroke(page, { x: area.x - 70, y: area.y - 40 }, { x: area.x + 70, y: area.y + 60 });

    const kinds = await elementKinds(page);
    expect(kinds).toContain("rectangle");
    await expectShapeUncovered(page, kinds.lastIndexOf("rectangle"));
  });

  test("a tool tapped straight after a quick drag on the board is taken, at the first tap", async ({
    page,
  }) => {
    // A finger that leaves the board still moving is, to the browser, a fling — on a
    // board that scrolls nowhere. A touch that lands while that fling "runs", about a
    // second, stops it and is not a tap: the button under it had its pointer down and
    // up and no click. Draw a frame, tap Draw: nothing — and the stroke meant for the
    // body dragged the frame. The board cancels its own touch moves, so there is no
    // fling to stop (`engine/src/host/pointerInput.ts`).
    await openBoard(page);
    const tools = page.getByRole("toolbar", { name: "Drawing tools" });
    await tools.getByRole("button", { name: "More tools" }).tap();
    await page.getByRole("menuitemradio", { name: "Frame" }).tap();
    expect(await activeTool(page)).toBe("frame");
    // Six moves and up, with no pause at the end: the finger is still moving.
    await touchStroke(page, { x: 60, y: 250 }, { x: 300, y: 560 });
    const frames = (await sceneElements(page)).filter((element) => element.type === "frame");
    expect(frames.length, "the frame was drawn").toBe(1);
    expect(await activeTool(page), "and the tool went back to selecting").toBe("select");

    // One finger down and up on Draw, at once.
    const draw = (await tools.getByRole("button", { name: /^Draw/ }).boundingBox())!;
    await tapAt(page, { x: draw.x + draw.width / 2, y: draw.y + draw.height / 2 });
    await expect.poll(() => activeTool(page), "the first tap takes the pen").toBe("freedraw");

    // And the next drag is a stroke in the frame, which has not moved.
    await touchStroke(page, { x: 120, y: 330 }, { x: 240, y: 470 });
    const after = await sceneElements(page);
    expect(after.filter((element) => element.type === "freedraw").length, "a stroke").toBe(1);
    const frame = after.find((element) => element.type === "frame")!;
    expect([frame.x, frame.y], "the frame is where it was drawn").toEqual([
      frames[0]!.x,
      frames[0]!.y,
    ]);
    // The same after a stroke: undo, tapped the moment the finger is up, undoes it.
    const undo = (await page.getByRole("button", { name: "Undo" }).first().boundingBox())!;
    await tapAt(page, { x: undo.x + undo.width / 2, y: undo.y + undo.height / 2 });
    await expect
      .poll(
        async () => (await sceneElements(page)).filter((each) => each.type === "freedraw").length,
      )
      .toBe(0);
  });

  test("the style strip changes a stroke colour and its popover closes", async ({ page }) => {
    await openBoard(page);
    // The style rows are the selection's: with nothing selected and no tool in hand there
    // is nothing for them to act on (the oracle's own predicate). Undo and redo are left.
    await expect(
      page.getByRole("toolbar", { name: "Shape actions" }),
      "nothing to style without a selection",
    ).toHaveCount(0);
    await expect(
      page.getByRole("toolbar", { name: "Undo and redo" }).getByRole("button"),
    ).toHaveCount(2);

    // A rectangle, selected: the strip's rows are what a selection fills in.
    await page.evaluate(() => {
      const engine = window.__drawEngine!;
      const canvas = document.querySelector("canvas")!.getBoundingClientRect();
      const id = engine.insertDefaultShape("rectangle", canvas.width / 2, canvas.height / 2);
      if (id) engine.select([id]);
    });

    const strip = page.getByRole("toolbar", { name: "Shape actions" });
    await expect(strip).toBeVisible();

    await strip.getByRole("button", { name: "Stroke" }).click();
    const dialog = page.getByRole("dialog", { name: "Stroke colour picker" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: /^Red —/ }).click();
    await expect(dialog).toBeHidden();

    // And the shape is red: the pick reached the engine, not only the picker.
    const stroke = await page.evaluate(() => {
      const engine = window.__drawEngine!;
      const element = JSON.parse(engine.exportJson()).elements.find(
        (el: { type: string }) => el.type === "rectangle",
      );
      return element.strokeColor;
    });
    expect(stroke, "the shape's stroke is the colour that was picked").toBe("#e03131");
  });

  test("a strip with more than it has room for is rolled, and none of its buttons is squeezed", async ({
    page,
  }) => {
    // A box, an arrow and a line of words, all selected: the strip has the rows of each.
    const arrow = {
      ...rectangleElement("arrow", 60, 420),
      type: "arrow",
      width: 200,
      height: 0,
      points: [
        [0, 0],
        [200, 0],
      ],
    } as unknown as SceneElement;
    const words = {
      ...rectangleElement("words", 90, 500),
      type: "text",
      width: 120,
      height: 25,
      text: "A line",
      originalText: "A line",
      fontSize: 20,
      fontFamily: 5,
      textAlign: "left",
      verticalAlign: "top",
    } as unknown as SceneElement;
    await openBoard(page, "e2e", { scene: [rectangleElement("box", 80, 260), arrow, words] });
    await page.evaluate(() => {
      const engine = window.__drawEngine!;
      engine.select(
        (JSON.parse(engine.exportJson()).elements as { id: string }[]).map(({ id }) => id),
      );
    });
    const strip = page.getByRole("toolbar", { name: "Shape actions" });
    await expect(strip).toBeVisible();

    const read = await strip.evaluate((row) => ({
      holds: row.scrollWidth,
      shows: row.clientWidth,
      buttons: [...row.querySelectorAll<HTMLElement>(":scope > button, :scope > .slot button")]
        .filter((button) => !button.closest(".swatches"))
        .map((button) => ({
          name: button.getAttribute("aria-label") ?? button.title,
          wide: button.getBoundingClientRect().width,
          high: button.getBoundingClientRect().height,
        })),
    }));
    expect(read.buttons.length, "the buttons of the strip").toBeGreaterThan(6);
    for (const { name, wide, high } of read.buttons) {
      expect(wide, `${name} is as wide as a slot of the plan`).toBeGreaterThanOrEqual(32);
      expect(high, `${name} is a finger tall`).toBeGreaterThanOrEqual(40);
    }
    // Squeezed, they all fitted, and the last two were too narrow for a thumb: what does
    // not fit is rolled to (`.mobile-strip-row` › `overflow-x`).
    expect(read.holds, "this selection asks for more than the strip shows").toBeGreaterThan(
      read.shows,
    );
  });

  test("a colour of the strip answers a finger beside its drop", async ({ page }) => {
    await openBoard(page, "e2e", { scene: [rectangleElement("box", 80, 260)] });
    await page.evaluate(() => window.__drawEngine!.select(["box"]));
    const strip = page.getByRole("toolbar", { name: "Shape actions" });
    for (const name of ["Stroke", "Background"]) {
      const drop = strip.getByRole("button", { name });
      const box = await drop.boundingBox();
      if (!box) throw new Error(`no ${name} in the strip`);
      // The drop is smaller than a finger; what answers for it is not: a finger tall, and
      // wide up to halfway to the drop beside it.
      const reached = await drop.evaluate(
        (button, { x, y }) => {
          const at = (dx: number, dy: number) => {
            const hit = document.elementFromPoint(x + dx, y + dy);
            return hit !== null && button.contains(hit);
          };
          return { over: at(0, -18), under: at(0, 18), before: at(-12, 0), after: at(12, 0) };
        },
        { x: box.x + box.width / 2, y: box.y + box.height / 2 },
      );
      expect(reached, `${name}: a finger 18px over or under, 12px beside`).toEqual({
        over: true,
        under: true,
        before: true,
        after: true,
      });
    }
  });

  test("a fold of the board panel answers a finger over and under its words", async ({ page }) => {
    await openBoard(page);
    await page.locator(".draw-header").getByRole("button", { name: "Board panel" }).click();
    const folds = page.locator("#panel-board h3 > button");
    await expect(folds.first()).toBeVisible();
    const reached = await folds.evaluateAll((all) =>
      all.map((fold) => {
        fold.scrollIntoView({ block: "center" });
        const box = fold.getBoundingClientRect();
        const at = (dy: number) => {
          const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2 + dy);
          return hit !== null && fold.contains(hit);
        };
        // A finger's height about the words: 40px, of which the line itself is 24.
        return { name: fold.textContent?.trim(), over: at(-18), under: at(18) };
      }),
    );
    expect(reached.length, "the folds of the panel").toBeGreaterThan(3);
    for (const fold of reached) {
      expect(fold, `the fold "${fold.name}"`).toMatchObject({ over: true, under: true });
    }
  });

  /** What the button of a colour says it is: `Background: #ffc9c9`. */
  const colourOf = (page: Page, name: string) =>
    page
      .getByRole("toolbar", { name: "Shape actions" })
      .getByRole("button", { name })
      .getAttribute("title");

  test("the colour picked for the next shape is the one its button shows", async ({ page }) => {
    await openBoard(page);
    await page
      .getByRole("toolbar", { name: "Drawing tools" })
      .getByRole("button", { name: /^Draw/ })
      .click();
    const strip = page.getByRole("toolbar", { name: "Shape actions" });
    await expect(strip).toBeVisible();
    await strip.getByRole("button", { name: "Background" }).click();
    const dialog = page.getByRole("dialog", { name: "Background colour picker" });
    await dialog.getByRole("button", { name: /^Red —/ }).click();
    await expect(dialog).toBeHidden();
    const next = await page.evaluate(() => window.__drawEngine!.getNextStyle().backgroundColor);
    expect(next).not.toBe("transparent");
    await expect.poll(() => colourOf(page, "Background")).toBe(`Background: ${next}`);
  });

  test("a colour's code can be typed to its end", async ({ page }) => {
    await openBoard(page);
    await page
      .getByRole("toolbar", { name: "Drawing tools" })
      .getByRole("button", { name: /^Draw/ })
      .click();
    const strip = page.getByRole("toolbar", { name: "Shape actions" });
    await strip.getByRole("button", { name: "Background" }).click();
    const dialog = page.getByRole("dialog", { name: "Background colour picker" });
    await dialog.getByRole("textbox").click();
    await page.keyboard.press("ControlOrMeta+a");
    // Three characters in, `ffc` is a colour already.
    await page.keyboard.type("ffc9c9", { delay: 30 });
    await expect(dialog, "shut under the finger that was typing").toBeVisible();
    expect(await page.evaluate(() => window.__drawEngine!.getNextStyle().backgroundColor)).toBe(
      "#ffc9c9",
    );
  });

  test("a pinch zooms, a two-finger drag pans, neither draws", async ({ page }) => {
    const board = await openBoard(page);
    const at = openArea(board);

    const start = await camera(page);
    await pinch(page, at, { from: 170, to: 90 });
    const zoomed = await camera(page);
    expect(zoomed.scale).not.toBeCloseTo(start.scale, 3);

    await pinch(page, at, { from: 90, to: 170 });
    const restored = await camera(page);
    expect(restored.scale).toBeCloseTo(start.scale, 0);

    const beforePan = await camera(page);
    await twoFingerDrag(page, at, { x: -90, y: 45 });
    const panned = await camera(page);
    expect(panned.x).not.toBeCloseTo(beforePan.x, 2);
    expect(panned.y).not.toBeCloseTo(beforePan.y, 2);

    expect(await sceneElements(page), "gestures draw nothing").toEqual([]);
  });

  test("a pinch with the pencil in hand leaves the pencil", async ({ page }) => {
    const board = await openBoard(page);
    for (const tool of ["freedraw", "rectangle", "arrow"]) {
      await aPinchLeavesTheTool(page, board, tool);
    }
  });

  /**
   * Two filled shapes, one under the other, with open board to their right: what two fingers
   * land on (`docs/reference/mobile.md` › "The touch"). Where each is on the glass is the
   * engine's to say (`shapeScreenBox`).
   */
  const filled = (id: string, y: number): SceneElement => ({
    ...rectangleElement(id, 60, y),
    backgroundColor: "#a5d8ff",
  });
  const UNDER_TWO_FINGERS = [filled("upper", 300), filled("lower", 460)];

  /** The middle of the upper shape, and a place on the open board level with it. */
  async function landings(page: Page): Promise<{ on: Point; beside: Point }> {
    const box = await shapeScreenBox(page, 0);
    const y = (box.top + box.bottom) / 2;
    return { on: { x: (box.left + box.right) / 2, y }, beside: { x: box.right + 60, y } };
  }

  test("a pinch whose first finger lands on a shape selects nothing and moves nothing", async ({
    page,
  }) => {
    await openBoard(page, "two-fingers", { scene: UNDER_TWO_FINGERS });
    const { on, beside } = await landings(page);
    // One finger alone there is on the shape: its tap takes it, and a tap beside lets go.
    await tapAt(page, on);
    expect(await selection(page)).toEqual(["upper"]);
    await tapAt(page, beside);
    expect(await selection(page)).toEqual([]);

    const before = await sceneElements(page);
    const zoom = (await camera(page)).scale;
    await pinchBetween(page, on, beside);
    expect((await camera(page)).scale, "the two fingers zoomed").toBeLessThan(zoom);
    expect(await selection(page), "the press a second finger interrupts is no click").toEqual([]);
    expect(await sceneElements(page), "and nothing of the drawing is changed").toEqual(before);
  });

  test("what was selected before a pinch is selected after it, wherever its first finger lands", async ({
    page,
  }) => {
    await openBoard(page, "two-fingers", { scene: UNDER_TWO_FINGERS });
    await page.evaluate(() => window.__drawEngine!.select(["lower"]));
    const before = await sceneElements(page);

    // On the open board, where one finger alone lets go of what is selected.
    const open = (await landings(page)).beside;
    const further = { x: open.x + 120, y: open.y };
    expect(further.x, "both of them on the glass").toBeLessThan(page.viewportSize()!.width - 10);
    let zoom = (await camera(page)).scale;
    await pinchBetween(page, open, further);
    expect((await camera(page)).scale, "the two fingers zoomed").toBeLessThan(zoom);
    expect(await selection(page), "a pinch begun on the open board").toEqual(["lower"]);

    // On another shape, where one finger alone takes that one in its place.
    const shape = await landings(page);
    zoom = (await camera(page)).scale;
    await pinchBetween(page, shape.on, shape.beside);
    expect((await camera(page)).scale, "and zoomed again").toBeLessThan(zoom);
    expect(await selection(page), "a pinch begun on another shape").toEqual(["lower"]);
    expect(await sceneElements(page), "and nothing of the drawing is changed").toEqual(before);
  });

  // FIXME, and not for the web app to mend: it needs an engine method that is not there.
  //
  // Red as it stands (2027-01-02): `upper` goes from (60, 300) to (66, 303), the 6 px by 3
  // the first finger crept before the second landed. The first finger's press picked the
  // shape up and its moves dragged it, as one finger's should, with no wait for a second.
  // The second finger's arrival then has one way out of that drag, `engine.cancelPointer()`,
  // and for a drag that is a commit: `cancel_pointer_step` settles an `Interaction::Move`
  // where it was left, as a step of history that is saved and sent
  // (`engine/crates/draw-engine/src/engine/pointer_end.rs`).
  //
  // What it needs: the engine's own `abandon_gesture` (`src/engine/peers.rs` beside it,
  // private, reached today only when a peer takes what is being dragged) behind a binding —
  // an `abandonPointer()` beside `cancelPointer()` in `src/wasm/input.rs` — that ends the
  // press, puts back everything it changed from the scene's baseline, takes no step, and
  // leaves the selection as it was before the press and the tool in hand.
  // `DrawSurface.svelte` › `cancelEngineGesture` then calls that and nothing else.
  //
  // Not `undo()` after the commit: it would leave the move as a step to redo, drop what was
  // there to redo, and write every element twice (its version 1 is 2 after the pinch and 3
  // after an undo) — which the last line but one would catch.
  test.fixme("a first finger that creeps on a shape before the second lands moves nothing", async ({
    page,
  }) => {
    await openBoard(page, "two-fingers", { scene: UNDER_TWO_FINGERS });
    const { on, beside } = await landings(page);
    const before = await sceneElements(page);
    const zoom = (await camera(page)).scale;
    await pinchBetween(page, on, beside, true);
    expect((await camera(page)).scale, "the two fingers zoomed").toBeLessThan(zoom);
    const places = (elements: SceneElement[]) => elements.map(({ id, x, y }) => ({ id, x, y }));
    expect(places(await sceneElements(page)), "no element changed place").toEqual(places(before));
    // Nor was one put back by a second edit: its stamp is the one it had.
    expect(await sceneElements(page), "nor was one written again").toEqual(before);
    expect(await selection(page)).toEqual([]);
  });

  test("a finger that rests before it draws opens no menu and loses no stroke", async ({
    page,
  }) => {
    await aSlowStartIsAStroke(page, await openBoard(page));
  });

  test("one tap shuts the menu a long press opened", async ({ page }) => {
    await oneTapShutsTheMenu(page, await openBoard(page));
  });

  test("the menu a long press opens prints no key, and all of it is within a finger's reach", async ({
    page,
  }) => {
    const board = await openBoard(page, "small", {
      scene: [{ ...BODY, type: "frame", film: "Draft", frameId: null }],
    });
    await page.evaluate(() => window.__drawEngine!.zoomToFit());
    await waitForCameraLanded(page);
    const box = await shapeScreenBox(page, 0);
    await page.evaluate(() => window.__drawEngine!.select(["body"]));
    expect(board).toBeTruthy();
    await longPress(page, { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 });
    const menu = page.getByRole("menu", { name: "Canvas menu" });
    await expect(menu).toBeVisible();
    await expect(menu, "there is no key to press").not.toContainText(/Ctrl|Alt|Shift|⇧|⌫/);
    for (const name of ["Put in a presentation…", "Take out of “Draft”"]) {
      const row = menu.getByRole("menuitem", { name });
      await expect(row).toBeVisible();
      expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(40);
    }
    const dock = (await page.locator(".mobile-dock").boundingBox())!;
    const lies = (await menu.boundingBox())!;
    expect(lies.y + lies.height, "it ends over the bars").toBeLessThanOrEqual(dock.y);
    await menu.getByRole("menuitem", { name: "Delete" }).tap();
    expect((await sceneElements(page)).filter((element) => !element.isDeleted)).toEqual([]);
  });

  test("with less motion asked for, Show it and Undo are side by side, a finger's size each", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openRig(page, ["arm"]);
    const sheet = await openSheet(page, "Animate");
    const line = sheet.locator('[data-preview-line="enter"]');
    const before = (await line.boundingBox())!.height;
    await way(sheet, "enter", "slide").tap();
    const show = (await line.getByRole("button", { name: "Show it" }).boundingBox())!;
    const undo = (await line.getByRole("button", { name: "Undo" }).boundingBox())!;
    for (const button of [show, undo]) expect(button.height).toBeGreaterThanOrEqual(40);
    expect(Math.abs(show.y - undo.y), "on one line").toBeLessThan(1);
    expect(undo.x - (show.x + show.width), "and apart").toBeGreaterThanOrEqual(8);
    expect((await line.boundingBox())!.height, "nothing under it moved").toBe(before);
  });

  test("a wrong erase is taken back without changing tool", async ({ page }) => {
    await openBoard(page, "a-wrong-erase", { scene: [rectangleElement("box", 60, 200)] });
    const box = await shapeScreenBox(page, 0);
    await pickEraser(page, "object");
    const undo = page.getByRole("button", { name: "Undo", exact: true });
    const redo = page.getByRole("button", { name: "Redo", exact: true });
    await touchStroke(
      page,
      { x: box.left - 20, y: box.top + 20 },
      { x: box.right + 20, y: box.top + 20 },
    );
    const left = async () =>
      (await sceneElements(page)).filter((element) => !element.isDeleted).length;
    await expect.poll(left, "rubbed out").toBe(0);
    await undo.tap();
    await expect.poll(left, "and back").toBe(1);
    expect(await activeTool(page)).toBe("eraser");
    await redo.tap();
    await expect.poll(left).toBe(0);
    await undo.tap();
    await expect.poll(left).toBe(1);

    // Whatever is in hand, and with nothing selected: one Undo, on the screen.
    for (const tool of ["select", "hand", "lasso", "laser", "eraser", "freedraw"]) {
      await page.evaluate((name) => window.__drawEngine!.setTool(name), tool);
      await expect(undo, tool).toHaveCount(1);
      await expect(undo, tool).toBeInViewport({ ratio: 1 });
      await expect(redo, tool).toBeInViewport({ ratio: 1 });
    }
    // The board panel covers that end of the strip: they are in its head, beside its ×.
    await page.evaluate(() => window.__drawEngine!.setTool("select"));
    await page.getByRole("button", { name: "Board panel" }).tap();
    const panel = page.getByRole("complementary", { name: "Style inspector" });
    await expect(undo).toHaveCount(1);
    const inHead = panel.getByRole("button", { name: "Undo", exact: true });
    const [undoBox, closeBox] = [
      (await inHead.boundingBox())!,
      (await panel.getByRole("button", { name: "Close the board panel" }).boundingBox())!,
    ];
    expect(undoBox.x).toBeLessThan(closeBox.x);
    expect(Math.abs(undoBox.y - closeBox.y)).toBeLessThan(2);
    await panel.getByRole("button", { name: "Redo", exact: true }).tap();
    await expect.poll(left, "from the panel's head").toBe(0);
    await inHead.tap();
    await expect.poll(left).toBe(1);
  });

  test("the Animate sheet's rows write what they say, and the sheet stays open under the finger", async ({
    page,
  }) => {
    await openRig(page, ["arm"]);
    const sheet = await openSheet(page, "Animate");

    // How it enters: three rows, one field each.
    await way(sheet, "enter", "fade").tap();
    await expect(sheet, "a tap on a row is not a tap outside the sheet").toBeVisible();
    await expect(way(sheet, "enter", "fade")).toHaveAttribute("aria-checked", "true");
    await choice(sheet, "When it starts", "Together with the one before").tap();
    await way(sheet, "speed", "slow").tap();
    expect((await elementById(page, "arm")).enter).toEqual({
      kind: "fade",
      speed: "slow",
      with: true,
    });

    // What it keeps doing: the first motion, its pace and its amount.
    await way(sheet, "moves", "swing").tap();
    await way(sheet, "pace", "fast").tap();
    await way(sheet, "amount", "big").tap();
    expect((await elementById(page, "arm")).motion).toEqual([
      { kind: "swing", speed: "fast", amount: "big" },
    ]);
    await expect(
      sheet.getByRole("button", { name: "+ It also…" }),
      "the first motion only: a second is a wider screen's",
    ).toHaveCount(0);
    await expect(sheet.getByRole("checkbox", { name: "On the other beat" })).toHaveCount(0);

    // A preset is one tap, and the rows then show it.
    await choice(sheet, "Ready-made", "Waves hello").tap();
    const waved = await elementById(page, "arm");
    expect(waved.motion?.[0]?.kind).toBe("swing");
    expect(waved.acts?.map((act) => act.turn)).toEqual([-70]);
    await expect(way(sheet, "moves", "swing")).toHaveAttribute("aria-checked", "true");

    // What it does once, in its simplest form: when, how long it takes, the turn, and
    // Remove. How long is here because "Move it to…" is: a thing sent across a scene in
    // the two fifths of a second an act takes when nobody says is not a walk, and a
    // phone had no way to say.
    const act = sheet.getByRole("group", { name: "Gesture 1" });
    const after = act.getByLabel("After, in seconds");
    await after.fill("1.5");
    await after.blur();
    await expect.poll(async () => (await elementById(page, "arm")).acts?.[0]?.at).toBe(1500);
    const over = act.getByLabel("Over, in seconds");
    await expect(over, "what an act takes when nobody says").toHaveValue("0.4");
    await over.fill("2");
    await over.blur();
    await expect.poll(async () => (await elementById(page, "arm")).acts?.[0]?.over).toBe(2000);
    await over.fill("0.4");
    await over.blur();
    await expect
      .poll(async () => (await elementById(page, "arm")).acts?.[0]?.over, "and that is not stored")
      .toBeUndefined();
    const turn = act.getByLabel("Turn, in degrees");
    await turn.fill("40");
    await turn.blur();
    await expect.poll(async () => (await elementById(page, "arm")).acts?.[0]?.turn).toBe(40);
    for (const more of ["Move across", "Size, in per cent"]) {
      await expect(act.getByLabel(more), `${more}: a wider screen's`).toHaveCount(0);
    }
    await expect(act.getByRole("button", { name: "Point it at…" })).toBeVisible();
    await sheet.getByRole("button", { name: "+ Add a gesture" }).tap();
    await expect.poll(async () => (await elementById(page, "arm")).acts?.length).toBe(2);
    // One act is open at a time: the new one was, and the first is opened again.
    await sheet.getByRole("button", { name: "Remove gesture 2" }).tap();
    await act.getByRole("button", { expanded: false }).tap();
    await act.getByRole("button", { name: "Remove gesture 1" }).tap();
    await expect.poll(async () => (await elementById(page, "arm")).acts).toBeUndefined();

    // Nothing runs past the sheet, and the sheet is on the screen.
    expect(
      await sheet.evaluate((node) => node.scrollWidth - node.clientWidth),
      "no row is wider than the sheet",
    ).toBeLessThanOrEqual(0);
    const box = (await sheet.boundingBox())!;
    expectInside(
      {
        name: "the Animate sheet",
        left: box.x,
        top: box.y,
        right: box.x + box.width,
        bottom: box.y + box.height,
      },
      page.viewportSize()!,
    );
  });

  test("the joints of a drawn arm are tapped one after another, and the tap that ends it moves none of them", async ({
    page,
  }) => {
    // An arm drawn with a finger, from the body out: its first end lies over the body.
    const drawn = {
      ...rectangleElement("arm", -40, -60),
      type: "freedraw",
      width: 150,
      height: 2,
      strokeWidth: 4,
      points: Array.from({ length: 16 }, (_, index) => [
        index * 10,
        Math.round(Math.sin(index / 3) * 2),
      ]),
      frameId: "scene",
    } as SceneElement;
    await openRig(page, ["arm"], [SCENE_FRAME, BODY, drawn]);
    const strokes = async () =>
      (await sceneElements(page)).filter((element) => element.type === "freedraw");

    let sheet = await openSheet(page, "Animate");
    await expect(sheet).toContainText("Tap on its line to cut it there.");
    await sheet.getByRole("button", { name: "Choose it" }).tap();
    await expect(pickBar(page)).toContainText("Tap where it turns");

    // The shoulder: the end of the stroke. The bar stays, for the joints along it, and
    // its button is Done — a joint is placed, and leaving undoes nothing.
    await tapAt(page, await onScreen(page, { x: -38, y: -60 }));
    await expect
      .poll(async () => (await elementById(page, "arm")).joint)
      .toEqual({ x: 0, y: 0, to: "body" });
    await expect(pickBar(page)).toContainText("It turns at that end. Tap the next place it turns");
    await expect(pickBar(page).getByRole("button", { name: "Done" })).toBeVisible();
    expect((await strokes()).length, "nothing is cut by a joint on an end").toBe(1);

    // The elbow, on the line.
    await tapAt(page, await onScreen(page, { x: 35, y: -60 }));
    await expect.poll(async () => (await strokes()).length, "cut at the elbow").toBe(2);
    await expect(pickBar(page)).toContainText("Cut there. Tap the next place it turns");
    const cut = await strokes();
    expect(cut[1]!.joint?.to, "the far piece is pinned to the near one").toBe("arm");

    // A tap on the body, to be done: it is the last, and it moves nothing.
    await tapAt(page, await onScreen(page, { x: -80, y: 10 }));
    await expect(pickBar(page)).toHaveCount(0);
    expect(await strokes(), "the elbow is where it was cut").toEqual(cut);
    expect(await selection(page), "and the tap selected nothing").toEqual([cut[1]!.id]);

    // Later, a wrist: the far piece's sheet has the button for it.
    sheet = await openSheet(page, "Animate");
    await sheet.getByRole("button", { name: "Add another along it…" }).tap();
    await expect(sheet).toBeHidden();
    await expect(pickBar(page)).toContainText("Tap on its line, where it turns next");
    await expect(pickBar(page).getByRole("button", { name: "Cancel" })).toBeVisible();
    await tapAt(page, await onScreen(page, { x: 75, y: -60 }));
    await expect.poll(async () => (await strokes()).length, "cut at the wrist").toBe(3);
    await pickBar(page).getByRole("button", { name: "Done" }).tap();
    await expect(pickBar(page)).toHaveCount(0);
    expect((await strokes()).map((each) => each.joint?.to)).toEqual(["body", "arm", cut[1]!.id]);
  });

  test("the scene that plays is above the sheet", async ({ page }) => {
    await openRig(page, ["arm"]);
    const frame = async () => {
      const { x, y, width, height } = SCENE_FRAME;
      const from = await onScreen(page, { x, y });
      const to = await onScreen(page, { x: x + width, y: y + height });
      return { left: from.x, top: from.y, right: to.x, bottom: to.y };
    };
    const sheet = await openSheet(page, "Animate");
    const top = (await sheet.boundingBox())!.y;
    const head = (await page.locator("header.draw-header").boundingBox())!;
    const at = await frame();
    expect(at.bottom, "all of it is above the sheet").toBeLessThanOrEqual(top);
    expect(at.top, "and under the header").toBeGreaterThanOrEqual(head.y + head.height);
    expect(at.left).toBeGreaterThanOrEqual(0);
    expect(at.right).toBeLessThanOrEqual(390);

    // What is picked is played there: the arm is not there yet, and then it is.
    const canvas = (await page.locator("canvas").first().boundingBox())!;
    const arm = async () => {
      const [a, b] = [
        await onScreen(page, { x: 20, y: -66 }),
        await onScreen(page, { x: 90, y: -54 }),
      ];
      return regionInk(page, {
        left: a.x - canvas.x,
        top: a.y - canvas.y,
        right: b.x - canvas.x,
        bottom: b.y - canvas.y,
      });
    };
    expect(await arm()).toBeGreaterThan(0.8);
    await way(sheet, "speed", "slow").tap();
    await expect.poll(arm, "it plays").toBeLessThan(0.2);
    await expect.poll(arm, "and it is back").toBeGreaterThan(0.8);
    const said = sheet.locator('[data-preview-line="enter"]');
    await expect(said).toContainText("Slow: kept.");
    await expect(said.getByRole("button", { name: "Undo" })).toBeVisible();

    // The view stays where it was brought, and a sheet opened on what is in sight moves
    // nothing.
    await strip(page).getByRole("button", { name: "Animate", exact: true }).tap();
    await expect(sheet).toBeHidden();
    expect(await frame()).toEqual(at);
    await openSheet(page, "Animate");
    expect(await frame()).toEqual(at);
  });

  test("a joint is placed by a tap on the board: the sheet shuts for it, and the tap is the sheet's alone", async ({
    page,
  }) => {
    await openRig(page, ["arm"]);
    let sheet = await openSheet(page, "Animate");
    await expect(pickBar(page)).toHaveCount(0);

    // Asking for the tap shuts the sheet, which is over the board; what the tap is for
    // is not the sheet's to remember.
    await sheet.getByRole("button", { name: "Choose it" }).tap();
    await expect(sheet, "out of the way of the board").toBeHidden();
    await expect(pickBar(page)).toContainText("Tap where it turns");
    await expect(pickBar(page), "a phone has no Esc").not.toContainText("Esc");

    // The button on the bar is the way out, with nothing done.
    await pickBar(page).getByRole("button", { name: "Cancel" }).tap();
    await expect(pickBar(page)).toHaveCount(0);
    expect((await elementById(page, "arm")).joint, "cancelled: no joint").toBeUndefined();

    // Again, and this time the tap: on the arm's end, which lies over the body.
    sheet = await openSheet(page, "Animate");
    await sheet.getByRole("button", { name: "Choose it" }).tap();
    await expect(pickBar(page)).toContainText("Tap where it turns");
    await tapAt(page, await onScreen(page, { x: -35, y: -60 }));
    await expect
      .poll(async () => (await elementById(page, "arm")).joint, {
        message: "the joint is where the finger was, pinned to what is under it",
      })
      // To the unit: a finger is on a whole pixel, and the scene is not shown at 100%.
      .toEqual({ x: expect.closeTo(5, 0), y: expect.closeTo(10, 0), to: "body" });
    await expect(pickBar(page), "one tap, and it is over").toHaveCount(0);
    expect(await selection(page), "the tap selected nothing else").toEqual(["arm"]);
    expect((await sceneElements(page)).length, "and drew nothing").toBe(RIG.length);

    // The sheet shows it, and an act is pointed by a tap too.
    sheet = await openSheet(page, "Animate");
    await expect(sheet.getByRole("group", { name: "Where it turns" })).toContainText(
      "attached to the rectangle under it",
    );
    await sheet.getByRole("button", { name: "+ Add a gesture" }).tap();
    await sheet
      .getByRole("group", { name: "Gesture 1" })
      .getByRole("button", { name: "Point it at…" })
      .tap();
    await expect(sheet).toBeHidden();
    await expect(pickBar(page)).toContainText("Tap where it points");
    // Straight up from the joint: a quarter turn against the clock, less the few degrees
    // between the arm's middle line and its far corner.
    await tapAt(page, await onScreen(page, { x: -35, y: -170 }));
    await expect
      .poll(async () => (await elementById(page, "arm")).acts?.[0]?.turn ?? 0)
      .toBeLessThan(-80);
    expect((await elementById(page, "arm")).acts?.[0]?.turn).toBeGreaterThan(-100);
    await expect(pickBar(page)).toHaveCount(0);

    // And the board shows it as it now points, though no pointer was ever over the act's
    // rows and the sheet is shut: the arm stands up over its shoulder, and lies out to
    // the side no longer.
    const inkAt = async (from: Point, to: Point) => {
      const canvas = (await page.locator("canvas").first().boundingBox())!;
      const [a, b] = [await onScreen(page, from), await onScreen(page, to)];
      return regionInk(page, {
        left: a.x - canvas.x,
        top: a.y - canvas.y,
        right: b.x - canvas.x,
        bottom: b.y - canvas.y,
      });
    };
    await expect
      .poll(() => inkAt({ x: -38, y: -150 }, { x: -30, y: -100 }), "the arm, pointing up")
      .toBeGreaterThan(0.8);
    expect(await inkAt({ x: 60, y: -66 }, { x: 100, y: -54 }), "and not out to the side").toBe(0);
    // The next press on the board is back to drawing: the picture is as it is drawn.
    await tapAt(page, await onScreen(page, { x: 100, y: 60 }));
    await expect
      .poll(() => inkAt({ x: 60, y: -66 }, { x: 100, y: -54 }), "at rest again")
      .toBeGreaterThan(0.8);
  });

  test("the first motion's rows say whether a line bends and when it moves, and leave the motion they do not show", async ({
    page,
  }) => {
    await openRig(page, ["leg"], WALKER);
    const sheet = await openSheet(page, "Animate");
    const motionOf = async () => (await elementById(page, "leg")).motion;

    // Bends: there because the engine says this swing has a line to bend.
    await expect(choice(sheet, "How it bends", "Along its length")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await choice(sheet, "How it bends", "Not at all").tap();
    await expect(sheet, "a tap on a row is not a tap outside the sheet").toBeVisible();
    expect(await motionOf(), "the first motion is stiff, and the second is kept").toEqual([
      { kind: "swing", stiff: true },
      { kind: "bob", amount: "small" },
    ]);
    await expect(choice(sheet, "How it bends", "Not at all")).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    // Only while it is going somewhere: one box, the first motion's.
    const going = sheet.getByRole("checkbox", { name: "Only while it is going somewhere" });
    await expect(going).toHaveCount(1);
    await expect(going).not.toBeChecked();
    await going.tap();
    await expect(going).toBeChecked();
    expect(await motionOf()).toEqual([
      { kind: "swing", stiff: true, going: true },
      { kind: "bob", amount: "small" },
    ]);
    await expect(sheet).toContainText("It also moves one other way, which is kept as it is.");
    await going.tap();
    await choice(sheet, "How it bends", "Along its length").tap();
    expect(await motionOf(), "neither is stored when it is not so").toEqual([
      { kind: "swing" },
      { kind: "bob", amount: "small" },
    ]);

    // A preset is as on a wider screen: Walk says both, and the rows show both.
    await choice(sheet, "Ready-made", "Walks").tap();
    expect(await motionOf()).toEqual([{ kind: "swing", stiff: true, going: true }]);
    await expect(choice(sheet, "How it bends", "Not at all")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(going).toBeChecked();

    await nothingIsCutOff(sheet, "sheet");
  });

  test("an act is moved by a tap on the board: the sheet shuts for it, and the leg is shown where it went", async ({
    page,
  }) => {
    await openRig(page, ["leg"], WALKER);
    const hip = { x: -75, y: 40 };
    const there = { x: 70, y: -60 };
    const actsOf = async () => (await elementById(page, "leg")).acts;
    expect(await legInk(page, hip), "the leg hangs where it was drawn").toBeGreaterThan(0.15);
    expect(await legInk(page, there), "and there is paper where it will go").toBe(0);

    let sheet = await openSheet(page, "Animate");
    await sheet.getByRole("button", { name: "+ Add a gesture" }).tap();
    const move = () =>
      sheet.getByRole("group", { name: "Gesture 1" }).getByRole("button", { name: "Move it to…" });
    await expect(move(), "beside Point it at…, on a phone too").toBeVisible();
    await expect(
      sheet.getByRole("group", { name: "Gesture 1" }).getByLabel("Move across"),
      "the numbers are a wider screen's",
    ).toHaveCount(0);

    // Asking for the tap shuts the sheet; the bar says what the tap is for, and has the
    // way out a phone has.
    await move().tap();
    await expect(sheet, "out of the way of the board").toBeHidden();
    await expect(pickBar(page)).toContainText("Tap where it goes");
    await expect(pickBar(page), "a phone has no Esc").not.toContainText("Esc");
    await pickBar(page).getByRole("button", { name: "Cancel" }).tap();
    await expect(pickBar(page)).toHaveCount(0);
    expect(await actsOf(), "cancelled: it goes nowhere").toEqual([{ at: 0 }]);

    // Again, and the tap: its hip lands under the finger.
    sheet = await openSheet(page, "Animate");
    await move().tap();
    await expect(pickBar(page)).toContainText("Tap where it goes");
    await tapAt(page, await onScreen(page, there));
    await theTapMovedTheAct(page, { hip, there, bar: pickBar(page), elements: WALKER.length });
    expect((await elementById(page, "leg")).motion, "its motions are as they were").toEqual(
      LEG.motion,
    );

    // The board shows it where it went, though the sheet is shut and no pointer was ever
    // over the act's rows.
    await theLegIsShownWhereItWent(page, hip, there);
    // The next press on the board is back to drawing.
    await tapAt(page, await onScreen(page, { x: 100, y: 60 }));
    await expect.poll(() => legInk(page, hip), "at rest again").toBeGreaterThan(0.15);
    expect(await legInk(page, there)).toBe(0);

    // The sheet says what the act does now, in the one line it has for it.
    await page.evaluate(() => window.__drawEngine!.select(["leg"]));
    sheet = await openSheet(page, "Animate");
    await expect(sheet.getByRole("group", { name: "Gesture 1" })).toContainText("After 0 s: moves");
  });

  test("the Animate sheet has an uncover's side and how long a thing stays, by a tap", async ({
    page,
  }) => {
    await openRig(page, ["arm"]);
    const sheet = await openSheet(page, "Animate");

    await way(sheet, "enter", "wipe").tap();
    await way(sheet, "from", "top").tap();
    await expect(way(sheet, "from", "top")).toHaveAttribute("aria-checked", "true");
    expect((await elementById(page, "arm")).enter).toEqual({ kind: "wipe", from: "top" });
    await way(sheet, "enter", "cut").tap();
    await expect(wayRow(sheet, "from"), "a thing cut in comes from no side").toHaveCount(0);
    expect((await elementById(page, "arm")).enter, "its side is kept for when it is").toEqual({
      kind: "cut",
      from: "top",
    });

    await choice(sheet, "How long it stays", "Leaves after").tap();
    const seconds = sheet.getByLabel("How long it stays, in seconds");
    await expect(seconds).toHaveValue("1.2");
    await seconds.fill("0.5");
    await seconds.blur();
    await expect
      .poll(async () => (await elementById(page, "arm")).leave)
      .toEqual({ kind: "cut", stay: 500 });
    await expect(sheet, "the sheet is still open under the finger").toBeVisible();
    await choice(sheet, "How long it stays", "Stays").tap();
    expect((await elementById(page, "arm")).leave).toBeUndefined();
  });

  test("the Animate sheet has the order a picture is drawn in, by a tap", async ({ page }) => {
    await openRig(page, ["picture"], plannedPictureScene());
    const sheet = await openSheet(page, "Animate");
    await setsTheOrderByATap(page, sheet);
    await expect(sheet, "the sheet is still open under the finger").toBeVisible();
  });

  test("a picture in no scene is put in one by a tap, and the sheet gives way while it plays", async ({
    page,
  }) => {
    // As wide as the phone, as a picture brought in on one is: there is no room round it to
    // draw a frame in, and a frame that crosses it does not hold it.
    const [, picture] = plannedPictureScene();
    const wide = {
      ...picture!,
      frameId: null,
      // Something it does late, so that the scene is still playing when it is looked at.
      acts: [{ at: 8000, turn: 5 }],
    } as SceneElement;
    const narrow = { ...SCENE_FRAME, x: -100, width: 200, y: 300 } as SceneElement;
    await openRig(page, ["scene"], [narrow, wide]);
    const empty = await openSheet(page, "Scene");
    await expect(empty, "a scene with nothing in it says so").toContainText(
      "Nothing is in this scene, so there is nothing to play.",
    );
    await strip(page).getByRole("button", { name: "Scene", exact: true }).tap();
    await expect(empty).toBeHidden();

    await page.evaluate(() => window.__drawEngine!.select(["picture"]));
    const sheet = await openSheet(page, "Animate");
    await expect(sheet.getByRole("note")).toContainText("Only things in a scene are animated.");
    await sheet.getByRole("button", { name: "Put it in a scene of its own" }).tap();
    await expect.poll(async () => (await elementById(page, "picture")).frameId).toBeTruthy();
    const made = await elementById(page, (await elementById(page, "picture")).frameId!);
    expect([made.x, made.width], "a frame round it, wider than it is").toEqual([
      wide.x - 16,
      wide.width + 32,
    ]);

    // The same sheet, and now it can be played from it.
    await expect(sheet.getByRole("note")).toHaveCount(0);
    const open = (await sheet.boundingBox())!.height;
    await sheet.getByRole("button", { name: "Play this scene" }).tap();
    const stop = sheet.getByRole("button", { name: "Stop", exact: true });
    await expect(stop).toBeInViewport({ ratio: 1 });
    expect(
      (await sheet.boundingBox())!.height,
      "a strip with Play and the slider, not half the screen",
    ).toBeLessThan(150);
    await stop.tap();
    await expect(sheet.getByRole("button", { name: "Play this scene" })).toBeVisible();
    expect((await sheet.boundingBox())!.height, "all of it is back").toBe(open);
  });

  test("a frame's Scene sheet sets its rhythm and what everything in it enters as", async ({
    page,
  }) => {
    await openRig(page, ["scene"]);
    const sheet = await openSheet(page, "Scene");

    await choice(sheet, "The rhythm of the scene", "In steps").tap();
    expect((await elementById(page, "scene")).scene).toEqual({ step: 2 });
    const pictures = sheet.getByLabel("How many pictures of the video a step lasts");
    await expect(pictures).toHaveValue("2");
    await pictures.fill("3");
    await pictures.blur();
    await expect.poll(async () => (await elementById(page, "scene")).scene).toEqual({ step: 3 });
    await choice(sheet, "How everything here appears", "Bit by bit").tap();
    expect((await elementById(page, "scene")).scene).toEqual({ step: 3, enter: "pieces" });
    await expect(sheet, "still open").toBeVisible();
    await choice(sheet, "The rhythm of the scene", "Smooth").tap();
    expect((await elementById(page, "scene")).scene).toEqual({ enter: "pieces" });
  });

  test("a frame's Scene sheet says what the whole video is drawn with, by a tap", async ({
    page,
  }) => {
    await openRig(page, ["scene"]);
    const sheet = await openSheet(page, "Scene");
    const row = "What the whole video is seen drawn with";
    await choice(sheet, row, "Right hand").tap();
    expect((await elementById(page, "scene")).scene).toEqual({ pen: "right" });
    await expect(choice(sheet, row, "Right hand")).toHaveAttribute("aria-pressed", "true");
    const right = page.viewportSize()!.width;
    for (const button of await sheet.getByRole("group", { name: row }).getByRole("button").all()) {
      const box = (await button.boundingBox())!;
      expect(box.x + box.width, "no word runs past the sheet").toBeLessThanOrEqual(right);
    }
    await choice(sheet, row, "Nothing").tap();
    expect((await elementById(page, "scene")).scene).toBeUndefined();
    await expect(sheet, "still open").toBeVisible();
  });

  test("a frame's Scene sheet sets how long it stays and how it gives way", async ({ page }) => {
    await openRig(page, ["scene"]);
    await expect(
      strip(page).getByRole("button", { name: "Animate", exact: true }),
      "a scene does not enter; its children do",
    ).toHaveCount(0);
    const sheet = await openSheet(page, "Scene");

    const hold = sheet.getByLabel("How long the finished scene stays, in seconds");
    await expect(hold, "the default it is played with").toHaveValue("1.2");
    await hold.fill("3");
    await hold.blur();
    await expect.poll(async () => (await elementById(page, "scene")).scene).toEqual({ hold: 3000 });
    await choice(sheet, "To go to the next scene", "Cut").tap();
    await choice(sheet, "When it shows what it holds", "Everything from the start").tap();
    expect((await elementById(page, "scene")).scene).toEqual({
      hold: 3000,
      transition: "cut",
      instant: true,
    });
    await expect(sheet, "still open").toBeVisible();
  });
});

test.describe("phone narrow 360×740", () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });

  test("every dialog, the menus and the vectorizer fit inside 360 px", async ({ page }) => {
    await openBoard(page);
    await page.waitForLoadState("networkidle");
    const size = page.viewportSize()!;

    async function expectFits(name: string, element: { boundingBox: () => Promise<unknown> }) {
      const box = (await element.boundingBox()) as {
        x: number;
        y: number;
        width: number;
        height: number;
      };
      expectInside(
        {
          name,
          left: box.x,
          top: box.y,
          right: box.x + box.width,
          bottom: box.y + box.height,
        },
        size,
      );
    }

    async function expectDialogFits(name: string): Promise<void> {
      const open = page.locator(".modal-backdrop").first();
      await expect(open, `${name} opened`).toBeVisible();
      // The backdrop is `inset: 0` — full screen by construction — so the test measures
      // the card the dialog is actually drawn with, not the scrim around it.
      await expectFits(name, open.locator(".modal-card, .palette-card"));
      await page.keyboard.press("Escape");
      await expect(open, `${name} closed again`).toBeHidden();
    }

    const paletteInput = page.getByRole("combobox", { name: "Command palette" });

    async function runCommand(label: string): Promise<void> {
      await page.keyboard.press("ControlOrMeta+/");
      await expect(paletteInput).toBeVisible();
      await paletteInput.fill(label);
      // The option's accessible name carries its shortcut with it ("Export… Ctrl+Shift+E"),
      // so the label is a prefix of the name, not the whole of it.
      const pattern = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/…$/, "…?");
      await page
        .getByRole("option", { name: new RegExp(`^${pattern}`) })
        .first()
        .click();
      await expect(paletteInput).toBeHidden();
    }

    // Share and the shortcuts, off the header; the main menu where its trigger is.
    await page.getByRole("button", { name: "Share & collaborate" }).click();
    await expectDialogFits("share");
    await page.getByRole("button", { name: "Open main menu" }).click();
    await expectFits("main menu", page.getByRole("menu", { name: "Main menu" }));
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Keyboard shortcuts" }).click();
    await expectDialogFits("shortcuts");

    for (const command of ["Export…", "Templates…", "Mermaid to diagram…"]) {
      await runCommand(command);
      await expectDialogFits(command);
    }

    // The embed dialog the way a phone reaches it: the More menu on the bottom bar.
    await page.getByRole("button", { name: "More tools" }).click();
    await page.getByRole("menuitemradio", { name: "Embed web page" }).click();
    await expectDialogFits("embed");

    // A rectangle at the centre, a long press to open the canvas menu beside it — and
    // out of that menu, the Vectorize dialog, which needs an image to exist at all.
    await runCommand("Add rectangle");
    const centre = await page.evaluate(() => {
      const engine = window.__drawEngine!;
      const canvas = document.querySelector("canvas")!.getBoundingClientRect();
      const element = JSON.parse(engine.exportJson()).elements.find(
        (el: { type: string; isDeleted?: boolean }) => el.type === "rectangle" && !el.isDeleted,
      );
      const { x, y, scale } = engine.camera;
      return {
        x: canvas.left + (element.x + element.width / 2) * scale + x,
        y: canvas.top + (element.y + element.height / 2) * scale + y,
      };
    });
    await longPress(page, centre);
    const menu = page.getByRole("menu", { name: "Canvas menu" });
    await expect(menu, "the long press opened the canvas menu").toBeVisible();
    await expectFits("canvas menu", menu);
    await page.keyboard.press("Escape");

    // One image, placed through the engine as the dialog does, is the vectorize row's
    // own condition (`menuElementFromSelection`: a lone image). The picture is a real
    // 2×2 PNG so the element has something to trace: its fits test needs no recognition.
    await page.evaluate(() => {
      const canvas = document.querySelector("canvas")!.getBoundingClientRect();
      window.__drawEngine!.insertImage(
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR4nGP8//8/AzGAiShVowoJAgCCrgEDBXS/PgAAAABJRU5ErkJggg==",
        2,
        2,
        canvas.left + canvas.width / 2,
        canvas.top + canvas.height / 3,
      );
    });
    const kinds = await elementKinds(page);
    expect(kinds).toContain("image");
    const imageAt = await page.evaluate((index) => {
      const engine = window.__drawEngine!;
      const canvas = document.querySelector("canvas")!.getBoundingClientRect();
      const element = JSON.parse(engine.exportJson()).elements[index];
      const { x, y, scale } = engine.camera;
      return {
        x: canvas.left + (element.x + element.width / 2) * scale + x,
        y: canvas.top + (element.y + element.height / 2) * scale + y,
      };
    }, kinds.lastIndexOf("image"));
    await longPress(page, imageAt);
    await page.getByRole("menuitem", { name: "Vectorize image…" }).click();
    // Its three ways to insert are one list: a line that wraps starts under the first.
    const ways = page.getByRole("dialog", { name: "Vectorize image" }).getByRole("radio");
    await expect(ways).toHaveCount(3);
    const lefts = await ways.evaluateAll((all) =>
      all.map((radio) => radio.getBoundingClientRect().left),
    );
    expect(Math.min(...lefts), "none of them under the name of the list").toBe(lefts[0]);
    await expectDialogFits("vectorize");
  });
});

test.describe("phone on its side 844×390, the Animate sheet", () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

  test("the scene that plays is beside the sheet, and large enough to be seen", async ({
    page,
  }) => {
    await openRig(page, ["arm"]);
    const sheet = await openSheet(page, "Animate");
    const box = (await sheet.boundingBox())!;
    const { x, y, width, height } = SCENE_FRAME;
    const from = await onScreen(page, { x, y });
    const to = await onScreen(page, { x: x + width, y: y + height });
    expect(from.x).toBeGreaterThanOrEqual(0);
    expect(to.x, "all of it is beside the sheet").toBeLessThanOrEqual(box.x);
    expect(to.x - from.x, "not a sliver over it").toBeGreaterThan(120);
  });
});

test.describe("phone narrow 360×740, the Animate sheet", () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });

  test("fits 360 px: no row runs past the sheet and no word past its button", async ({ page }) => {
    await openRig(
      page,
      ["arm"],
      [
        SCENE_FRAME,
        BODY,
        part("arm", ARM, {
          joint: { x: 5, y: 10, to: "body" },
          motion: [{ kind: "swing" }],
          acts: [{ at: 0, turn: -29.95 }],
        }),
      ],
    );
    const sheet = await openSheet(page, "Animate");
    await expect(sheet.getByRole("group", { name: "Gesture 1" })).toBeVisible();
    const box = (await sheet.boundingBox())!;
    expect(box.x, "the sheet's left edge").toBeGreaterThanOrEqual(-0.5);
    expect(box.x + box.width, "the sheet's right edge").toBeLessThanOrEqual(360.5);
    expect(
      await sheet.evaluate((node) => node.scrollWidth - node.clientWidth),
      "no row is wider than the sheet",
    ).toBeLessThanOrEqual(0);
    const cut = await sheet.evaluate((node) =>
      Array.from(node.querySelectorAll("button"))
        .filter((button) => button.scrollWidth > button.clientWidth)
        .map((button) => button.textContent?.trim()),
    );
    expect(cut, "a word wider than its button").toEqual([]);
  });
});

test.describe("phone landscape 844×390", () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

  test("the chrome fits the short screen", async ({ page }) => {
    await openBoard(page);
    const boxes = await chromeBoxes(page);
    const size = page.viewportSize()!;
    for (const box of boxes) expectInside(box, size);
    for (const a of boxes) {
      for (const b of boxes) {
        if (a === b) continue;
        expect(boxesIntersect(a, b), `${a.name} overlaps ${b.name}`).toBe(false);
      }
    }
  });
});

/**
 * The phone's main menu.
 *
 * The bottom bar is under the menu, not over it: the oracle's own rule is that the top
 * bar is on top (`MobileMenu.tsx@1118751f:150-153`), so a menu opened from it paints
 * over the bottom bar rather than under it. Every row must therefore be reachable and
 * tappable, the menu must stay inside the screen, and a row must show no keyboard
 * shortcut — there is no keyboard on a phone.
 */
async function expectMenuIsUsable(page: Page): Promise<void> {
  await openBoard(page);

  // A shape selected: the style strip is on the bottom bar, over the menu's lower part.
  await page.evaluate(() => {
    const engine = window.__drawEngine!;
    const canvas = document.querySelector("canvas")!.getBoundingClientRect();
    const id = engine.insertDefaultShape("rectangle", canvas.width / 2, canvas.height / 2);
    if (id) engine.select([id]);
  });

  await page.getByRole("button", { name: "Open main menu" }).click();
  const menu = page.getByRole("menu", { name: "Main menu" });
  await expect(menu).toBeVisible();

  // The menu's box is inside the screen.
  const size = page.viewportSize()!;
  const box = (await menu.boundingBox())!;
  expect(box.x, "the menu's left edge").toBeGreaterThanOrEqual(-0.5);
  expect(box.x + box.width, "the menu's right edge").toBeLessThanOrEqual(size.width + 0.5);
  expect(box.y, "the menu's top edge").toBeGreaterThanOrEqual(-0.5);
  expect(box.y + box.height, "the menu's bottom edge").toBeLessThanOrEqual(size.height + 0.5);

  // Scroll the menu to its end: the rows that hang below the screen are reachable.
  await page.evaluate(() => {
    const container = document.querySelector<HTMLElement>(".dropdown-menu-container");
    if (container) container.scrollTop = container.scrollHeight;
  });

  // What is at the middle of the first canvas-background swatch is the swatch, and what
  // is at the middle of the menu's last row is that row: nothing is painted over them.
  const hits = await page.evaluate(() => {
    const swatch = document.querySelector<HTMLElement>('[aria-label="Canvas background"] .swatch');
    const stamp = document.querySelector<HTMLElement>('[data-testid="build-stamp"]');
    if (!swatch || !stamp) return { swatch: false, stamp: false, over: "the menu is not open" };
    const at = (node: HTMLElement): Element | null => {
      const r = node.getBoundingClientRect();
      return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    };
    const overSwatch = at(swatch);
    const overStamp = at(stamp);
    return {
      swatch: overSwatch === swatch || (overSwatch !== null && swatch.contains(overSwatch)),
      stamp: overStamp === stamp || (overStamp !== null && stamp.contains(overStamp)),
      over: `${overSwatch?.className ?? "nothing"} / ${overStamp?.className ?? "nothing"}`,
    };
  });
  expect(hits.swatch, `the first canvas background swatch is on top (${hits.over})`).toBe(true);
  expect(hits.stamp, `the menu's last row is on top (${hits.over})`).toBe(true);
}

for (const viewport of [
  { width: 390, height: 664 },
  { width: 360, height: 600 },
]) {
  test.describe(`phone menu ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport, hasTouch: true, isMobile: true });

    test("the menu is above the bottom bar and every row can be reached", async ({ page }) => {
      await expectMenuIsUsable(page);
    });

    test("no row of the menu shows a keyboard shortcut", async ({ page }) => {
      await openBoard(page);
      await page.getByRole("button", { name: "Open main menu" }).click();
      const menu = page.getByRole("menu", { name: "Main menu" });
      await expect(menu).toBeVisible();
      await expect(
        menu.locator(".dropdown-menu-item__shortcut"),
        "the menu shows a shortcut",
      ).toHaveCount(0);
    });
  });
}

test.describe("desktop menu 1280×800", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("the menu still shows its keyboard shortcuts", async ({ page }) => {
    await openBoard(page);
    await page.getByRole("button", { name: "Open main menu" }).click();
    const menu = page.getByRole("menu", { name: "Main menu" });
    await expect(menu).toBeVisible();
    await expect(menu.getByText("Ctrl+O")).toBeVisible();
  });
});
