import { expect, test, type CDPSession, type Page } from "@playwright/test";

/**
 * The library as a host uses it: mounted into an open shadow root, saving to an in-memory
 * BoardStore, under `script-src 'self' 'wasm-unsafe-eval'` (`serve.mjs`). Holds that a drawn
 * shape reaches the store, and that destroy() gives back what the board took from the page.
 */

interface Live {
  mediaListeners: number;
  resizeObservers: number;
  workers: number;
  intervals: number;
  frames: number;
}

type Calls = [string, ...unknown[]][];

/** The listeners the page's own `window` and `document` hold, by type, read through CDP. */
async function globalListeners(cdp: CDPSession): Promise<string[]> {
  const types: string[] = [];
  for (const expression of ["window", "document"]) {
    const { result } = await cdp.send("Runtime.evaluate", { expression });
    if (!result.objectId) throw new Error(`no object for ${expression}`);
    const { listeners } = await cdp.send("DOMDebugger.getEventListeners", {
      objectId: result.objectId,
    });
    types.push(...listeners.map((listener) => `${expression}:${listener.type}`));
    await cdp.send("Runtime.releaseObject", { objectId: result.objectId });
  }
  return types.sort();
}

const live = (page: Page): Promise<Live> =>
  page.evaluate(() => (window as never as { __live: Live }).__live);
const calls = (page: Page): Promise<Calls> =>
  page.evaluate(() => (window as never as { __store: { calls: Calls } }).__store.calls);

/** Draws a rectangle in the open middle of the board, away from the chrome over it. */
async function drawRectangle(page: Page): Promise<void> {
  const canvas = page.locator("canvas").first();
  await expect(canvas).toBeVisible();
  const box = await canvas.boundingBox();
  if (!box) throw new Error("the canvas has no box");
  // `e2e/board.ts`'s OPEN_CANVAS: the chrome floats over the canvas outside it.
  await page.mouse.click(box.x + 1100, box.y + 600);
  await page.keyboard.press("r");
  await page.mouse.move(box.x + 500, box.y + 250);
  await page.mouse.down();
  await page.mouse.move(box.x + 650, box.y + 350, { steps: 6 });
  await page.mouse.up();
}

const writes = async (page: Page): Promise<string[]> =>
  (await calls(page)).map(([name]) => name).filter((name) => name !== "getBoard");

test("mounted in a shadow root, a drawn shape is saved, and destroy gives everything back", async ({
  page,
}) => {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" || message.type() === "warning") {
      problems.push(`${message.type()}: ${message.text()}`);
    }
  });
  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));

  await page.goto("/");
  await page.waitForFunction(() => "__fixtureReady" in window);
  const cdp = await page.context().newCDPSession(page);
  const before = { listeners: await globalListeners(cdp), live: await live(page) };

  await page.evaluate(() => (window as never as { __mount: () => void }).__mount());

  // Playwright's locators pierce open shadow roots, so these find the board inside one.
  const board = page.getByRole("application");
  await expect(board).toBeVisible();
  const canvas = page.locator("canvas").first();
  await expect(canvas).toBeVisible();
  // Opened from the store: a 404, so the board is the new one the title names.
  await expect.poll(() => calls(page)).toContainEqual(["getBoard", "fixture"]);
  await expect(page.locator(".hydrawn-board")).toHaveCount(1);

  await drawRectangle(page);

  await expect
    .poll(async () => (await calls(page)).filter(([name]) => name === "replaceBoard").length, {
      timeout: 10_000,
    })
    .toBeGreaterThan(0);
  const saved = await page.evaluate(() => {
    const boards = (
      window as never as {
        __store: {
          boards: Map<string, { scene: { elements: { type: string; isDeleted: boolean }[] } }>;
        };
      }
    ).__store.boards;
    return boards
      .get("fixture")
      ?.scene.elements.filter((element) => !element.isDeleted)
      .map((element) => element.type);
  });
  expect(saved).toEqual(["rectangle"]);

  const mounted = await globalListeners(cdp);
  expect(mounted.length, "the board listens on the page while it is up").toBeGreaterThan(
    before.listeners.length,
  );

  await page.evaluate(() =>
    (window as never as { __board: { destroy(): Promise<void> } }).__board.destroy(),
  );
  await expect(page.locator(".hydrawn-board")).toHaveCount(0);
  // Two frames: anything a loop re-requests after destroy is still pending after them.
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );

  expect(await globalListeners(cdp)).toEqual(before.listeners);
  expect(await live(page)).toEqual(before.live);
  expect(problems, "the console stays clean under the host's CSP").toEqual([]);
  // Zod's JIT probe among them: `new Function` under no 'unsafe-eval' (`src/jitless.ts`).
  expect(
    await page.evaluate(() => (window as never as { __violations: string[] }).__violations),
  ).toEqual([]);
});

test("a host whose store has no rename shows the title as text, and one that has is asked", async ({
  page,
}) => {
  await page.goto("/");
  await page.waitForFunction(() => "__fixtureReady" in window);
  await page.evaluate(() => (window as never as { __mount: () => void }).__mount());
  const header = page.getByLabel("Canvas header");
  await expect(header.getByText("Fixture board", { exact: true })).toBeVisible();
  await expect(page.getByTitle("Click to rename")).toHaveCount(0);
  await header.getByText("Fixture board", { exact: true }).click();
  await expect(page.getByLabel("Edit board title")).toHaveCount(0);
  await page.evaluate(() =>
    (window as never as { __board: { destroy(): Promise<void> } }).__board.destroy(),
  );

  await page.evaluate(() => {
    const w = window as never as {
      __mount: (options: object) => void;
      __store: { store: object };
      __names: string[][];
    };
    w.__names = [];
    const rename = async (...given: string[]) => void w.__names.push(given);
    w.__mount({ store: { ...w.__store.store, rename } });
  });
  await page.getByTitle("Click to rename").click();
  await page.getByLabel("Edit board title").fill("Blue boats");
  await page.getByLabel("Edit board title").press("Enter");
  await expect(page.getByTitle("Click to rename")).toHaveText("Blue boats");
  await expect(page.getByRole("application"), "the keys, inside a shadow root").toBeFocused();
  expect(await page.evaluate(() => (window as never as { __names: string[][] }).__names)).toEqual([
    ["fixture", "Blue boats"],
  ]);
});

/** The fixture's host at another width: a pane beside a split editor. The window stays 1280. */
const hostWidth = (page: Page, width: number): Promise<void> =>
  page.evaluate((px) => {
    const host = document.getElementById("host");
    if (!host) throw new Error("the fixture has no host");
    host.style.width = `${px}px`;
  }, width);

// The chrome differs with the host's width, and each one has its own bars to give back.
for (const [chrome, width] of [
  ["desktop", 1280],
  ["tablet", 760],
  ["phone", 472],
] as const) {
  test(`destroy gives the page's nodes back, however often the board is mounted (${chrome} chrome)`, async ({
    page,
  }) => {
    await page.goto("/");
    await page.waitForFunction(() => "__fixtureReady" in window);
    await hostWidth(page, width);
    const cdp = await page.context().newCDPSession(page);
    /** The nodes alive in the page once the collector has run. */
    const nodes = async (): Promise<number> => {
      for (let pass = 0; pass < 3; pass++) {
        await cdp.send("HeapProfiler.collectGarbage");
        await page.waitForTimeout(50);
      }
      return (await cdp.send("Memory.getDOMCounters")).nodes;
    };
    // The chrome learns its width from an observer, a frame after it is mounted. The last
    // board destroyed stays reachable until the next one is mounted, so one destroyed
    // before that frame is counted with the desktop's bars (286 more nodes) and the
    // count below would depend on the race: 5 runs of 12 at 472 px.
    const laidOut =
      chrome === "desktop" ? /^(?!.*\b(phone|tablet)\b)/ : new RegExp(`\\b${chrome}\\b`);
    const cycle = async (): Promise<void> => {
      await page.evaluate(() => (window as never as { __mount: () => void }).__mount());
      await expect(page.locator("canvas").first()).toBeVisible();
      await expect(page.locator(".draw-chrome")).toHaveClass(laidOut);
      await page.evaluate(() =>
        (window as never as { __board: { destroy(): Promise<void> } }).__board.destroy(),
      );
      await expect(page.locator(".hydrawn-board")).toHaveCount(0);
    };

    // The first cycle loads the engine and the board's styles, which stay.
    await cycle();
    const warm = await nodes();
    for (let mounted = 0; mounted < 10; mounted++) await cycle();

    // A board is about 850 nodes. While the engine kept its canvas after destroy
    // (Univers42/draw-engine#9), ten cycles left 8 480 of them behind.
    expect(await nodes()).toBeLessThan(warm + 100);
  });
}

test("setTheme repaints the mounted board without touching the host's document", async ({
  page,
}) => {
  await page.goto("/");
  await page.waitForFunction(() => "__fixtureReady" in window);
  await page.evaluate(() => (window as never as { __mount: () => void }).__mount());
  const root = page.locator(".hydrawn-board");
  await expect(page.getByRole("application")).toBeVisible();
  await expect(root).not.toHaveClass(/\bdark\b/);

  await page.evaluate(() =>
    (window as never as { __board: { setTheme(theme: string): void } }).__board.setTheme("dark"),
  );
  await expect(root).toHaveClass(/\bdark\b/);
  expect(await page.evaluate(() => document.documentElement.classList.contains("dark"))).toBe(
    false,
  );
  await page.evaluate(() =>
    (window as never as { __board: { destroy(): Promise<void> } }).__board.destroy(),
  );
});

test("a host's --hydrawn-* properties restyle the chrome at once, and the canvas when told", async ({
  page,
}) => {
  await page.goto("/");
  await page.waitForFunction(() => "__fixtureReady" in window);
  await page.evaluate(() => (window as never as { __mount: () => void }).__mount());
  await expect(page.getByRole("application")).toBeVisible();
  const canvas = page.locator("canvas").first();
  await expect(canvas).toBeVisible();
  const root = page.locator(".hydrawn-board");
  const surface = (): Promise<string> =>
    root.evaluate((node) => getComputedStyle(node).getPropertyValue("--surface").trim());
  /** The paper's colour off the canvas itself, at `drawRectangle`'s open point. */
  const paper = (): Promise<number[]> =>
    canvas.evaluate((node) => {
      const surfaceCanvas = node as HTMLCanvasElement;
      const context = surfaceCanvas.getContext("2d");
      if (!context) throw new Error("no 2d context");
      const box = surfaceCanvas.getBoundingClientRect();
      const x = Math.round((1100 * surfaceCanvas.width) / box.width);
      const y = Math.round((600 * surfaceCanvas.height) / box.height);
      return [...context.getImageData(x, y, 1, 1).data.slice(0, 3)];
    });

  expect(await surface()).toBe("#ffffff");
  await expect.poll(paper).toEqual([255, 255, 255]);

  await page.evaluate(() =>
    document.getElementById("host")?.style.setProperty("--hydrawn-surface", "rgb(10, 20, 30)"),
  );
  // The chrome is CSS and has the host's colour already; the canvas has not been told.
  expect(await surface()).toBe("rgb(10, 20, 30)");
  expect(await paper()).toEqual([255, 255, 255]);

  await page.evaluate(() =>
    (window as never as { __board: { refreshTheme(): void } }).__board.refreshTheme(),
  );
  await expect.poll(paper).toEqual([10, 20, 30]);

  // A theme change keeps the host's paper instead of going back to the engine's own.
  await page.evaluate(() =>
    (window as never as { __board: { setTheme(theme: string): void } }).__board.setTheme("dark"),
  );
  await expect(root).toHaveClass(/\bdark\b/);
  await expect.poll(paper).toEqual([10, 20, 30]);

  await page.evaluate(() =>
    (window as never as { __board: { destroy(): Promise<void> } }).__board.destroy(),
  );
});

test("read-only, a drawn shape is never written to the store", async ({ page }) => {
  await page.goto("/");
  await page.waitForFunction(() => "__fixtureReady" in window);
  await page.evaluate(() =>
    (window as never as { __mount: (options: object) => void }).__mount({ readOnly: true }),
  );
  await expect(page.getByRole("application")).toBeVisible();
  await expect.poll(() => calls(page)).toContainEqual(["getBoard", "fixture"]);

  await drawRectangle(page);
  // Past the autosaver's debounce (`DEFAULT_DEBOUNCE_MS`, 800 in `autosaver.ts`) and then
  // some: a save would have gone by now. Caveat: a fixed wait proves "not within 2.5 s".
  await page.waitForTimeout(2_500);
  expect(await writes(page)).toEqual([]);

  await page.evaluate(() =>
    (window as never as { __board: { destroy(): Promise<void> } }).__board.destroy(),
  );
  // destroy() sends what is pending; read-only, nothing is.
  expect(await writes(page)).toEqual([]);
});

// The page is the host's, with what else is on it: the board does not load it again, and
// says nothing of an app the person has not heard of.
test("a part of the board that could not load says so, and offers no reload of the host's page", async ({
  page,
}) => {
  await page.goto("/");
  await page.waitForFunction(() => "__fixtureReady" in window);
  await page.evaluate(() => (window as never as { __mount: () => void }).__mount());
  await expect(page.getByRole("application")).toBeVisible();
  // The library's own `index-*.js` is loaded by now: what is left of that name is the
  // Mermaid converter's.
  let missed = 0;
  await page.route(/\/dist\/index-[^/]+\.js/, (route) => {
    missed += 1;
    return route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html>" });
  });
  await page.getByRole("button", { name: "Open main menu" }).click();
  await page.getByRole("menuitem", { name: /^Mermaid to diagram/ }).click();
  const alert = page.getByRole("dialog", { name: "Mermaid to diagram" }).getByRole("alert");
  await expect(alert).toHaveText("This part could not load. Reload the page to use it.");
  await expect(alert.getByRole("button")).toHaveCount(0);
  expect(missed, "setup: the converter was missed").toBeGreaterThan(0);
});

test("in a shadow root, a press inside an open menu leaves it open, and one outside closes it", async ({
  page,
}) => {
  await page.goto("/");
  await page.waitForFunction(() => "__fixtureReady" in window);
  await page.evaluate(() => (window as never as { __mount: () => void }).__mount());
  await expect(page.getByRole("application")).toBeVisible();

  await page.getByRole("button", { name: "Open main menu" }).click();
  const menu = page.getByRole("menu", { name: "Main menu" });
  await expect(menu).toBeVisible();
  const box = await menu.boundingBox();
  if (!box) throw new Error("the menu has no box");
  // Its own padding: inside the menu, on no item. Heard on `window`, this press's target is
  // the shadow host, which the menu does not contain (`shadowRoot.ts`).
  await page.mouse.click(box.x + 2, box.y + 2);
  await expect(menu).toBeVisible();

  await page.mouse.click(box.x + box.width + 400, box.y + 400);
  await expect(menu).toBeHidden();
  await page.evaluate(() =>
    (window as never as { __board: { destroy(): Promise<void> } }).__board.destroy(),
  );
});

test("in a shadow root, the eraser's menu takes the press, the hold and the keys", async ({
  page,
}) => {
  // Its keys are heard on the page's window, what is under a held pointer is asked of the
  // shadow root, and a key of the host's own page is the host's (`ToolMenu.svelte`).
  await page.goto("/");
  await page.waitForFunction(() => "__fixtureReady" in window);
  await page.evaluate(() => (window as never as { __mount: () => void }).__mount());
  await expect(page.getByRole("application")).toBeVisible();
  const eraser = page.getByRole("button", { name: "Eraser (E)" });
  const menu = page.getByRole("menu", { name: "Eraser" });

  await eraser.click();
  await expect(menu).toBeVisible();
  await menu.getByRole("menuitemradio", { name: "L", exact: true }).click();
  await expect(menu, "a press in it is not a press outside").toBeVisible();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(menu).toBeHidden();
  await expect(eraser).toHaveAccessibleDescription("Part of a line, size L");

  const at = (await eraser.boundingBox())!;
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await page.mouse.down();
  await expect(menu).toBeVisible();
  const row = (await menu.getByRole("menuitemradio", { name: /^What sticks/ }).boundingBox())!;
  await page.mouse.move(row.x + 40, row.y + row.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect(eraser).toHaveAccessibleDescription("What sticks out, size L");

  await eraser.click();
  await page.evaluate(() => {
    const field = document.createElement("input");
    field.id = "host-field";
    document.body.append(field);
    field.focus();
  });
  await page.keyboard.press("Escape");
  await expect(menu, "Escape in the host's own field is the host's").toBeVisible();
  await page.evaluate(() => document.getElementById("host-field")?.remove());
  await page.evaluate(() =>
    (window as never as { __board: { destroy(): Promise<void> } }).__board.destroy(),
  );
});

/** Whether two boxes share any area. */
const overlap = (
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test("in a host narrower than the window, the chrome is laid out for the board's own box", async ({
  page,
}) => {
  await page.goto("/");
  await page.waitForFunction(() => "__fixtureReady" in window);
  await hostWidth(page, 472);
  await page.evaluate(() => (window as never as { __mount: () => void }).__mount());
  await expect(page.getByRole("application")).toBeVisible();
  const chrome = page.locator(".draw-chrome");
  const tools = page.getByRole("toolbar", { name: "Drawing tools" });
  const ends = [
    page.locator(".draw-header .left-group"),
    page.locator(".draw-header .right-group"),
  ];
  const toolsClearOfTheHeader = async (): Promise<boolean> => {
    const bar = await tools.boundingBox();
    if (!bar) return false;
    for (const end of ends) {
      const box = await end.boundingBox();
      if (!box || overlap(bar, box)) return false;
    }
    return true;
  };

  // 472 px is a phone's width (`formFactor.ts`): the tools dock at the bottom.
  await expect(chrome).toHaveClass(/\bphone\b/);
  await expect.poll(toolsClearOfTheHeader).toBe(true);

  // 760 px holds the top tool bar, and the header's ends give way to it or it takes its own row.
  await hostWidth(page, 760);
  await expect(chrome).not.toHaveClass(/\bphone\b/);
  await expect.poll(toolsClearOfTheHeader).toBe(true);

  // The pane widens again: the same mount goes back to the one-row layout.
  await hostWidth(page, 1280);
  await expect(chrome).not.toHaveClass(/\b(phone|tablet|toolbar-row)\b/);
  await expect.poll(toolsClearOfTheHeader).toBe(true);

  await page.evaluate(() =>
    (window as never as { __board: { destroy(): Promise<void> } }).__board.destroy(),
  );
});

test("a board destroyed in a narrow host leaves the page's listeners and observers as they were", async ({
  page,
}) => {
  await page.goto("/");
  await page.waitForFunction(() => "__fixtureReady" in window);
  await hostWidth(page, 472);
  const cdp = await page.context().newCDPSession(page);
  const before = { listeners: await globalListeners(cdp), live: await live(page) };

  // The chrome starts from the window's width and is corrected to the host's: the bars it
  // drew first are taken down again, and each one's listeners must go with it.
  for (let mounted = 0; mounted < 3; mounted++) {
    await page.evaluate(() => (window as never as { __mount: () => void }).__mount());
    await expect(page.locator(".draw-chrome")).toHaveClass(/\bphone\b/);
    await page.evaluate(() =>
      (window as never as { __board: { destroy(): Promise<void> } }).__board.destroy(),
    );
    await expect(page.locator(".hydrawn-board")).toHaveCount(0);
  }
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );

  expect(await globalListeners(cdp)).toEqual(before.listeners);
  expect(await live(page)).toEqual(before.live);
});
