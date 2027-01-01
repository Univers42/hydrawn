import { expect, type Locator, type Page, test } from "@playwright/test";
import {
  openBoard,
  rectangleElement,
  sceneElements,
  selection,
  waitForCameraLanded,
  type SceneElement,
  way,
} from "./board.ts";
import {
  WALKING_LEG,
  legInk,
  inFrench,
  nothingIsCutOff,
  theLegIsShownWhereItWent,
  theTapMovedTheAct,
} from "./smallRig.ts";
import { plannedPictureScene, setsTheOrderByATap } from "./pictures.ts";
import { aPinchLeavesTheTool, aSlowStartIsAStroke, fingers, oneTapShutsTheMenu } from "./hands.ts";
import { colourFilm } from "./film.ts";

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

/** The leg both small screens walk (`smallRig.ts`), under this spec's body. */
const LEG = WALKING_LEG;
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
    // Animate and Scene bring the scene beside themselves: where a thing is, is asked after.
    await waitForCameraLanded(page);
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

  test("the scene that plays is beside the popover", async ({ page }) => {
    await openRig(page, ["left"]);
    const popover = await openPopover(page, "Animate");
    const beside = (await popover.boundingBox())!;
    const scene = (await sceneElements(page)).find((element) => element.type === "frame")!;
    const from = await onScreen(page, { x: scene.x, y: scene.y });
    const to = await onScreen(page, { x: scene.x + scene.width, y: scene.y + scene.height });
    expect(from.x, "all of it is at its right").toBeGreaterThanOrEqual(beside.x + beside.width);
    expect(to.x).toBeLessThanOrEqual(page.viewportSize()!.width);
    expect(from.y).toBeGreaterThanOrEqual(0);
    expect(to.y).toBeLessThanOrEqual(page.viewportSize()!.height);
  });

  test("no word of the Animate popover is cut off in French either", async ({ page }) => {
    await inFrench(page);
    const leg = { ...LEG, acts: [{ at: 0, turn: 30 }] } as SceneElement;
    await openRig(page, ["leg"], [SCENE_FRAME, BODY, leg]);
    const popover = await openPopover(page, "Animate");
    await expect(popover.getByRole("button", { name: "Va vers…" })).toBeVisible();
    await nothingIsCutOff(popover, "popover");
  });

  test("the Animate popover's rows write what they say, a group moves as one, and it stays on the screen", async ({
    page,
  }) => {
    await openRig(page, ["left", "right"]);
    const popover = await openPopover(page, "Animate");

    await way(popover, "enter", "pop").tap();
    await choice(popover, "When it starts", "Together with the one before").tap();
    await way(popover, "speed", "fast").tap();
    for (const id of ["left", "right"]) {
      expect((await elementById(page, id)).enter).toEqual({
        kind: "pop",
        speed: "fast",
        with: true,
      });
    }

    await way(popover, "moves", "bob").tap();
    await way(popover, "pace", "slow").tap();
    await way(popover, "amount", "small").tap();
    await popover.getByRole("checkbox", { name: "The whole group moves as one" }).check();
    for (const id of ["left", "right"]) {
      expect((await elementById(page, id)).motion).toEqual([
        { kind: "bob", speed: "slow", amount: "small", together: true },
      ]);
    }

    // The simplest acts: when, how long it takes, the turn, and Remove.
    await popover.getByRole("button", { name: "+ Add a gesture" }).tap();
    const act = popover.getByRole("group", { name: "Gesture 1" });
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
    await choice(popover, "Ready-made", "Waves hello").tap();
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
    await popover.getByRole("button", { name: "Choose it" }).tap();
    await expect(popover, "out of the way of the board").toBeHidden();
    await expect(pickBar(page)).toContainText("Tap where it turns");
    await expect(pickBar(page).getByRole("button", { name: "Cancel" })).toBeVisible();

    const at = await onScreen(page, { x: -35, y: -60 });
    await page.touchscreen.tap(at.x, at.y);
    // To within a unit: the scene was brought beside the popover, and a finger's whole
    // pixel is then more or less than one.
    await expect
      .poll(
        async () => {
          const { x = NaN, y = NaN, to } = (await elementById(page, "arm")).joint ?? {};
          return { off: Math.max(Math.abs(x - 5), Math.abs(y - 10)) <= 1 ? 0 : [x, y], to };
        },
        { message: "the joint is where the finger was, pinned to what is under it" },
      )
      .toEqual({ off: 0, to: "body" });
    const placed = (await elementById(page, "arm")).joint;
    await expect(pickBar(page), "one tap, and it is over").toHaveCount(0);
    expect(await selection(page), "the tap selected nothing else").toEqual(["arm"]);
    expect((await sceneElements(page)).length, "and drew nothing").toBe(RIG.length);

    popover = await openPopover(page, "Animate");
    await expect(popover.getByRole("group", { name: "Where it turns" })).toContainText(
      "attached to the rectangle under it",
    );
    await choice(popover, "How far it trails behind", "A little").tap();
    expect((await elementById(page, "arm")).joint).toEqual({ ...placed, loose: 120 });
  });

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

    // The other leg of a walk: both, on the other beat, and the rows show both.
    await choice(popover, "Ready-made", "Walks, other leg").tap();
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
    await nothingIsCutOff(popover, "popover");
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
    await popover.getByRole("button", { name: "+ Add a gesture" }).tap();
    const move = () =>
      popover
        .getByRole("group", { name: "Gesture 1" })
        .getByRole("button", { name: "Move it to…" });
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
    await theTapMovedTheAct(page, { hip, there, bar: pickBar(page), elements: WALKER.length });

    // Shown where it went, with the popover shut and no pointer over the act's rows.
    await theLegIsShownWhereItWent(page, hip, there);
    const away = await onScreen(page, { x: 100, y: 60 });
    await page.touchscreen.tap(away.x, away.y);
    await expect.poll(() => legInk(page, hip), "at rest again").toBeGreaterThan(0.15);
  });

  test("the Animate popover has an uncover's side and how long a thing stays, and the Scene popover the rhythm and what everything enters as", async ({
    page,
  }) => {
    await openRig(page, ["left"]);
    let popover = await openPopover(page, "Animate");
    await way(popover, "enter", "wipe").tap();
    await way(popover, "from", "round").tap();
    expect((await elementById(page, "left")).enter).toEqual({ kind: "wipe", from: "round" });
    await choice(popover, "How long it stays", "Leaves after").tap();
    const seconds = popover.getByLabel("How long it stays, in seconds");
    await expect(seconds, "its seconds, once it is to leave").toHaveValue("1.2");
    await seconds.fill("0.12");
    await seconds.blur();
    await expect
      .poll(async () => (await elementById(page, "left")).leave)
      .toEqual({ kind: "cut", stay: 120 });
    await expect(seconds, "to the hundredth on a tablet too").toHaveValue("0.12");

    await page.evaluate(() => window.__drawEngine!.select(["scene"]));
    popover = await openPopover(page, "Scene");
    await choice(popover, "The rhythm of the scene", "In steps").tap();
    await choice(popover, "How everything here appears", "At once").tap();
    expect((await elementById(page, "scene")).scene).toEqual({ step: 2, enter: "cut" });
    await choice(popover, "What the whole video is seen drawn with", "Left hand").tap();
    expect((await elementById(page, "scene")).scene).toEqual({
      step: 2,
      enter: "cut",
      pen: "left",
    });
    const size = page.viewportSize()!;
    const box = (await popover.boundingBox())!;
    expect(box.y, "the popover's head is on the screen").toBeGreaterThanOrEqual(0);
    expect(box.y + box.height, "and its foot").toBeLessThanOrEqual(size.height);
  });

  test("the Animate popover has the order a picture is drawn in, by a tap", async ({ page }) => {
    await openRig(page, ["picture"], plannedPictureScene());
    const popover = await openPopover(page, "Animate");
    await setsTheOrderByATap(page, popover);
  });

  test("a frame's Scene popover sets how long it stays and how it gives way", async ({ page }) => {
    await openRig(page, ["scene"]);
    await expect(column(page).getByRole("button", { name: "Animate", exact: true })).toHaveCount(0);
    const popover = await openPopover(page, "Scene");
    const hold = popover.getByLabel("How long the finished scene stays, in seconds");
    await hold.fill("2.5");
    await hold.blur();
    await expect.poll(async () => (await elementById(page, "scene")).scene).toEqual({ hold: 2500 });
    await choice(popover, "To go to the next scene", "Cut").tap();
    expect((await elementById(page, "scene")).scene).toEqual({ hold: 2500, transition: "cut" });
  });

  for (const [name, selected] of [
    ["Scene", "scene"],
    ["Animate", "body"],
  ] as const) {
    test(`the ${name} popover gives way to the scene it plays, and comes back`, async ({
      page,
    }) => {
      // Something it does late, so that the scene is still playing when it is looked at.
      const late = { ...BODY, acts: [{ at: 8000, turn: 5 }] } as SceneElement;
      await openRig(page, [selected], [SCENE_FRAME, late, ARM]);
      const popover = await openPopover(page, name);
      const foot = async () => {
        const { y, height } = (await popover.boundingBox())!;
        return y + height;
      };
      await expect.poll(foot, { message: "placed, its foot on the screen" }).toBeLessThan(1180);
      const open = (await popover.boundingBox())!;
      await popover.getByRole("button", { name: "Play this scene" }).tap();
      const stop = popover.getByRole("button", { name: "Stop", exact: true });
      await expect(stop).toBeInViewport({ ratio: 1 });
      const strip = (await popover.boundingBox())!;
      expect(strip.height, "Play, the slider and no more").toBeLessThan(150);
      expect(strip.y, "where it was").toBe(open.y);
      await stop.tap();
      await expect(popover.getByRole("button", { name: "Play this scene" })).toBeVisible();
      expect((await popover.boundingBox())!.height, "all of it is back").toBe(open.height);
    });
  }
});

test.describe("tablet 820×1180, two fingers and a finger at rest", () => {
  test.use({ viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true });

  test("a pinch with the pencil in hand leaves the pencil", async ({ page }) => {
    const board = await openBoard(page);
    for (const tool of ["freedraw", "rectangle", "arrow"]) {
      await aPinchLeavesTheTool(page, board, tool);
    }
  });

  test("a finger that rests before it draws opens no menu, and one tap shuts the menu a long press opened", async ({
    page,
  }) => {
    const board = await openBoard(page);
    await aSlowStartIsAStroke(page, board);
    await page.evaluate(() => window.__drawEngine!.undo());
    await oneTapShutsTheMenu(page, board);
  });
});

for (const viewport of [
  { width: 768, height: 1024 },
  { width: 1180, height: 820 },
]) {
  test.describe(`tablet ${viewport.width}×${viewport.height}, the timeline`, () => {
    test.use({ viewport, hasTouch: true, isMobile: true });

    const band = (page: Page) => page.getByRole("region", { name: "Timeline" });
    const scene = (page: Page, number: number) =>
      band(page).getByRole("button", { name: new RegExp(`^Scene ${number}: `) });

    async function openBand(page: Page): Promise<void> {
      const film = Array.from({ length: 30 }, () => ({ holdMs: 5000 }));
      await openBoard(page, "small", { scene: colourFilm(film) });
      await page.getByRole("button", { name: /^Show the timeline/ }).tap();
      await expect(scene(page, 1)).toBeVisible();
    }

    test("a tap picks a scene, its parts are a finger's size and cover nothing", async ({
      page,
    }) => {
      await openBand(page);
      await scene(page, 2).tap();
      await expect.poll(() => selection(page)).toEqual(["scene-1"]);

      const region = (await band(page).boundingBox())!;
      const others = {
        "the zoom bar": page.getByRole("group", { name: "Zoom and history controls" }),
        "the style column": page.getByRole("complementary", { name: "Style panel" }),
      };
      for (const [name, part] of Object.entries(others)) {
        await expect(part).toBeVisible();
        const box = (await part.boundingBox())!;
        expect(box.y + box.height, `${name} is under the timeline`).toBeLessThanOrEqual(region.y);
      }
      expect(region.x + region.width).toBeLessThanOrEqual(viewport.width);
      expect(region.y + region.height).toBeLessThanOrEqual(viewport.height);

      // Each control answers a finger 20 px from its middle, whatever is drawn there.
      const small = await band(page).evaluate((root) => {
        const missed: string[] = [];
        const shown = (el: Element, box: DOMRect) =>
          box.left >= root.getBoundingClientRect().left &&
          box.right <= root.getBoundingClientRect().right &&
          getComputedStyle(el).visibility !== "hidden";
        for (const el of root.querySelectorAll("button")) {
          const box = el.getBoundingClientRect();
          if (!shown(el, box)) continue;
          const across = Math.max(
            box.width,
            Number.parseFloat(getComputedStyle(el, "::before").width) || 0,
          );
          const down = Math.max(
            box.height,
            Number.parseFloat(getComputedStyle(el, "::before").height) || 0,
          );
          if (across < 40 || down < 40)
            missed.push(`${el.getAttribute("aria-label")} ${across}×${down}`);
        }
        return missed;
      });
      expect(small).toEqual([]);
      const end = (await band(page).locator("[aria-pressed=true] + .end").boundingBox())!;
      expect(end.width, "the end of the picked scene").toBeGreaterThanOrEqual(40);
    });

    test("a swipe scrolls it, and only the picked scene is dragged", async ({
      page,
      browserName,
    }) => {
      test.skip(browserName !== "chromium", "touches are sent through Chromium's devtools session");
      await openBand(page);
      const order = async () =>
        (await sceneElements(page))
          .filter((element) => element.type === "frame")
          .map((frame) => (frame as { pathStep?: number }).pathStep);
      const before = await order();
      const swipe = async (number: number, by: number, fromEnd?: number): Promise<void> => {
        const box = (await scene(page, number).boundingBox())!;
        const x = fromEnd === undefined ? box.x + box.width / 2 : box.x + box.width - fromEnd;
        const from = { x, y: box.y + box.height / 2 };
        const hand = await fingers(page);
        await hand.down(from);
        for (let step = 1; step <= 10; step += 1) {
          await hand.move({ x: from.x + (by * step) / 10, y: from.y });
          await page.evaluate(() => new Promise((done) => requestAnimationFrame(done)));
        }
        await hand.up();
      };
      const scrolled = () =>
        band(page)
          .locator(".scroll")
          .evaluate((el) => el.scrollLeft);

      await swipe(3, -120);
      await expect.poll(scrolled).toBeGreaterThan(60);
      expect(await order(), "and moves nothing").toEqual(before);
      expect(await selection(page)).toEqual([]);

      // Nor is a scene's length changed by a swipe that starts on its end.
      const holds = async () => (await sceneElements(page)).map((element) => element.scene?.hold);
      const lasting = await holds();
      // Put back, which ends what is left of the swipe before: a scroll coasts.
      await band(page)
        .locator(".scroll")
        .evaluate((el) => (el.scrollLeft = 0));
      await expect(async () => {
        const was = await scrolled();
        await page.waitForTimeout(100);
        expect(await scrolled()).toBe(was);
      }).toPass();
      const from = await scrolled();
      await swipe(4, -120, 20);
      await expect.poll(scrolled).toBeGreaterThan(from + 60);
      expect(await holds()).toEqual(lasting);
      expect(await selection(page)).toEqual([]);

      await band(page)
        .locator(".scroll")
        .evaluate((el) => (el.scrollLeft = 0));
      await scene(page, 1).tap();
      await expect.poll(() => selection(page)).toEqual(["scene-0"]);
      const wide = (await scene(page, 1).boundingBox())!.width;
      await swipe(1, wide * 1.2);
      await expect.poll(async () => (await order()).slice(0, 2)).toEqual([1, 0]);
    });
  });
}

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
    expect(box.width, "the inspector's width").toBe(264);
    expect(box.x, "the inspector's left edge").toBe(14);
    expect(box.y, "the inspector's top edge").toBe(66);

    // And the toolbar still sits centred in the header's row, where it has always been.
    const toolbar = page.getByRole("toolbar", { name: "Drawing tools" });
    const bar = (await toolbar.boundingBox())!;
    expect(bar.x + bar.width / 2, "the toolbar's centre").toBeCloseTo(640, 0);
    expect(bar.y, "the toolbar's top edge").toBe(14);
  });
});
