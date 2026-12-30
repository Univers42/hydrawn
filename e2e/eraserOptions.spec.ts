import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  activeTool,
  eraserButton,
  eraserKind,
  eraserMenu,
  eraserSize,
  focusBoard,
  openBoard,
  openEraserMenu,
  pickEraser,
  pickTool,
  rectangleElement,
  regionInk,
  sceneElements,
  type Board,
} from "./board.ts";
import { inFrench, nothingIsCutOff } from "./smallRig.ts";

/**
 * The eraser's kinds and sizes: a menu on its own button (`docs/reference/eraser.md` › "The
 * menu on the button").
 *
 * What a kind and a size do is the engine's (`ci_eraser_size.rs`, `ci_eraser_cut.rs`), and
 * what each key does in the menu is `toolMenu.test.ts`'s. What is held here is what a person
 * sees and does with a mouse, with the keys and with a finger, on the three forms: the menu
 * is under the hand, nothing else has to be opened, and it is never in the way — the first
 * press on the board shuts it and already rubs out.
 */

const engineSize = (page: Page) => page.evaluate(() => window.__drawEngine!.eraserSize());
const engineMode = (page: Page) => page.evaluate(() => window.__drawEngine!.eraserMode());
const ring = (page: Page) =>
  page.evaluate(() => window.__drawEngine!.debugSnapshot().interaction.eraserRing);
/** Where the keys are: the board, the eraser's button, or neither. */
const focusOn = (page: Page) =>
  page.evaluate(() => {
    const now = document.activeElement;
    if (now?.getAttribute("role") === "application") return "board";
    return now?.getAttribute("data-kinds") ?? now?.textContent?.trim() ?? "";
  });

/** A hollow rectangle whose top edge is at canvas y = 300, from x = 500 to 620. */
async function drawBox(page: Page, board: Board): Promise<void> {
  await pickTool(page, "Rectangle");
  await page.mouse.move(board.box.x + 500, board.box.y + 300);
  await page.mouse.down();
  await page.mouse.move(board.box.x + 620, board.box.y + 380, { steps: 4 });
  await page.mouse.up();
}

/** One sweep along the box's top edge, `above` pixels over it. */
async function sweepAbove(page: Page, board: Board, above: number): Promise<void> {
  await page.mouse.move(board.box.x + 470, board.box.y + 300 - above);
  await page.mouse.down();
  await page.mouse.move(board.box.x + 650, board.box.y + 300 - above, { steps: 6 });
  await page.mouse.up();
}

/** One finger, by hand: down, along `through`, up — `rest` ms on the spot first. */
async function finger(
  page: Page,
  from: { x: number; y: number },
  through: { x: number; y: number }[],
  rest = 0,
): Promise<void> {
  const session = await page.context().newCDPSession(page);
  const at = (point: { x: number; y: number }) => [{ ...point, id: 1 }];
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(from) });
  if (rest > 0) await page.waitForTimeout(rest);
  for (const point of through) {
    await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(point) });
  }
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

const middle = (box: { x: number; y: number; width: number; height: number }) => ({
  x: box.x + box.width / 2,
  y: box.y + box.height / 2,
});

/** The menu whole on the screen, every item at least `tall`, and no word past its button. */
async function expectFits(page: Page, tall: number): Promise<void> {
  const size = page.viewportSize()!;
  const box = (await eraserMenu(page).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(size.width);
  expect(box.y + box.height).toBeLessThanOrEqual(size.height);
  const items = await eraserMenu(page)
    .getByRole("menuitemradio")
    .evaluateAll((all) =>
      all.map((item) => ({
        height: item.getBoundingClientRect().height,
        cut: item.scrollWidth > item.clientWidth,
      })),
    );
  expect(items).toHaveLength(7);
  for (const item of items) {
    expect(item.height).toBeGreaterThanOrEqual(tall);
    expect(item.cut, "a word wider than its button").toBe(false);
  }
}

test.describe("the eraser's menu", () => {
  test("one press takes the eraser and opens its kinds and sizes under it, and no panel", async ({
    page,
  }) => {
    await openBoard(page);
    await expect(eraserMenu(page)).toHaveCount(0);

    await eraserButton(page).click();
    expect(await activeTool(page)).toBe("eraser");
    await expect(eraserMenu(page)).toBeVisible();
    await expect(eraserButton(page)).toHaveAttribute("aria-expanded", "true");
    for (const kind of ["object", "cut", "trim"] as const) {
      await expect(eraserKind(page, kind)).toBeVisible();
      await expect(eraserKind(page, kind).locator("svg"), "a picture of what goes").toBeVisible();
    }
    await expectFits(page, 34);
    const button = (await eraserButton(page).boundingBox())!;
    const menu = (await eraserMenu(page).boundingBox())!;
    expect(menu.y).toBeGreaterThan(button.y + button.height);
    expect(menu.y, "right under it").toBeLessThan(button.y + button.height + 20);
    expect(menu.x).toBeLessThan(button.x);
    expect(menu.x + menu.width).toBeGreaterThan(button.x + button.width);
    // Its options were a tab at the other end of the window.
    await expect(page.getByRole("complementary")).toHaveCount(0);

    await eraserButton(page).click();
    await expect(eraserMenu(page), "a second press shuts it").toHaveCount(0);
    expect(await activeTool(page), "and the eraser stays in hand").toBe("eraser");
    await eraserButton(page).click();
    await expect(eraserMenu(page)).toBeVisible();
    await page.getByRole("button", { name: /^Rectangle \(/ }).click();
    await expect(eraserMenu(page), "another tool shuts it").toHaveCount(0);
  });

  test("the first press on the board shuts the menu and rubs out", async ({ page }) => {
    const board = await openBoard(page);
    await drawBox(page, board);
    await eraserButton(page).click();
    await expect(eraserMenu(page)).toBeVisible();

    // From beside the menu, across the box, in one press.
    await sweepAbove(page, board, 0);
    expect(await sceneElements(page), "the press that shut the menu did not rub out").toEqual([]);
    await expect(eraserMenu(page)).toHaveCount(0);
  });

  test("a kind shuts the menu, a size does not, and the button says which is in hand", async ({
    page,
  }) => {
    await openBoard(page);
    await openEraserMenu(page);
    // Nothing stored: the engine's defaults, which the web holds no copy of.
    await expect(eraserKind(page, "object")).toHaveAttribute("aria-checked", "true");
    await expect(eraserSize(page, "M")).toHaveAttribute("aria-checked", "true");
    await expect(eraserButton(page)).toHaveAccessibleDescription("Whole things, size M");
    const plain = await eraserButton(page).locator("svg").innerHTML();

    for (const [label, size] of [
      ["S", 10],
      ["XL", 80],
      ["M", 20],
      ["L", 40],
    ] as const) {
      await eraserSize(page, label).click();
      expect(await engineSize(page), label).toBe(size);
      await expect(eraserSize(page, label)).toHaveAttribute("aria-checked", "true");
    }
    await eraserKind(page, "cut").click();
    await expect(eraserMenu(page)).toHaveCount(0);
    expect(await engineMode(page)).toBe("cut");
    expect(await focusOn(page), "the next key is a board key").toBe("board");
    await expect(eraserButton(page)).toHaveAccessibleDescription("Part of a line, size L");
    await expect(eraserButton(page), "its name does not move").toHaveAccessibleName("Eraser (E)");
    expect(await eraserButton(page).locator("svg").innerHTML(), "it wears its kind").not.toBe(
      plain,
    );
  });

  test("what the ring covers is what goes", async ({ page }) => {
    const board = await openBoard(page);
    await drawBox(page, board);
    await pickTool(page, "Eraser");

    // 25px over the edge: outside M's 10px reach.
    await sweepAbove(page, board, 25);
    expect(await sceneElements(page), "M reached 25px").toHaveLength(1);

    // And inside XL's 40.
    await pickEraser(page, "object", "XL");
    await sweepAbove(page, board, 25);
    expect(await sceneElements(page), "XL did not reach 25px").toHaveLength(0);
  });

  test("the ring is at the pointer and as wide as the size", async ({ page }) => {
    const board = await openBoard(page);
    const at = { x: 800, y: 420 };

    for (const [label, radius] of [
      ["M", 10],
      ["XL", 40],
    ] as const) {
      await pickEraser(page, "object", label);
      // The pick left the pointer over the menu; the ring is where the pointer is.
      await page.mouse.move(board.box.x + at.x, board.box.y + at.y, { steps: 3 });
      await expect.poll(() => ring(page), label).toEqual([at.x, at.y, radius]);

      // On the glass too: ink on the ring, none in its middle, none beyond it.
      const band = (from: number, to: number) => ({
        left: at.x + from,
        right: at.x + to,
        top: at.y - 2,
        bottom: at.y + 2,
      });
      await expect
        .poll(() => regionInk(page, band(radius - 3, radius + 2)), label)
        .toBeGreaterThan(0);
      expect(await regionInk(page, band(-radius + 4, radius - 4)), `${label}: inside`).toBe(0);
      expect(await regionInk(page, band(radius + 4, radius + 12)), `${label}: beyond`).toBe(0);
    }

    // No ring for another tool, with the pointer where it was.
    await pickTool(page, "Rectangle");
    await page.mouse.move(board.box.x + at.x, board.box.y + at.y, { steps: 3 });
    expect(await ring(page)).toBeNull();
    await expect
      .poll(() =>
        regionInk(page, { left: at.x - 50, right: at.x + 50, top: at.y - 50, bottom: at.y + 50 }),
      )
      .toBe(0);
  });

  test("the size is kept across a reload, and reaches the engine there", async ({ page }) => {
    await openBoard(page);
    await pickEraser(page, "trim", "L");
    expect(await engineSize(page)).toBe(40);

    await page.reload();
    await page.waitForFunction(() => window.__drawEngine !== undefined);
    await expect.poll(() => engineSize(page)).toBe(40);
    await expect(eraserButton(page)).toHaveAccessibleDescription("What sticks out, size L");
    await openEraserMenu(page);
    await expect(eraserSize(page, "L")).toHaveAttribute("aria-checked", "true");
  });

  test("held and slid to a row, one gesture picks it; a right-click opens it too", async ({
    page,
  }) => {
    await openBoard(page);
    await page.mouse.move(0, 0);
    const button = middle((await eraserButton(page).boundingBox())!);
    await page.mouse.move(button.x, button.y);
    await page.mouse.down();
    await expect(eraserMenu(page), "held, with the button still down").toBeVisible();
    const row = middle((await eraserKind(page, "trim").boundingBox())!);
    await page.mouse.move(row.x, row.y, { steps: 5 });
    await expect(eraserKind(page, "trim")).toHaveAttribute("data-under", "");
    await page.mouse.up();
    expect(await engineMode(page)).toBe("trim");
    await expect(eraserMenu(page)).toHaveCount(0);

    // Held and let go on the button: the menu waits.
    await page.mouse.move(button.x, button.y);
    await page.mouse.down();
    await expect(eraserMenu(page)).toBeVisible();
    await page.mouse.up();
    await page.waitForTimeout(100);
    await expect(eraserMenu(page), "the lift is not a press that shuts it").toBeVisible();
    await page.keyboard.press("Escape");

    await eraserButton(page).click({ button: "right" });
    await expect(eraserMenu(page)).toBeVisible();
    await expect(page.getByRole("menu"), "and no other menu").toHaveCount(1);
  });

  test("in zen mode the menu works, and with the board tab open the panel stays as it is", async ({
    page,
  }) => {
    const board = await openBoard(page, "eraser", { scene: [rectangleElement("box", 560, 240)] });
    await page.getByRole("button", { name: "Board panel", exact: true }).click();
    const boardTab = page.getByRole("dialog", { name: "Board" });
    await expect(boardTab).toBeVisible();
    await openEraserMenu(page);
    await expect(boardTab, "the eraser asks nothing of the panel").toBeVisible();
    await page.keyboard.press("Escape");
    await expect(boardTab, "Escape is the menu's, one step at a time").toBeVisible();

    await focusBoard(board);
    await page.keyboard.press("Alt+z");
    await openEraserMenu(page);
    await eraserKind(page, "cut").click();
    expect(await engineMode(page)).toBe("cut");
  });

  test("Find a command finds each kind, by its name and by the one it had", async ({ page }) => {
    const board = await openBoard(page);
    await focusBoard(board);
    for (const [typed, label, mode] of [
      ["trim", "Eraser: what sticks out", "trim"],
      ["part of a line", "Eraser: part of a line", "cut"],
      ["gomme objet", "Eraser: whole things", "object"],
    ] as const) {
      await page.keyboard.press("Control+/");
      await page.getByRole("combobox", { name: "Command palette" }).fill(typed);
      await expect(page.getByRole("option").first()).toContainText(label);
      await page.keyboard.press("Enter");
      expect(await activeTool(page), typed).toBe("eraser");
      expect(await engineMode(page), typed).toBe(mode);
      await expect(eraserMenu(page), "a command opens no menu").toHaveCount(0);
    }
  });
});

test.describe("the eraser by its keys", () => {
  test("E takes it with no menu; Shift+E changes its kind and the arrows its size, and says so", async ({
    page,
  }) => {
    const board = await openBoard(page);
    await focusBoard(board);
    await page.keyboard.press("p");
    await page.keyboard.press("e");
    expect(await activeTool(page)).toBe("eraser");
    await expect(eraserMenu(page)).toHaveCount(0);

    const said = page.locator("[aria-live]").filter({ hasText: "Eraser, " });
    await page.keyboard.press("Shift+E");
    expect(await engineMode(page)).toBe("cut");
    await expect(said).toHaveText("Eraser, part of a line, size M");
    await page.keyboard.press("Shift+E");
    expect(await engineMode(page)).toBe("trim");
    await page.keyboard.press("ArrowUp");
    expect(await engineSize(page)).toBe(40);
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowUp");
    expect(await engineSize(page), "it stops at the largest").toBe(80);
    await page.keyboard.press("ArrowDown");
    await expect(said).toHaveText("Eraser, what sticks out, size L");

    await page.keyboard.press("e");
    expect(await activeTool(page), "E again goes back to the pen").toBe("freedraw");
    await page.keyboard.press("Shift+E");
    expect(await activeTool(page), "Shift+E takes the eraser too").toBe("eraser");
    expect(await engineMode(page), "in the kind it had").toBe("trim");
  });

  test("the arrows still move what is selected, and are the pen's to ignore", async ({ page }) => {
    const board = await openBoard(page, "eraser", { scene: [rectangleElement("box", 560, 240)] });
    await focusBoard(board);
    await page.evaluate(() => window.__drawEngine!.select(["box"]));
    await page.keyboard.press("ArrowUp");
    expect((await sceneElements(page))[0]!.y).toBe(239);
    expect(await engineSize(page)).toBe(20);
  });

  test("from the button: Enter opens on the kind in force, Space tries and stays, Enter keeps", async ({
    page,
  }) => {
    await openBoard(page);
    await eraserButton(page).focus();
    await page.keyboard.press("Enter");
    await expect(eraserKind(page, "object")).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Space");
    expect(await engineMode(page)).toBe("cut");
    await expect(eraserKind(page, "cut"), "Space stays").toBeFocused();
    await page.keyboard.press("End");
    await expect(eraserSize(page, "XL")).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Space");
    expect(await engineSize(page)).toBe(40);
    await page.keyboard.press("ArrowUp");
    await expect(eraserKind(page, "trim")).toBeFocused();
    await page.keyboard.press("p");
    await expect(eraserKind(page, "cut"), "a letter goes to its row").toBeFocused();
    expect(await activeTool(page), "and is no tool in here").toBe("eraser");
    await page.keyboard.press("Enter");
    await expect(eraserMenu(page)).toHaveCount(0);
    expect(await focusOn(page), "she picked it to use it").toBe("board");

    await eraserButton(page).focus();
    await page.keyboard.press("ArrowDown");
    await expect(eraserKind(page, "cut")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(eraserMenu(page)).toHaveCount(0);
    expect(await focusOn(page), "left with nothing chosen: back to the button").toBe("eraser");
    await page.keyboard.press("Space");
    await expect(eraserKind(page, "cut")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(eraserMenu(page), "Tab shuts it too").toHaveCount(0);
    expect(await focusOn(page)).toBe("eraser");
  });

  test("opened with the mouse, the arrows step in, Escape shuts it, and a tool's key goes on", async ({
    page,
  }) => {
    const board = await openBoard(page);
    await focusBoard(board);
    await openEraserMenu(page);
    expect(await focusOn(page), "a press leaves the keys where they were").toBe("board");
    await page.keyboard.press("ArrowDown");
    await expect(eraserKind(page, "object")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(eraserMenu(page)).toHaveCount(0);
    expect(await focusOn(page)).toBe("board");
    expect(await activeTool(page)).toBe("eraser");

    await openEraserMenu(page);
    await page.keyboard.press("Shift+E");
    await expect(eraserKind(page, "cut"), "the menu shows the kind that came").toHaveAttribute(
      "aria-checked",
      "true",
    );
    await page.keyboard.press("p");
    expect(await activeTool(page)).toBe("freedraw");
    await expect(eraserMenu(page)).toHaveCount(0);
  });
});

for (const [name, viewport] of [
  ["1024×768", { width: 1024, height: 768 }],
  ["820×1180", { width: 820, height: 1180 }],
] as const) {
  test.describe(`the eraser's menu on a tablet ${name}`, () => {
    test.use({ viewport, hasTouch: true });

    test("a tap opens it under the bar, whole and wide enough for a finger", async ({ page }) => {
      await openBoard(page);
      await eraserButton(page).tap();
      await expectFits(page, 44);
      await expect(page.getByRole("complementary"), "no panel beside it").toHaveCount(0);
      await eraserSize(page, "L").tap();
      expect(await engineSize(page)).toBe(40);
      await eraserKind(page, "trim").tap();
      expect(await engineMode(page)).toBe("trim");
      await expect(eraserMenu(page)).toHaveCount(0);
    });
  });
}

test.describe("the eraser's menu on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("a tap opens it over the bar, as wide as the bar, and the board stays under the finger", async ({
    page,
  }) => {
    const board = await openBoard(page, "eraser", { scene: [rectangleElement("box", 100, 200)] });
    await eraserButton(page).tap();
    await expectFits(page, 44);
    const menu = (await eraserMenu(page).boundingBox())!;
    const bar = (await page.getByRole("toolbar", { name: "Drawing tools" }).boundingBox())!;
    expect(menu.y + menu.height, "over the bar, not on it").toBeLessThanOrEqual(bar.y);
    expect(Math.abs(menu.width - bar.width)).toBeLessThanOrEqual(1);
    await eraserSize(page, "L").tap();
    expect(await engineSize(page)).toBe(40);
    await expect(eraserSize(page, "L")).toHaveAttribute("aria-checked", "true");

    // The first stroke of the finger, across the box's top edge, with the menu still up.
    const y = board.box.y + 200;
    await finger(page, { x: 60, y }, [
      { x: 120, y },
      { x: 180, y },
      { x: 260, y },
    ]);
    await expect(eraserMenu(page)).toHaveCount(0);
    expect(await sceneElements(page), "the press that shut the menu did not rub out").toEqual([]);
  });

  test("a finger held on it slides up to a row and lets go there", async ({ page }) => {
    await openBoard(page);
    const button = middle((await eraserButton(page).boundingBox())!);
    // Where the row will be: opened once to look.
    await eraserButton(page).tap();
    const row = middle((await eraserKind(page, "cut").boundingBox())!);
    await eraserButton(page).tap();
    await expect(eraserMenu(page)).toHaveCount(0);

    await finger(page, button, [{ x: button.x, y: (button.y + row.y) / 2 }, row], 500);
    expect(await engineMode(page)).toBe("cut");
    await expect(eraserMenu(page)).toHaveCount(0);
  });
});

test.describe("the eraser's menu on a phone on its side", () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

  test("it is whole on the short screen", async ({ page }) => {
    await openBoard(page);
    await eraserButton(page).tap();
    await expectFits(page, 44);
  });
});

test("the menu is in French where the French is asked for, and no word of it is cut", async ({
  page,
}) => {
  await inFrench(page);
  await openBoard(page, "eraser-french");
  await eraserButton(page).click();
  // Found by its place and not by its name, which is what is being looked at.
  const menu = page.getByRole("menu").first();
  await expect(menu).toContainText("Des objets entiers");
  await expect(menu).toContainText("Jusqu'au trait qu'il croise, sinon tout");
  await nothingIsCutOff(menu, "menu");
});
