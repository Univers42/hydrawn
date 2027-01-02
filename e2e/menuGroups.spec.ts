import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  clickElement,
  focusBoard,
  openBoard,
  rectangleElement,
  type SceneElement,
} from "./board.ts";
import { fingers } from "./hands.ts";

/**
 * The menus as one family: the main menu's rows in named groups, every chord drawn key by
 * key, the menu never longer than the room between the header and the zoom bar, and on a
 * phone every row a finger high.
 *
 * The groups are ours — the oracle's main menu is one list
 * (`main-menu/DefaultItems.tsx@1118751f`). What a row is called, the order the rows come
 * in and what a key does to them are the oracle's still, and are held here beside the
 * groups so that grouping them cannot move one.
 */
const mainMenu = (page: Page): Locator => page.getByRole("menu", { name: "Main menu" });
const canvasMenu = (page: Page): Locator => page.getByRole("menu", { name: "Canvas menu" });

/** The rows of the development build, top to bottom, as they always came. */
const ROWS = [
  "My drawings",
  "Open",
  "Templates…",
  "Save to disk",
  "Export image…",
  "Mermaid to diagram…",
  "Draw with your AI…",
  "Connect your AI…",
  "New presentation…",
  "Trace over a picture…",
  "Live collaboration…",
  "Present",
  "Scenes…",
  "Find a command…",
  "Keyboard shortcuts",
  "Report an issue",
  "Reset the canvas",
];

const GROUPS: Array<[string, string[]]> = [
  ["File", ROWS.slice(0, 5)],
  ["Create", ROWS.slice(5, 10)],
  ["Share and present", ROWS.slice(10, 13)],
  ["Help", ROWS.slice(13, 16)],
];

/** What a row is called: its words, without the chord drawn beside them. */
const rowNames = (within: Locator): Promise<string[]> =>
  within
    .getByRole("menuitem")
    .evaluateAll((rows) =>
      rows.map((row) => (row.querySelector(".dropdown-menu-item__text")?.textContent ?? "").trim()),
    );

async function openMainMenu(page: Page): Promise<Locator> {
  await page.getByRole("button", { name: "Open main menu" }).click();
  const menu = mainMenu(page);
  await expect(menu).toBeVisible();
  return menu;
}

test("the main menu's rows stand in named groups, in the order they always had", async ({
  page,
}) => {
  await openBoard(page);
  const menu = await openMainMenu(page);

  expect(await rowNames(menu), "the rows, top to bottom").toEqual(ROWS);
  for (const [name, rows] of GROUPS) {
    const group = menu.getByRole("group", { name, exact: true });
    await expect(group, `the group "${name}"`).toBeVisible();
    expect(await rowNames(group), `the rows of "${name}"`).toEqual(rows);
  }
  // What is set and not done is a group too, and none of it is a row of the menu.
  const preferences = menu.getByRole("group", { name: "Preferences", exact: true });
  await expect(preferences.getByRole("radiogroup", { name: "Theme" })).toBeVisible();
  await expect(preferences.getByRole("switch", { name: "Snap to objects" })).toBeVisible();
  await expect(preferences.getByRole("radiogroup", { name: "Canvas background" })).toBeVisible();
  await expect(preferences.getByRole("menuitem")).toHaveCount(0);
});

test("the arrow keys walk the rows and never stop on the name of a group", async ({ page }) => {
  const board = await openBoard(page);
  await focusBoard(board);
  const menu = await openMainMenu(page);
  await expect(menu).toBeFocused();

  const focused = () =>
    page.evaluate(() => {
      const at = document.activeElement;
      return {
        role: at?.getAttribute("role") ?? "",
        name: (at?.querySelector(".dropdown-menu-item__text")?.textContent ?? "").trim(),
      };
    });
  const walked: string[] = [];
  for (let step = 0; step < ROWS.length; step += 1) {
    await page.keyboard.press("ArrowDown");
    const at = await focused();
    expect(at.role, `what has the keys after ${step + 1} presses`).toBe("menuitem");
    walked.push(at.name);
  }
  expect(walked, "one row a press, in the order they are read").toEqual(ROWS);
  await page.keyboard.press("ArrowDown");
  expect((await focused()).name, "and round to the first").toBe(ROWS[0]);
  await page.keyboard.press("End");
  expect((await focused()).name).toBe(ROWS.at(-1));
  await page.keyboard.press("Home");
  expect((await focused()).name).toBe(ROWS[0]);
});

/** The menu's sheet and the zoom bar, read in one go: two reads are two moments. */
const sheetAndZoomBar = (page: Page) =>
  page.evaluate(() => {
    const sheet = document.querySelector<HTMLElement>(".dropdown-menu-container")!;
    const bar = document.querySelector<HTMLElement>('[aria-label="Zoom and history controls"]')!;
    const header = document.querySelector<HTMLElement>(".draw-header")!;
    return {
      top: sheet.getBoundingClientRect().top,
      bottom: sheet.getBoundingClientRect().bottom,
      zoomTop: bar.getBoundingClientRect().top,
      headerBottom: header.getBoundingClientRect().bottom,
      // More in it than its box holds: as true of a sheet that is only cut off. Whether it
      // moves is asked of it apart, with a row under its fold.
      holdsMore: sheet.scrollHeight > sheet.clientHeight + 1,
      scrolled: sheet.scrollTop,
    };
  });

/** Where a row of the main menu is, against the sheet it is in. */
const rowInSheet = (row: Locator) =>
  row.evaluate((node) => {
    const box = node.getBoundingClientRect();
    const sheet = node.closest(".dropdown-menu-container")!.getBoundingClientRect();
    const over = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return {
      underTheFold: box.top >= sheet.bottom,
      inside: box.top >= sheet.top - 0.5 && box.bottom <= sheet.bottom + 0.5,
      onTop: over === node || node.contains(over),
    };
  });

test("the menu ends over the zoom bar, and in a short window scrolls inside itself", async ({
  page,
}) => {
  await openBoard(page);
  await openMainMenu(page);
  const roomy = await sheetAndZoomBar(page);
  expect(roomy.top, "under the header").toBeGreaterThanOrEqual(roomy.headerBottom);
  expect(roomy.bottom, "over the zoom bar, at 1280 by 800").toBeLessThanOrEqual(roomy.zoomTop);
  expect(roomy.holdsMore, "all of it is on the screen at 1280 by 800").toBe(false);
  await page.keyboard.press("Escape");

  // Short, and still a desktop: a phone is narrower than 1000 as well as lower than 500.
  await page.setViewportSize({ width: 1280, height: 520 });
  const menu = await openMainMenu(page);
  const short = await sheetAndZoomBar(page);
  expect(short.bottom, "over the zoom bar, at 1280 by 520").toBeLessThanOrEqual(short.zoomTop);
  expect(short.holdsMore, "there is more of it than fits at 1280 by 520").toBe(true);
  expect(short.scrolled, "and it opens at its top").toBe(0);

  // The row to reach is one that is under the fold. `End` does not go to one: the menu's
  // last row, "Reset the canvas", is near the top of the second column, on the screen as
  // the menu opens. The first column's last row is the lowest of the sheet.
  const lowest = "Scenes…";
  const foot = menu.getByRole("menuitem", { name: lowest, exact: true });
  expect(
    (await rowInSheet(foot)).underTheFold,
    `"${lowest}" is under the fold before a key is pressed`,
  ).toBe(true);

  // With the keys: the sheet moves, and the row is then inside it and on top.
  await page.keyboard.press("End");
  await expect(menu.getByRole("menuitem", { name: "Reset the canvas" })).toBeFocused();
  for (let at = ROWS.length - 1; at > ROWS.indexOf(lowest); at -= 1) {
    await page.keyboard.press("ArrowUp");
  }
  await expect(foot).toBeFocused();
  const reached = (await sheetAndZoomBar(page)).scrolled;
  expect(reached, "the sheet moved to the row the keys are on").toBeGreaterThan(0);
  expect(await rowInSheet(foot), "the row the keys are on").toEqual({
    underTheFold: false,
    inside: true,
    onTop: true,
  });

  // With the wheel: back to its top. A sheet that is only cut off follows the keys, and
  // does not follow a wheel.
  await menu.locator(".dropdown-menu-container").hover();
  await page.mouse.wheel(0, -2 * reached);
  await expect
    .poll(async () => (await sheetAndZoomBar(page)).scrolled, "a wheel over it brings its top back")
    .toBe(0);
});

/** The keys a row draws, cap by cap, and the line they read as. */
const capsOf = (row: Locator) =>
  row.locator(".hint, .dropdown-menu-item__shortcut").evaluate((hint) => ({
    caps: [...hint.querySelectorAll("kbd")].map((cap) => cap.textContent ?? ""),
    line: (hint as HTMLElement).innerText,
  }));

test("a chord is drawn key by key, and reads as the line it always was", async ({ page }) => {
  const board = await openBoard(page, "e2e", { scene: [rectangleElement("box", 500, 300)] });
  const menu = await openMainMenu(page);
  const exportRow = menu
    .getByRole("menuitem")
    .filter({ has: page.getByText("Export image…", { exact: true }) });
  expect(await capsOf(exportRow)).toEqual({
    caps: ["Ctrl", "Shift", "E"],
    line: "Ctrl+Shift+E",
  });
  const helpRow = menu
    .getByRole("menuitem")
    .filter({ has: page.getByText("Keyboard shortcuts", { exact: true }) });
  expect(await capsOf(helpRow)).toEqual({ caps: ["?"], line: "?" });
  // Beside a switch too: the chord that flips it.
  const snap = menu.locator(".dropdown-menu-item__shortcut").filter({ hasText: "Alt+S" });
  await expect(snap.locator("kbd")).toHaveText(["Alt", "S"]);
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();

  await clickElement(board, 0, { button: "right" });
  const canvas = canvasMenu(page);
  await expect(canvas).toBeVisible();
  const styles = canvas
    .getByRole("menuitem")
    .filter({ has: page.getByText("Copy styles", { exact: true }) });
  expect(await capsOf(styles)).toEqual({ caps: ["Ctrl", "Alt", "C"], line: "Ctrl+Alt+C" });
  const front = canvas.getByRole("menuitem", { name: /^Bring to front/ });
  expect(await capsOf(front)).toEqual({ caps: ["Ctrl", "Shift", "]"], line: "Ctrl+Shift+]" });
});

/**
 * How the name of each row of a menu is written: on how many lines, and whether it is cut
 * short. A row is as high as the next whatever is in it — its height is fixed — so its
 * height says nothing of this. And the name is an item of the row's flex line, one box
 * however many lines are in it: the lines are counted off its words.
 */
const namesAsWritten = (menu: Locator) =>
  menu.getByRole("menuitem").evaluateAll((rows) =>
    rows.map((row) => {
      const name = row.querySelector("span")!;
      const words = document.createRange();
      words.selectNodeContents(name);
      const lines = new Set([...words.getClientRects()].map((line) => Math.round(line.top)));
      return {
        name: name.textContent ?? "",
        lines: lines.size,
        cut: name.scrollWidth > name.clientWidth,
      };
    }),
  );

test("a row of the board's menu is one line, however long its name and its chord are", async ({
  page,
}) => {
  const board = await openBoard(page, "e2e", { scene: [rectangleElement("box", 500, 300)] });
  await clickElement(board, 0, { button: "right" });
  const canvas = canvasMenu(page);
  await expect(canvas).toBeVisible();

  // The menu is as wide as its longest row, and there nothing has to give: a name and its
  // chord are on one line whatever the rule for them is. The rule is for a menu narrower
  // than its rows — it is never wider than the board (`max-width`) — and no window this
  // suite can open a board with chords in is that narrow. So the menu is made narrower
  // here, which is what a narrower board does to it: a name is then cut short, and is on
  // one line still.
  await canvas.evaluate((menu: HTMLElement) => {
    menu.style.minWidth = "0";
    menu.style.maxWidth = `${Math.round(menu.offsetWidth * 0.7)}px`;
  });
  const tight = await namesAsWritten(canvas);
  expect(tight.length).toBeGreaterThan(3);
  expect(
    tight.filter((row) => row.lines !== 1),
    "a name on more than one line, in a menu narrower than its rows",
  ).toEqual([]);
  expect(
    tight.filter((row) => row.cut).length,
    "the names the narrow menu cuts short: without one, it was not narrow enough to say",
  ).toBeGreaterThan(0);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  /**
   * How high the box is that answers a finger on `control`: the control itself, or the
   * room round it that is its own. Probed 19 px over and under its middle — 40 px in all,
   * with a pixel to spare for a box that ends on half of one.
   */
  const answers = (control: Locator) =>
    control.evaluate((node) => {
      node.scrollIntoView({ block: "center" });
      const box = node.getBoundingClientRect();
      const x = box.left + box.width / 2;
      const y = box.top + box.height / 2;
      const own = (dy: number): boolean => {
        const over = document.elementFromPoint(x, y + dy);
        return over === node || (over !== null && node.contains(over));
      };
      return own(-19) && own(0) && own(19);
    });

  test("every row of the main menu is a finger high, in one column, inside the screen", async ({
    page,
  }) => {
    await openBoard(page);
    await page.getByRole("button", { name: "Open main menu" }).tap();
    const menu = mainMenu(page);
    await expect(menu).toBeVisible();

    const rows = await menu.getByRole("menuitem").evaluateAll((all) =>
      all.map((row) => {
        const box = row.getBoundingClientRect();
        return { left: Math.round(box.left), height: box.height, width: box.width };
      }),
    );
    expect(rows.length).toBe(ROWS.length);
    for (const [at, row] of rows.entries()) {
      expect(row.height, `${ROWS[at]} is a finger high`).toBeGreaterThanOrEqual(44);
    }
    expect(new Set(rows.map((row) => row.left)).size, "one column").toBe(1);

    const size = page.viewportSize()!;
    const box = (await menu.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, "inside the screen's width").toBeLessThanOrEqual(size.width);
    expect(box.y + box.height, "inside the screen's height").toBeLessThanOrEqual(size.height);

    // What is set in it answers a finger too: 40 px high at the least, each.
    for (const name of ["Snap to objects", "Focus while typing", "Dynamic size", "Show grid"]) {
      expect(await answers(menu.getByRole("switch", { name })), `the switch ${name}`).toBe(true);
    }
    for (const name of ["Light", "Dark", "System"]) {
      const choice = menu.getByRole("radiogroup", { name: "Theme" }).getByRole("radio", { name });
      expect(await answers(choice), `the theme ${name}`).toBe(true);
    }
    const papers = menu.getByRole("radiogroup", { name: "Canvas background" }).getByRole("radio");
    for (let at = 0; at < (await papers.count()); at += 1) {
      expect(await answers(papers.nth(at)), `the paper colour ${at + 1}`).toBe(true);
    }
    // Two of them side by side are two boxes: a finger on one is not a finger on the next.
    const apart = await papers.evaluateAll((all) =>
      all.map((paper) => {
        const box = paper.getBoundingClientRect();
        const over = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        return over === paper;
      }),
    );
    expect(apart.every(Boolean), "each paper colour is on top at its own middle").toBe(true);
  });

  test("every row of the board's own menu is a finger high", async ({ page }) => {
    const board = await openBoard(page);
    await page.evaluate(() => window.__drawEngine!.setTool("select"));
    const from = {
      x: board.box.x + board.box.width / 2,
      y: board.box.y + board.box.height / 2 - 60,
    };
    const hand = await fingers(page);
    await hand.down(from);
    const menu = canvasMenu(page);
    await expect(menu).toBeVisible();
    // The finger slides before it lifts, so its lift makes no click (`hands.ts`).
    await hand.move({ x: from.x + 20, y: from.y + 20 });
    await hand.up();
    await expect(menu).toBeVisible();

    const heights = await menu
      .getByRole("menuitem")
      .evaluateAll((rows) => rows.map((row) => row.getBoundingClientRect().height));
    expect(heights.length).toBeGreaterThan(3);
    for (const height of heights) expect(height).toBeGreaterThanOrEqual(44);
    const size = page.viewportSize()!;
    const box = (await menu.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, "inside the screen's width").toBeLessThanOrEqual(size.width);
  });
});

/**
 * A phone's form is the board's own box, not the pointer (`formFactor.ts`): a narrow
 * window on a desktop has a phone's menu and a mouse. What is a finger's size in that menu
 * is so by the menu's class, then, and not only where the pointer is said to be coarse.
 */
test.describe("in a phone's form, under a mouse", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  /** An arrow as a stored scene has it, lying flat where a phone's board shows it. */
  const arrow: SceneElement = {
    ...rectangleElement("arrow", 80, 300),
    type: "arrow",
    width: 200,
    height: 0,
    points: [
      [0, 0],
      [200, 0],
    ],
  };

  test("the heads of an arrow are a finger high in the board's menu", async ({ page }) => {
    const board = await openBoard(page, "e2e", { scene: [arrow] });
    await clickElement(board, 0, { button: "right" });
    const menu = canvasMenu(page);
    await expect(menu).toBeVisible();
    await expect(menu, "the menu is a phone's").toHaveClass(/\bphone\b/);
    expect(
      await page.evaluate(() => matchMedia("(pointer: coarse)").matches),
      "and the pointer is not a finger",
    ).toBe(false);

    const heads = await menu.getByRole("button", { name: /^(Start|End): / }).evaluateAll((all) =>
      all.map((head) => {
        const box = head.getBoundingClientRect();
        return { wide: box.width, high: box.height };
      }),
    );
    expect(heads.length, "the heads of both ends").toBeGreaterThan(2);
    expect(Math.min(...heads.map((head) => head.high)), "the lowest head").toBeGreaterThanOrEqual(
      40,
    );
    // Five to a line of the phone's menu, and not the eight of a pointer's, which are 28px.
    expect(
      Math.min(...heads.map((head) => head.wide)),
      "the narrowest head",
    ).toBeGreaterThanOrEqual(35);
  });
});
