import { expect, type Locator, type Page, test } from "@playwright/test";
import {
  openBoard,
  rectangleElement,
  regionInk,
  sceneElements,
  selection,
  waitForCameraLanded,
  type SceneElement,
} from "./board.ts";

/**
 * The tablet layout.
 *
 * The brief's contract: a tablet is not a small desktop. The style panel is the
 * oracle's compact column of icon buttons and popovers, not the full inspector, and the
 * top bar's parts — the menu, the title, the status chips, the toolbar, Share and Help —
 * never overlap one another at any width from 600 px up. The desktop at 1280 keeps
 * exactly the look it has today.
 *
 * Viewports are fixed and `/v1/**` is stubbed (`openBoard`), so a failure here means the
 * layout changed — never the viewport, the data or the network.
 */

/** A box on screen, with a name for the failure message. */
interface ChromeBox {
  name: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * The chrome that floats over the board, part by part.
 *
 * The parts and not the header's own box: the header spans the whole width, so it holds
 * the toolbar's place in the row and would "overlap" it by construction.
 */
const CHROME_PARTS: readonly (readonly [string, string])[] = [
  [".draw-header .menu-btn", "menu"],
  [".draw-header .board-title", "title"],
  [".draw-header .save-status", "chips"],
  [".draw-header .share-btn", "share"],
  [".draw-header .help-btn", "help"],
  ['[aria-label="Drawing tools"]', "toolbar"],
  ['[aria-label="Style panel"]', "style panel"],
  ['[aria-label="Style inspector"]', "style inspector"],
];

async function chromeBoxes(page: Page): Promise<ChromeBox[]> {
  return page.evaluate(
    (parts) => {
      const boxes: {
        name: string;
        left: number;
        top: number;
        right: number;
        bottom: number;
      }[] = [];
      for (const [selector, name] of parts) {
        for (const node of Array.from(document.querySelectorAll(selector))) {
          const r = node.getBoundingClientRect();
          if (r.right <= r.left || r.bottom <= r.top) continue;
          // A box nobody can see is not a box: the folded status chips stay in the
          // document so their width can be measured, and they are out of the way.
          const style = getComputedStyle(node);
          if (style.visibility === "hidden" || style.display === "none") continue;
          boxes.push({ name, left: r.left, top: r.top, right: r.right, bottom: r.bottom });
        }
      }
      return boxes;
    },
    CHROME_PARTS as readonly (readonly [string, string])[],
  );
}

function boxesIntersect(
  a: ChromeBox,
  b: { left: number; top: number; right: number; bottom: number },
): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

/** A rectangle on the board, selected — so the style panel has something to act on. */
async function selectRectangle(page: Page): Promise<void> {
  await page.evaluate(() => {
    const engine = window.__drawEngine!;
    const canvas = document.querySelector("canvas")!.getBoundingClientRect();
    const id = engine.insertDefaultShape("rectangle", canvas.width / 2, canvas.height / 2);
    if (id) engine.select([id]);
  });
}

/** The top bar's parts: inside the screen, and none of them over another. */
async function expectTopBarHolds(page: Page): Promise<void> {
  const boxes = await chromeBoxes(page);
  expect(boxes.length, "there is chrome at all").toBeGreaterThan(0);
  const size = page.viewportSize()!;
  const slack = 0.5; // half-pixel rounding in the compositor, no more.

  for (const box of boxes) {
    expect(box.left, `${box.name} left edge`).toBeGreaterThanOrEqual(-slack);
    expect(box.right, `${box.name} right edge`).toBeLessThanOrEqual(size.width + slack);
    expect(box.top, `${box.name} top edge`).toBeGreaterThanOrEqual(-slack);
    expect(box.bottom, `${box.name} bottom edge`).toBeLessThanOrEqual(size.height + slack);
  }

  for (const a of boxes) {
    for (const b of boxes) {
      if (a === b) continue;
      expect(boxesIntersect(a, b), `${a.name} overlaps ${b.name}`).toBe(false);
    }
  }
}

const TABLETS = [
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 820, height: 1180 },
  { width: 600, height: 960 },
] as const;

for (const viewport of TABLETS) {
  test.describe(`tablet ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("the top bar's parts never overlap and never leave the screen", async ({ page }) => {
      await openBoard(page);
      await selectRectangle(page);
      await expectTopBarHolds(page);
    });

    test("the style panel is the compact column and covers little of the board", async ({
      page,
    }) => {
      await openBoard(page);
      await selectRectangle(page);

      // The oracle's compact panel, not the desktop's inspector: a narrow column of
      // buttons, each opening a popover (`Actions.scss@1118751f:95-179`).
      const panel = page.getByRole("complementary", { name: "Style panel" });
      await expect(panel, "the compact panel is there").toBeVisible();
      await expect(
        page.getByRole("complementary", { name: "Style inspector" }),
        "the full inspector is not",
      ).toHaveCount(0);

      const box = (await panel.boundingBox())!;
      const size = page.viewportSize()!;
      const covered = (box.width * box.height) / (size.width * size.height);
      expect(covered, "the style panel's share of the screen").toBeLessThan(0.15);
    });

    test("the menu is above the tool bar's row", async ({ page }) => {
      await openBoard(page);
      await page.getByRole("button", { name: "Open main menu" }).click();
      const menu = page.getByRole("menu", { name: "Main menu" });
      await expect(menu).toBeVisible();

      // The top bar is above the tool bar's row — the oracle's own rule (`MobileMenu.tsx
      // @1118751f:150-153`): the top bar is on top. What is at the middle of the menu's
      // first row is that row, not the tool bar painted over it.
      const over = await page.evaluate(() => {
        const row = document.querySelector<HTMLElement>('[role="menuitem"]');
        if (!row) return { hit: false, what: "the menu is not open" };
        const r = row.getBoundingClientRect();
        const at = document.elementFromPoint(r.right - 20, r.top + r.height / 2);
        return {
          hit: at === row || (at !== null && row.contains(at)),
          what: (at as HTMLElement | null)?.className?.toString() ?? "nothing",
        };
      });
      expect(over.hit, `the menu's first row is on top (${over.what})`).toBe(true);
    });

    test("a stroke colour picked in the compact panel reaches the shape", async ({ page }) => {
      await openBoard(page);
      await selectRectangle(page);

      const panel = page.getByRole("complementary", { name: "Style panel" });
      await expect(panel).toBeVisible();
      await panel.getByRole("button", { name: "Stroke" }).click();

      const picker = page.getByRole("dialog", { name: "Stroke colour picker" });
      await expect(picker, "the stroke picker's popover opened").toBeVisible();
      await picker.getByRole("button", { name: /^Red —/ }).click();
      await expect(picker, "the popover closed again").toBeHidden();

      const stroke = await page.evaluate(() => {
        const engine = window.__drawEngine!;
        const element = JSON.parse(engine.exportJson()).elements.find(
          (el: { type: string }) => el.type === "rectangle",
        );
        return element.strokeColor;
      });
      expect(stroke, "the shape's stroke is the colour that was picked").toBe("#e03131");
    });

    test("the compact panel's own popover opens on screen and changes the shape", async ({
      page,
    }) => {
      await openBoard(page);
      await selectRectangle(page);

      const panel = page.getByRole("complementary", { name: "Style panel" });
      await panel.getByRole("button", { name: "Shape properties" }).click();

      const popover = page.getByRole("dialog", { name: "Shape properties" });
      await expect(popover, "the popover opened").toBeVisible();

      const size = page.viewportSize()!;
      const box = (await popover.boundingBox())!;
      expect(box.x, "the popover's left edge").toBeGreaterThanOrEqual(-0.5);
      expect(box.x + box.width, "the popover's right edge").toBeLessThanOrEqual(size.width + 0.5);
      expect(box.y, "the popover's top edge").toBeGreaterThanOrEqual(-0.5);
      expect(box.y + box.height, "the popover's bottom edge").toBeLessThanOrEqual(
        size.height + 0.5,
      );

      await popover
        .getByRole("group", { name: "Stroke width" })
        .getByRole("button", { name: "L" })
        .click();

      const width = await page.evaluate(() => {
        const engine = window.__drawEngine!;
        const element = JSON.parse(engine.exportJson()).elements.find(
          (el: { type: string }) => el.type === "rectangle",
        );
        return element.strokeWidth;
      });
      expect(width, "the shape's stroke width").toBe(4);
    });
  });
}

/**
 * The Animate and Scene popovers (`docs/reference/mobile.md` › "Animate and Scene"), by
 * touch: a scene with two boxes grouped as a figure, and an arm whose left end lies over
 * the body, so a joint put on that end is pinned to the body.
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
const FEET = [
  part("left", { x: -120, y: 50, width: 40, height: 30 }, { groupIds: ["feet"] }),
  part("right", { x: -70, y: 50, width: 40, height: 30 }, { groupIds: ["feet"] }),
];
const RIG = [SCENE_FRAME, BODY, ARM, ...FEET];

/**
 * A leg drawn with a finger, hanging under the body from its hip at (-75, 40): a line a
 * swing can bend, with its joint on the hip, and a second motion a tablet does not show.
 */
const LEG = {
  ...rectangleElement("leg", -75, 40),
  type: "freedraw",
  width: 4,
  height: 48,
  strokeWidth: 4,
  points: Array.from({ length: 9 }, (_, index) => [Math.round(Math.sin(index) * 2), index * 6]),
  frameId: "scene",
  joint: { x: 0, y: 0 },
  motion: [{ kind: "swing" }, { kind: "bob", amount: "small" }],
} as SceneElement;
const WALKER = [SCENE_FRAME, BODY, LEG];

test.describe("tablet 820×1180, Animate and Scene by touch", () => {
  test.use({ viewport: { width: 820, height: 1180 }, hasTouch: true });

  async function openRig(page: Page, ids: string[], scene: SceneElement[] = RIG): Promise<void> {
    await openBoard(page, "small", { scene });
    await page.evaluate(() => window.__drawEngine!.zoomToFit());
    await waitForCameraLanded(page);
    await page.evaluate((which) => window.__drawEngine!.select(which), ids);
  }

  const column = (page: Page) => page.getByRole("complementary", { name: "Style panel" });

  async function openPopover(page: Page, name: string): Promise<Locator> {
    await column(page).getByRole("button", { name, exact: true }).tap();
    const popover = page.getByRole("dialog", { name, exact: true });
    await expect(popover, `the ${name} popover`).toBeVisible();
    return popover;
  }

  const choice = (popover: Locator, group: string, name: string) =>
    popover.getByRole("group", { name: group }).getByRole("button", { name, exact: true });

  const elementById = async (page: Page, id: string) =>
    (await sceneElements(page)).find((element) => element.id === id)!;

  /** Where a point of the board is on the screen: the engine's camera, on the canvas's box. */
  const onScreen = (page: Page, world: { x: number; y: number }) =>
    page.evaluate((at) => {
      const engine = window.__drawEngine!;
      const canvas = document.querySelector("canvas")!.getBoundingClientRect();
      const { x, y, scale } = engine.camera;
      return { x: canvas.left + at.x * scale + x, y: canvas.top + at.y * scale + y };
    }, world);

  const pickBar = (page: Page) => page.locator(".pick-hint");

  test("the Animate popover's rows write what they say, a group moves as one, and it stays on the screen", async ({
    page,
  }) => {
    await openRig(page, ["left", "right"]);
    const popover = await openPopover(page, "Animate");

    await choice(popover, "How it enters", "Pop").tap();
    await choice(popover, "When it starts", "With").tap();
    await choice(popover, "How fast it enters", "Fast").tap();
    for (const id of ["left", "right"]) {
      expect((await elementById(page, id)).enter).toEqual({
        kind: "pop",
        speed: "fast",
        with: true,
      });
    }

    await choice(popover, "How it moves", "Bob").tap();
    await choice(popover, "How fast it moves", "Slow").tap();
    await choice(popover, "How much it moves", "Small").tap();
    await popover.getByRole("checkbox", { name: "The whole group moves as one" }).check();
    for (const id of ["left", "right"]) {
      expect((await elementById(page, id)).motion).toEqual([
        { kind: "bob", speed: "slow", amount: "small", together: true },
      ]);
    }

    // The simplest acts: when, how long it takes, the turn, and Remove.
    await popover.getByRole("button", { name: "+ Add an act" }).tap();
    const act = popover.getByRole("group", { name: "Act 1" });
    const after = act.getByLabel("After, in seconds");
    await after.fill("2");
    await after.blur();
    const over = act.getByLabel("Over, in seconds");
    await over.fill("1.5");
    await over.blur();
    const turn = act.getByLabel("Turn, in degrees");
    await turn.fill("-25");
    await turn.blur();
    await expect
      .poll(async () => (await elementById(page, "left")).acts)
      .toEqual([{ at: 2000, over: 1500, turn: -25 }]);
    await expect(act.getByLabel("Move across"), "a wider screen's").toHaveCount(0);
    await expect(popover.getByRole("button", { name: "+ It also…" })).toHaveCount(0);

    // Every row of it, and the popover is still on the screen: it was placed for a few.
    await choice(popover, "Presets", "Wave hello").tap();
    const size = page.viewportSize()!;
    const box = (await popover.boundingBox())!;
    expect(box.y, "the popover's top edge").toBeGreaterThanOrEqual(-0.5);
    expect(box.y + box.height, "the popover's bottom edge").toBeLessThanOrEqual(size.height + 0.5);
    expect(box.x + box.width, "the popover's right edge").toBeLessThanOrEqual(size.width + 0.5);
    expect(
      await popover.evaluate((node) => node.scrollWidth - node.clientWidth),
      "no row is wider than the popover",
    ).toBeLessThanOrEqual(0);
    const cut = await popover.evaluate((node) =>
      Array.from(node.querySelectorAll("button"))
        .filter((button) => button.scrollWidth > button.clientWidth)
        .map((button) => button.textContent?.trim()),
    );
    expect(cut, "a word wider than its button").toEqual([]);
  });

  test("a joint is placed by a tap on the board, and the tap is the popover's alone", async ({
    page,
  }) => {
    await openRig(page, ["arm"]);
    let popover = await openPopover(page, "Animate");
    await popover.getByRole("button", { name: "Place its joint" }).tap();
    await expect(popover, "out of the way of the board").toBeHidden();
    await expect(pickBar(page)).toContainText("Tap where it turns");
    await expect(pickBar(page).getByRole("button", { name: "Cancel" })).toBeVisible();

    const at = await onScreen(page, { x: -35, y: -60 });
    await page.touchscreen.tap(at.x, at.y);
    await expect
      .poll(async () => (await elementById(page, "arm")).joint, {
        message: "the joint is where the finger was, pinned to what is under it",
      })
      .toEqual({ x: 5, y: 10, to: "body" });
    await expect(pickBar(page), "one tap, and it is over").toHaveCount(0);
    expect(await selection(page), "the tap selected nothing else").toEqual(["arm"]);
    expect((await sceneElements(page)).length, "and drew nothing").toBe(RIG.length);

    popover = await openPopover(page, "Animate");
    await expect(popover.getByRole("group", { name: "Its joint" })).toContainText(
      "pinned to the rectangle under it",
    );
    await choice(popover, "How far it trails behind", "A little").tap();
    expect((await elementById(page, "arm")).joint).toEqual({
      x: 5,
      y: 10,
      to: "body",
      loose: 120,
    });
  });

  /** How much of a strip of paper, 12 wide and 36 long under `hip`, is ink: the leg there. */
  async function legInk(page: Page, hip: { x: number; y: number }): Promise<number> {
    const canvas = (await page.locator("canvas").first().boundingBox())!;
    const [a, b] = [
      await onScreen(page, { x: hip.x - 6, y: hip.y + 6 }),
      await onScreen(page, { x: hip.x + 6, y: hip.y + 42 }),
    ];
    return regionInk(page, {
      left: a.x - canvas.x,
      top: a.y - canvas.y,
      right: b.x - canvas.x,
      bottom: b.y - canvas.y,
    });
  }

  test("the first motion's rows say whether a line bends and when it moves, and leave the motion they do not show", async ({
    page,
  }) => {
    await openRig(page, ["leg"], WALKER);
    const popover = await openPopover(page, "Animate");
    const motionOf = async () => (await elementById(page, "leg")).motion;

    await expect(choice(popover, "How it bends", "Along its length")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await choice(popover, "How it bends", "Not at all").tap();
    expect(await motionOf(), "the first motion is stiff, and the second is kept").toEqual([
      { kind: "swing", stiff: true },
      { kind: "bob", amount: "small" },
    ]);
    const going = popover.getByRole("checkbox", { name: "Only while it is going somewhere" });
    await expect(going, "one box: the first motion's").toHaveCount(1);
    await going.tap();
    await expect(going).toBeChecked();
    expect(await motionOf()).toEqual([
      { kind: "swing", stiff: true, going: true },
      { kind: "bob", amount: "small" },
    ]);
    await expect(popover).toContainText("It also moves one other way, which is kept as it is.");

    // The other foot of a walk: both, on the other beat, and the rows show both.
    await choice(popover, "Presets", "Walk, other foot").tap();
    expect(await motionOf()).toEqual([{ kind: "swing", offset: 0.5, stiff: true, going: true }]);
    await expect(going).toBeChecked();
    await choice(popover, "How it bends", "Along its length").tap();
    await going.tap();
    expect(await motionOf(), "what the rows do not show is kept: the beat").toEqual([
      { kind: "swing", offset: 0.5 },
    ]);

    // Every row of it, and the popover is still on the screen with no word cut off.
    const size = page.viewportSize()!;
    const box = (await popover.boundingBox())!;
    expect(box.y, "the popover's top edge").toBeGreaterThanOrEqual(-0.5);
    expect(box.y + box.height, "the popover's bottom edge").toBeLessThanOrEqual(size.height + 0.5);
    expect(
      await popover.evaluate((node) => node.scrollWidth - node.clientWidth),
      "no row is wider than the popover",
    ).toBeLessThanOrEqual(0);
    const cut = await popover.evaluate((node) =>
      Array.from(node.querySelectorAll("button"))
        .filter((button) => button.scrollWidth > button.clientWidth)
        .map((button) => button.textContent?.trim()),
    );
    expect(cut, "a word wider than its button").toEqual([]);
  });

  test("an act is moved by a tap on the board, and the leg is shown where it went", async ({
    page,
  }) => {
    await openRig(page, ["leg"], WALKER);
    const hip = { x: -75, y: 40 };
    const there = { x: 70, y: -60 };
    const actsOf = async () => (await elementById(page, "leg")).acts;
    expect(await legInk(page, hip), "the leg hangs where it was drawn").toBeGreaterThan(0.15);
    expect(await legInk(page, there), "and there is paper where it will go").toBe(0);

    let popover = await openPopover(page, "Animate");
    await popover.getByRole("button", { name: "+ Add an act" }).tap();
    const move = () =>
      popover.getByRole("group", { name: "Act 1" }).getByRole("button", { name: "Move it to…" });
    await expect(move(), "beside Point it at…, on a tablet too").toBeVisible();
    await move().tap();
    await expect(popover, "out of the way of the board").toBeHidden();
    await expect(pickBar(page)).toContainText("Tap where it goes");
    await pickBar(page).getByRole("button", { name: "Cancel" }).tap();
    await expect(pickBar(page)).toHaveCount(0);
    expect(await actsOf(), "cancelled: it goes nowhere").toEqual([{ at: 0 }]);

    popover = await openPopover(page, "Animate");
    await move().tap();
    const at = await onScreen(page, there);
    await page.touchscreen.tap(at.x, at.y);
    await expect
      .poll(async () => Math.round((await actsOf())?.[0]?.dx ?? 0), {
        message: "across: from its hip to the finger",
      })
      .toBe(there.x - hip.x);
    expect(Math.round((await actsOf())![0]!.dy!), "and up").toBe(there.y - hip.y);
    await expect(pickBar(page), "one tap, and it is over").toHaveCount(0);
    expect(await selection(page), "the tap selected nothing else").toEqual(["leg"]);
    expect((await sceneElements(page)).length, "and drew nothing").toBe(WALKER.length);

    // Shown where it went, with the popover shut and no pointer over the act's rows.
    await expect
      .poll(() => legInk(page, there), "the leg, where it was sent")
      .toBeGreaterThan(0.15);
    expect(await legInk(page, hip), "and not where it was drawn").toBe(0);
    const away = await onScreen(page, { x: 100, y: 60 });
    await page.touchscreen.tap(away.x, away.y);
    await expect.poll(() => legInk(page, hip), "at rest again").toBeGreaterThan(0.15);
  });

  test("a frame's Scene popover sets how long it stays and how it gives way", async ({ page }) => {
    await openRig(page, ["scene"]);
    await expect(column(page).getByRole("button", { name: "Animate", exact: true })).toHaveCount(0);
    const popover = await openPopover(page, "Scene");
    const hold = popover.getByLabel("How long the finished scene stays, in seconds");
    await hold.fill("2.5");
    await hold.blur();
    await expect.poll(async () => (await elementById(page, "scene")).scene).toEqual({ hold: 2500 });
    await choice(popover, "How it gives way to the next scene", "Cut").tap();
    expect((await elementById(page, "scene")).scene).toEqual({ hold: 2500, transition: "cut" });
  });
});

test.describe("desktop 1280×800", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("the desktop's own chrome is exactly as it was", async ({ page }) => {
    await openBoard(page);
    await selectRectangle(page);

    // The full inspector, as it is on a desktop: the same panel, the same place.
    const inspector = page.getByRole("complementary", { name: "Style inspector" });
    await expect(inspector, "the desktop's inspector").toBeVisible();
    await expect(
      page.getByRole("complementary", { name: "Style panel" }),
      "no compact panel on a desktop",
    ).toHaveCount(0);

    const box = (await inspector.boundingBox())!;
    expect(box.width, "the inspector's width").toBe(216);
    expect(box.x, "the inspector's left edge").toBe(14);
    expect(box.y, "the inspector's top edge").toBe(66);

    // And the toolbar still sits centred in the header's row, where it has always been.
    const toolbar = page.getByRole("toolbar", { name: "Drawing tools" });
    const bar = (await toolbar.boundingBox())!;
    expect(bar.x + bar.width / 2, "the toolbar's centre").toBeCloseTo(640, 0);
    expect(bar.y, "the toolbar's top edge").toBe(14);
  });
});
