import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  OPEN_CANVAS,
  activeTool,
  camera,
  focusBoard,
  openBoard,
  pickTool,
  rectangleElement,
  sceneElements,
  waitForCameraStable,
  type SceneElement,
} from "./board.ts";
import { back, pressMiddle } from "./sceneCards.ts";
import { board as draw, type Kit } from "./stories/boards/kit.ts";
import { NAME, add, card, dialog, newDrawings, openNew, openTemplates } from "./templatesWindow.ts";

/**
 * The templates' gallery in its window (`docs/reference/templates.md`): looked through with
 * nothing made and no scene fetched, then opened as a new drawing or added to this one.
 *
 * Where a stub is registered it is after `openBoard`'s own catch-all, so it runs first
 * (Playwright tries the most recent first) and falls back to it for what it does not answer.
 */

const SCENE = "**/flow-found.osidraw.json*";

const sceneOf = async (id: string): Promise<SceneElement[]> =>
  (
    JSON.parse(
      await readFile(
        fileURLToPath(new URL(`../apps/web/src/lib/templates/${id}.osidraw.json`, import.meta.url)),
        "utf8",
      ),
    ) as { elements: SceneElement[] }
  ).elements;
const flowFound = (): Promise<SceneElement[]> => sceneOf("flow-found");

/** The names of the open board's frames, in the order they are written in it. */
const framesInOrder = (page: Page) =>
  page.evaluate(() => {
    const engine = window.__drawEngine!;
    const { elements } = JSON.parse(engine.exportJson()) as {
      elements: { id: string; name?: string }[];
    };
    const called = new Map(elements.map(({ id, name }) => [id, name]));
    return engine.scenePlan().map(({ frameId }) => called.get(frameId));
  });

/** Presents the open board and steps to its end: `names` are its frames, one after another. */
async function presents(page: Page, names: readonly string[]): Promise<void> {
  /** The frame that is in the middle of the screen. */
  const shown = () =>
    page.evaluate(() => {
      const engine = window.__drawEngine!;
      const canvas = document.querySelector("canvas")!.getBoundingClientRect();
      const { x, y } = engine.screenToWorld(canvas.width / 2, canvas.height / 2);
      const { elements } = JSON.parse(engine.exportJson()) as {
        elements: (SceneElement & { name?: string })[];
      };
      return elements.find(
        (one) =>
          one.type === "frame" &&
          Math.abs(one.x + one.width / 2 - x) < 5 &&
          Math.abs(one.y + one.height / 2 - y) < 5,
      )?.name;
    });
  await page.keyboard.press("Control+Alt+p");
  for (const [at, name] of names.entries()) {
    if (at > 0) await page.keyboard.press("ArrowRight");
    await expect(page.getByText(`${at + 1} / ${names.length}`)).toBeVisible();
    await expect.poll(shown).toBe(name);
  }
}

/** Puts a board of the test's own in place of the template's scene, as its file is served. */
async function serveInstead(page: Page, script: (b: Kit) => void): Promise<SceneElement[]> {
  const elements = draw("flow-found", script).draw().elements as unknown as SceneElement[];
  const file = JSON.stringify({ type: "osidraw", version: 1, elements });
  await page.route(SCENE, (route) =>
    route.fulfill({ contentType: "text/javascript", body: `export default ${file};` }),
  );
  return elements;
}

test("looking through them makes nothing and fetches no scene; a large picture comes with its card", async ({
  page,
}) => {
  await openBoard(page, "e2e");
  const made = await newDrawings(page);
  const asked: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (/\/templates\/|\.osidraw\.json$/.test(pathname)) asked.push(pathname.split("/").at(-1)!);
  });

  await openTemplates(page);
  await expect(card(page).locator("img")).toHaveJSProperty("complete", true);
  expect(asked).toContain("flow-found.webp");
  expect(asked.filter((file) => !/^[a-z-]+(?<!-large)\.webp$/.test(file))).toEqual([]);

  asked.length = 0;
  await card(page).click();
  const large = page.locator("img.large");
  await expect(large).toBeVisible();
  expect(asked, "one large picture, and no scene").toEqual(["flow-found-large.webp"]);

  // Read at full size, a pixel for a pixel, in a box that scrolls; then fitted again.
  const width = await large.evaluate((image: HTMLImageElement) => image.naturalWidth);
  const paper = page.locator(".paper");
  const scrolls = () => paper.evaluate((box) => box.scrollWidth > box.clientWidth);
  expect(await scrolls()).toBe(false);
  await page.getByRole("button", { name: "Show the picture at full size" }).click();
  await expect
    .poll(async () => Math.abs((await large.boundingBox())!.width - width))
    .toBeLessThan(20);
  expect(await scrolls()).toBe(true);
  await page.getByRole("button", { name: "Fit the picture to the window" }).click();
  await expect.poll(scrolls).toBe(false);

  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Flowchart in lanes" })).toBeVisible();
  await page.getByRole("button", { name: "Previous", exact: true }).click();
  await expect(page.getByRole("heading", { name: NAME })).toBeVisible();
  await page.getByRole("button", { name: "All templates" }).click();
  await expect(card(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();

  expect(made.titles, "no drawing was made").toEqual([]);
  expect(asked.filter((file) => file.endsWith(".json"))).toEqual([]);
  expect(await sceneElements(page)).toEqual([]);
});

test("a search finds by any word, and says so when there is nothing", async ({ page }) => {
  await openBoard(page);
  await openTemplates(page);
  const box = page.getByRole("searchbox", { name: "Search templates" });
  const cards = dialog(page).locator("[data-template]");
  const all = await cards.count();
  const categories = page.getByRole("group", { name: "Categories" });
  // A category with nothing in it is not there.
  await expect(categories.getByRole("button", { name: "Games" })).toHaveCount(0);

  await categories.getByRole("button", { name: "Slides and film" }).click();
  await expect(cards).toHaveCount(2);
  // What is typed is looked for everywhere, whatever category was pressed before it.
  await box.fill("ORGANIGRAMME");
  await expect(cards).toHaveCount(1);
  await expect(card(page)).toBeVisible();

  await box.fill("xyz");
  await expect(dialog(page).getByText("Nothing called 'xyz'")).toBeVisible();
  await expect(cards, "three to look at instead").toHaveCount(3);
  await page.getByRole("button", { name: "Clear the search" }).click();
  await expect(box).toBeFocused();
  await expect(box).toHaveValue("");
  await categories.getByRole("button", { name: "All" }).click();
  await expect(cards).toHaveCount(all);
});

test("opened as a new drawing, it is named, filled and gone to, once", async ({ page }) => {
  await openBoard(page, "e2e", { scene: [rectangleElement("mine")] });
  let answered = (): void => {};
  const made = await newDrawings(page, new Promise((resolve) => (answered = resolve)));
  await openTemplates(page);
  await card(page).click();
  await openNew(page).dblclick();
  // And again while the first is still being made: the button says it is not to be pressed.
  await expect.poll(() => made.titles).toEqual([NAME]);
  await openNew(page).click({ force: true });
  answered();

  await expect(page).toHaveURL(/\/boards\/new-board(?:$|[?#])/);
  expect(made.titles, "one drawing for three quick presses").toEqual([NAME]);
  const ids = (elements: SceneElement[]) => elements.map(({ id }) => id).sort();
  const file = ids(await flowFound());
  expect(ids(made.filled)).toEqual(file);
  await expect.poll(async () => ids(await sceneElements(page))).toEqual(file);
});

for (const [width, height] of [
  [1280, 800],
  [390, 844],
] as const) {
  test.describe(`a new drawing on ${width} by ${height}`, () => {
    test.use({ viewport: { width, height } });

    test("is seen whole, clear of the bars", async ({ page }) => {
      await openBoard(page, "e2e");
      await newDrawings(page);
      await openTemplates(page);
      await card(page).click();
      await openNew(page).click();
      await expect(page).toHaveURL(/\/boards\/new-board(?:$|[?#])/);
      const { length } = await flowFound();
      await expect.poll(async () => (await sceneElements(page)).length).toBe(length);

      /** How far it sticks out of the room the bars leave, in pixels, on the worst side. */
      const out = () =>
        page.evaluate(() => {
          const engine = window.__drawEngine!;
          const { x, y, scale } = engine.camera;
          const { elements } = JSON.parse(engine.exportJson()) as {
            elements: { x: number; y: number; width: number; height: number; points?: unknown }[];
          };
          const shapes = elements.filter(({ points }) => !points);
          const canvas = document.querySelector("canvas")!.getBoundingClientRect();
          const bars = (which: string) =>
            [...document.querySelectorAll(which)].map((bar) => bar.getBoundingClientRect());
          const over = bars('[data-viewport-ui="top"]');
          const under = bars(
            '[data-viewport-ui="bottom"], [aria-label="Zoom and history controls"]',
          );
          const top = Math.max(canvas.top, ...over.map((bar) => bar.bottom));
          const bottom = Math.min(canvas.bottom, ...under.map((bar) => bar.top));
          return Math.max(
            canvas.left - Math.min(...shapes.map((shape) => canvas.left + x + shape.x * scale)),
            top - Math.min(...shapes.map((shape) => canvas.top + y + shape.y * scale)),
            Math.max(...shapes.map((shape) => canvas.left + x + (shape.x + shape.width) * scale)) -
              canvas.right,
            Math.max(...shapes.map((shape) => canvas.top + y + (shape.y + shape.height) * scale)) -
              bottom,
          );
        });
      await expect.poll(out).toBeLessThanOrEqual(0);
    });
  });
}

test("a press is dropped when she has gone before the drawing was made", async ({ page }) => {
  await openBoard(page, "e2e");
  let answered = (): void => {};
  const made = await newDrawings(page, new Promise((resolve) => (answered = resolve)));
  await openTemplates(page);
  await card(page).click();
  await openNew(page).click();
  await expect.poll(() => made.titles).toEqual([NAME]);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();
  answered();
  await expect.poll(() => made.filled.length, "it is made all the same").toBeGreaterThan(0);
  await page.waitForTimeout(500);
  await expect(page, "and she stays where she is").toHaveURL(/\/boards\/e2e(?:$|[?#])/);
});

test("added to a drawing: in the middle, all of it, one Undo, and what was copied is still copied", async ({
  page,
  context,
  browserName,
}) => {
  // Chromium refuses the clipboard unasked. The others know no such permission: the press of
  // Ctrl+C is enough for them.
  if (browserName === "chromium") {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  }
  // The computer's own clipboard is left empty, so that Paste is what the engine keeps.
  await page.addInitScript(() => {
    const write = navigator.clipboard.writeText.bind(navigator.clipboard);
    navigator.clipboard.writeText = () => write("");
  });
  const mine = { ...rectangleElement("mine"), x: 0, y: 0 };
  const board = await openBoard(page, "e2e", { scene: [mine] });
  await focusBoard(board);
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Control+c");
  const middle = await page.evaluate(() => {
    const canvas = document.querySelector("canvas")!.getBoundingClientRect();
    return window.__drawEngine!.screenToWorld(canvas.width / 2, canvas.height / 2);
  });

  await openTemplates(page);
  await card(page).click();
  await add(page).click();
  await expect(dialog(page)).toBeHidden();
  await expect(page).toHaveURL(/\/boards\/e2e(?:$|[?#])/);

  const file = await flowFound();
  await expect.poll(async () => (await sceneElements(page)).length).toBe(file.length + 1);
  const added = (await sceneElements(page)).filter(({ id }) => id !== "mine");
  const spots = added.flatMap(
    ({ x, y, width, height, points }) =>
    points
      ? points.map((point) => [x + point[0], y + point[1]] as const)
      : ([[x, y], [x + width, y + height]] as const), // prettier-ignore
  );
  const centre = (values: number[]) => (Math.min(...values) + Math.max(...values)) / 2;
  expect(Math.abs(centre(spots.map(([x]) => x)) - middle.x)).toBeLessThan(5);
  expect(Math.abs(centre(spots.map(([, y]) => y)) - middle.y)).toBeLessThan(5);
  await expect.poll(async () => (await camera(page)).scale).toBeLessThan(1);

  await focusBoard(board);
  await page.keyboard.press("Control+z");
  await expect
    .poll(async () => (await sceneElements(page)).map(({ id }) => id), { message: "one Undo" })
    .toEqual(["mine"]);
  await page.keyboard.press("Control+v");
  await expect.poll(async () => (await sceneElements(page)).length).toBe(2);
  expect((await sceneElements(page)).map(({ type }) => type)).toEqual(["rectangle", "rectangle"]);
});

for (const [width, height, touch] of [
  [1440, 900, false],
  [768, 1024, true],
  [1024, 768, true],
  [390, 844, true],
] as const) {
  test.describe(`added to a drawing on ${width} by ${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });

    test("no bar lies over any of it, nor the panel that opens for it", async ({ page }) => {
      await openBoard(page, "e2e");
      for (const name of [
        NAME,
        "Software architecture",
        "Class diagram",
        "Screen for a tablet",
        "Mind map",
        "Flowchart in lanes",
      ]) {
        await test.step(name, async () => {
          await openTemplates(page);
          await card(page, name).click();
          await add(page).click();
          await expect(dialog(page)).toBeHidden();
          await waitForCameraStable(page);

          // What is added is selected, which opens the panel: everywhere but on a phone.
          const panel = page.getByRole("complementary", { name: /^Style (inspector|panel)$/ });
          await expect(panel).toHaveCount(width < 600 ? 0 : 1);
          const covered = await page.evaluate(() => {
            const engine = window.__drawEngine!;
            const { x, y, scale } = engine.camera;
            const canvas = document.querySelector("canvas")!.getBoundingClientRect();
            const { elements } = JSON.parse(engine.exportJson()) as {
              elements: SceneElement[];
            };
            const bars = [
              ...document.querySelectorAll(
                '[data-viewport-ui], .draw-header button, [aria-label="Hydrawn on GitHub"]',
              ),
            ].map((bar) => [
              bar.getAttribute("aria-label") ?? bar.className,
              bar.getBoundingClientRect(),
            ] as const); // prettier-ignore
            return elements.flatMap((element) => {
              const spots = element.points ?? [[0, 0], [element.width, element.height]]; // prettier-ignore
              const at = (axis: 0 | 1, side: "min" | "max") =>
                (axis === 0 ? canvas.left + x : canvas.top + y) +
                (element[axis === 0 ? "x" : "y"] +
                  Math[side](...spots.map((spot) => spot[axis]!))) *
                  scale;
              return bars
                .filter(
                  ([, bar]) =>
                    at(0, "max") > bar.left &&
                    at(0, "min") < bar.right &&
                    at(1, "max") > bar.top &&
                    at(1, "min") < bar.bottom,
                )
                .map(([bar]) => `${element.id} is under ${bar}`);
            });
          });
          expect.soft(covered, name).toEqual([]);
          // One page for all: WebKit throws for what a page left behind was still saving.
          await page.evaluate(() => window.__drawEngine!.undo());
          await expect.poll(async () => (await sceneElements(page)).length).toBe(0);
          await expect(panel).toHaveCount(0);
        });
      }
    });
  });
}

test("a guest refused a new drawing has it added to this one, and is told", async ({ page }) => {
  const board = await openBoard(page, "e2e");
  await page.route("**/v1/boards", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    await route.fulfill({
      status: 403,
      contentType: "application/json",
      body: JSON.stringify({
        error: { code: "host_only", message: "guests cannot create boards" },
      }),
    });
  });
  expect(await sceneElements(page)).toEqual([]);

  await openTemplates(page);
  await card(page).click();
  await openNew(page).click();
  await expect(
    dialog(page).getByText("Added to this drawing: you cannot create one here"),
  ).toBeVisible();

  const elements = await flowFound();
  await expect.poll(async () => (await sceneElements(page)).length).toBe(elements.length);
  await expect(page).toHaveURL(/\/boards\/e2e(?:$|[?#])/);

  await page.getByRole("button", { name: "Close dialog" }).click();
  await focusBoard(board);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await sceneElements(page)).length).toBe(0);
});

test.describe("a template's black ink on the dark sheet", () => {
  const SAID = /drawn in black, which is hard to read on a dark sheet/;
  const notice = (page: Page) => page.locator(".image-notice");
  const inTheme = (page: Page, theme: "light" | "dark") =>
    page.addInitScript(
      // The first page only: what the button chose is to be found on the next.
      (mode) => {
        if (!localStorage.getItem("drawnosaurus:theme")) {
          localStorage.setItem("drawnosaurus:theme", mode);
        }
      },
      theme,
    );
  const theme = (page: Page) =>
    page.evaluate(() => ({
      dark: document.documentElement.classList.contains("dark"),
      kept: localStorage.getItem("drawnosaurus:theme"),
    }));
  const ways = {
    "opened as a new drawing": async (page: Page) => {
      await openNew(page).click();
      await expect(page).toHaveURL(/\/boards\/new-board(?:$|[?#])/);
    },
    "added to this drawing": async (page: Page) => {
      await add(page).click();
      await expect(dialog(page)).toBeHidden();
    },
  };
  const there = async (page: Page) => {
    const { length } = await flowFound();
    await expect.poll(async () => (await sceneElements(page)).length).toBe(length);
  };

  for (const [way, act] of Object.entries(ways)) {
    test(`is said when it is ${way}, with the light theme a press away`, async ({ page }) => {
      await inTheme(page, "dark");
      await openBoard(page, "e2e");
      await newDrawings(page);
      await openTemplates(page);
      await card(page).click();
      await expect(notice(page), "not for looking").toHaveCount(0);
      await act(page);
      await there(page);
      await expect(notice(page)).toHaveText(SAID);
      expect(await theme(page)).toEqual({ dark: true, kept: "dark" });

      const light = notice(page).getByRole("button", { name: "Switch to the light theme" });
      // By the mouse in one and by keyboard in the other: only a key takes the focus from the
      // board, and the button is gone with it.
      await (way === "added to this drawing" ? light.press("Enter") : light.click());
      await expect(notice(page)).toHaveCount(0);
      expect(await theme(page)).toEqual({ dark: false, kept: "light" });
      await expect(page.getByRole("application"), "it has the keys (`keysHome.ts`)").toBeFocused();
      await page.keyboard.press("r");
      await expect.poll(() => activeTool(page)).toBe("rectangle");
    });

    test(`is not said under the light theme when it is ${way}`, async ({ page }) => {
      await inTheme(page, "light");
      await openBoard(page, "e2e");
      await newDrawings(page);
      await openTemplates(page);
      await card(page).click();
      await act(page);
      await there(page);
      await page.waitForTimeout(500);
      await expect(notice(page)).toHaveCount(0);
    });
  }

  test("goes when the light theme is chosen in the menu while it is up", async ({ page }) => {
    await inTheme(page, "dark");
    await openBoard(page, "e2e");
    await openTemplates(page);
    await card(page).click();
    await add(page).click();
    await expect(notice(page)).toHaveText(SAID);
    await page.getByRole("button", { name: "Open main menu" }).click();
    await page.getByRole("radiogroup", { name: "Theme" }).getByRole("radio").first().click();
    await expect.poll(async () => (await theme(page)).dark).toBe(false);
    // Well before its own twelve seconds are over.
    await expect(notice(page), "the sheet is light now").toHaveCount(0, { timeout: 2_000 });
  });

  // Held sideways, a phone has no room for a card and the notice; the other has, and the same rule.
  for (const [width, height] of [
    [844, 390],
    [1280, 800],
  ] as const) {
    test.describe(`${width} by ${height}`, () => {
      test.use({ viewport: { width, height } });
      test("goes when she writes on the back of one of its scenes, where it would lie", async ({
        page,
      }) => {
        await inTheme(page, "dark");
        await openBoard(page, "e2e");
        await openTemplates(page);
        await card(page, "Pitch an idea").click();
        await add(page).click();
        await expect(notice(page)).toHaveText(SAID);
        const id = await page.evaluate(() => {
          const engine = window.__drawEngine!;
          const { id } = engine.sceneBoxes().find(({ name }) => name === "2. The problem")!;
          engine.select([id]);
          return id;
        });
        await page.keyboard.press("Alt+r");
        await expect(back(page, "2. The problem")).toBeVisible();
        await expect(notice(page), "turned over, it is still there to read").toBeVisible();
        await pressMiddle(page, id);
        await expect(back(page, "2. The problem").locator("textarea:focus")).toBeVisible();
        // Well before its own twelve seconds are over.
        await expect(notice(page), "she is writing").toHaveCount(0, { timeout: 2_000 });
        await page.keyboard.type("An hour a day");
        await expect(back(page, "2. The problem").locator("textarea:focus")).toHaveValue(
          "An hour a day",
        );
      });
    });
  }

  test("waits for the window to shut when a guest had it added, and Escape puts it away", async ({
    page,
  }) => {
    await inTheme(page, "dark");
    await openBoard(page, "e2e");
    await page.route("**/v1/boards", async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      await route.fulfill({
        status: 403,
        contentType: "application/json",
        body: JSON.stringify({ error: { code: "host_only", message: "guests cannot" } }),
      });
    });
    await openTemplates(page);
    await card(page).click();
    await openNew(page).click();
    await there(page);
    await page.waitForTimeout(300);
    await expect(notice(page), "it would be behind the window").toHaveCount(0);
    await page.getByRole("button", { name: "Close dialog" }).click();
    await expect(notice(page)).toHaveText(SAID);
    await page.keyboard.press("Escape");
    await expect(notice(page)).toHaveCount(0);
    expect((await theme(page)).dark).toBe(true);
  });
});

test("a scene that is gone from the site is said, with Reload, and nothing is made", async ({
  page,
}) => {
  await openBoard(page, "e2e");
  const made = await newDrawings(page);
  // What the site answers for a file it does not have: its page, and a 200.
  await page.route(SCENE, (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html>" }),
  );
  await openTemplates(page);
  await card(page).click();
  for (const choice of [openNew(page), add(page)]) {
    await choice.click();
    const alert = dialog(page).getByRole("alert");
    await expect(alert).toContainText("new version");
    await expect(alert.getByRole("button", { name: "Reload" })).toBeEnabled();
    await expect(page.getByRole("heading", { name: NAME })).toBeVisible();
  }
  // That the file is read before a drawing is made is `templates/open.test.ts`'s to hold: the
  // gallery has asked for the scene before either choice is acted on.
  expect(made.titles, "no drawing was made").toEqual([]);
  expect(await sceneElements(page)).toEqual([]);

  // Back on the site, it opens at the next press.
  await page.unroute(SCENE);
  await openNew(page).click();
  await expect(page).toHaveURL(/\/boards\/new-board(?:$|[?#])/);
});

test("a press is dropped when she has gone back before the scene came", async ({ page }) => {
  await openBoard(page, "e2e");
  const made = await newDrawings(page);
  let send = (): void => undefined;
  const held = new Promise<void>((done) => (send = done));
  await page.route(SCENE, async (route) => {
    await held;
    await route.fallback();
  });
  await openTemplates(page);
  await card(page).click();
  await openNew(page).click();
  await expect(dialog(page).getByText("One moment…")).toBeVisible();
  await page.keyboard.press("Escape");
  const came = page.waitForResponse(SCENE);
  send();
  await came;
  await page.waitForTimeout(300);
  await expect(card(page)).toBeVisible();
  expect(made.titles).toEqual([]);
  expect(await sceneElements(page)).toEqual([]);
});

test("by keyboard alone, and no key of it reaches the board", async ({ page }) => {
  const board = await openBoard(page);
  await focusBoard(board);
  expect(await activeTool(page)).toBe("select");

  // As the oracle's dialogs do (`Dialog.tsx@1118751f:63-68`): the window takes the focus.
  await openTemplates(page);
  await expect(page.locator('[role="dialog"] .modal-card')).toBeFocused();
  await page.keyboard.press("r");
  expect(await activeTool(page)).toBe("select");

  const tabTo = async (target: ReturnType<typeof card>): Promise<void> => {
    for (let press = 0; press < 30; press += 1) {
      if (await target.evaluate((node) => node === document.activeElement)) return;
      await page.keyboard.press("Tab");
    }
    await expect(target).toBeFocused();
  };
  await tabTo(page.getByRole("searchbox"));
  await page.keyboard.type("process");
  await expect(dialog(page).locator("[data-template]")).toHaveCount(2);
  expect(await activeTool(page)).toBe("select");

  await tabTo(card(page));
  await page.keyboard.press("Enter");
  const heading = page.getByRole("heading", { name: NAME });
  await expect(page.getByRole("region", { name: NAME }), "read out by its name").toBeFocused();
  const picture = page.locator("button.picture");
  await tabTo(picture);
  await expect(page.locator("img.large")).toBeVisible();
  await page.keyboard.press("Enter");
  const across = () => page.locator(".paper").evaluate((box) => box.scrollLeft);
  await page.keyboard.press("ArrowRight");
  await expect.poll(across, "the arrows scroll the picture").toBeGreaterThan(0);
  await expect(heading, "and do not turn to the next").toBeVisible();
  await page.keyboard.press("Enter");
  // Round the window and never behind it, both ways.
  const close = page.getByRole("button", { name: "Close dialog" });
  await tabTo(add(page));
  await page.keyboard.press("Tab");
  await expect(close).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(add(page)).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(card(page), "back on the same card").toBeFocused();
  await expect(page.getByRole("searchbox")).toHaveValue("process");
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();
  // The keys are the board's again.
  await page.keyboard.press("r");
  await expect.poll(() => activeTool(page)).toBe("rectangle");
});

test("the arrow keys go to the next one, and Escape to the card of the one she is on", async ({
  page,
}) => {
  await openBoard(page);
  await openTemplates(page);
  await card(page).click();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("heading", { name: "Flowchart in lanes" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card(page, "Flowchart in lanes")).toBeFocused();
});

test("the arrow keys go from card to card as they lie, and Tab goes on from there", async ({
  page,
}) => {
  await openBoard(page);
  await openTemplates(page);
  const cards = dialog(page).locator("[data-template]");
  const last = (await cards.count()) - 1;
  const top = (at: number) => cards.nth(at).evaluate((node) => (node as HTMLElement).offsetTop);
  let across = 1;
  while ((await top(across)) === (await top(0))) across += 1;
  expect(across, "more than one to a line, and more than one line").toBeGreaterThan(1);
  expect(across).toBeLessThan(last);

  await cards.first().focus();
  for (const [key, at] of [
    ["ArrowRight", 1],
    ["ArrowDown", 1 + across],
    ["ArrowLeft", across],
    ["ArrowUp", 0],
    ["ArrowUp", 0],
    ["End", last],
    ["Home", 0],
  ] as const) {
    await page.keyboard.press(key);
    await expect(cards.nth(at), `${key} goes to card ${at}`).toBeFocused();
  }
  // With a key held beside it, it is not the cards'.
  await page.keyboard.press("Shift+ArrowRight");
  await expect(cards.first()).toBeFocused();
  await page.keyboard.press("End");
  await expect(cards.last()).toBeInViewport();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Close dialog" })).toBeFocused();

  // In the search box they are the box's.
  await page.getByRole("searchbox").focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("searchbox")).toBeFocused();
});

test.describe("at every width and in both themes, nothing is cut", () => {
  /** What is wider than its place, or sticks out of the window. */
  const cut = (page: Page): Promise<string[]> =>
    dialog(page).evaluate((root) => {
      const faults: string[] = [];
      const page = document.documentElement;
      if (page.scrollWidth > page.clientWidth) faults.push("the page scrolls sideways");
      for (const node of root.querySelectorAll<HTMLElement>(
        ".gallery, h3, h4, h5, p:not(.unseen), li, input, button, .card *, .words > *, .paper",
      )) {
        const { left, right } = node.getBoundingClientRect();
        const name = `${node.tagName} "${(node.textContent ?? "").trim().slice(0, 30)}"`;
        if (left < -0.5 || right > window.innerWidth + 0.5) faults.push(`${name} is off screen`);
        // What is typed in the box scrolls in it.
        if (node.tagName === "INPUT") continue;
        if (node.scrollWidth > node.clientWidth + 1 && getComputedStyle(node).display !== "inline")
          faults.push(`${name} is cut`);
      }
      return faults;
    });

  for (const [width, height, touch] of [
    [320, 640, true],
    [390, 844, true],
    [844, 390, true],
    [768, 1024, true],
    [1280, 800, false],
  ] as const) {
    test.describe(`${width} by ${height}`, () => {
      test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });

      for (const theme of ["light", "dark"]) {
        test(theme, async ({ page }) => {
          await page.addInitScript(
            (mode) => localStorage.setItem("drawnosaurus:theme", mode),
            theme,
          );
          await openBoard(page);
          await openTemplates(page);
          expect(await cut(page)).toEqual([]);
          if (width < 600 || height <= 500) {
            const whole = { x: 0, y: 0, width, height };
            expect(await page.locator(".modal-card").boundingBox()).toEqual(whole);
          }
          await page.getByRole("searchbox").fill("nothing-at-all-is-called-this-long-word");
          expect(await cut(page)).toEqual([]);
          await page.getByRole("searchbox").fill("");
          await card(page).click();
          await expect(page.locator("img.large")).toBeVisible();
          expect(await cut(page)).toEqual([]);
          // Both choices are in reach without a scroll, and large enough for a finger.
          for (const choice of [openNew(page), add(page)]) {
            const box = (await choice.boundingBox())!;
            expect(box.y + box.height).toBeLessThanOrEqual(height);
            if (touch) expect(box.height).toBeGreaterThanOrEqual(44);
          }
        });
      }
    });
  }
});

test.describe("on a small phone", () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });

  test("a template is looked at from its top, wherever the cards or the last one were", async ({
    page,
  }) => {
    await openBoard(page);
    await openTemplates(page);
    const gallery = page.locator(".gallery");
    const scrolled = () => gallery.evaluate((box) => box.scrollTop);
    // Each of them: where the view opened depended on how far down its card was.
    for (const name of await dialog(page).locator(".card .name").allTextContents()) {
      await card(page, name).tap();
      const back = page.getByRole("button", { name: "All templates" });
      await expect(back).toBeVisible();
      expect.soft(await scrolled(), name).toBe(0);
      await back.click();
      await expect(card(page, name), "back on its card").toBeInViewport();
    }
    await card(page).tap();

    await gallery.evaluate((box) => box.scrollTo(0, box.scrollHeight));
    expect(await scrolled()).toBeGreaterThan(0);
    const before = await page.locator("#template-name").textContent();
    await page.keyboard.press("ArrowLeft");
    await expect(page.locator("#template-name")).not.toHaveText(before!);
    await expect.poll(scrolled, "the next one too").toBe(0);
  });
});

test.describe("an empty board's button", () => {
  const start = (page: Page) => page.getByRole("button", { name: "Start from a template" });

  test("opens the gallery, goes with a tool and for good with the first stroke", async ({
    page,
  }) => {
    const { box } = await openBoard(page, "e2e");
    await expect(start(page)).toBeVisible();
    // Only the button takes the pointer: beside it is the board, to draw on.
    const at = (await start(page).boundingBox())!;
    expect(at.y, "below where a drawing is begun").toBeGreaterThanOrEqual(
      box.y + OPEN_CANVAS.bottom,
    );
    for (const x of [at.x - 6, at.x + at.width + 6]) {
      const under = await page.evaluate(
        ([left, top]) => document.elementFromPoint(left!, top!)?.tagName,
        [x, at.y + at.height / 2],
      );
      expect(under).toBe("CANVAS");
    }

    await start(page).click();
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toBeHidden();
    await expect(start(page), "nothing was chosen").toBeVisible();

    await page.keyboard.press("r");
    await expect.poll(() => activeTool(page), "the keys are the board's again").toBe("rectangle");
    await expect(start(page)).toHaveCount(0);
    await page.keyboard.press("v");
    await expect(start(page)).toBeVisible();

    await pickTool(page, "Rectangle");
    await page.mouse.move(box.x + OPEN_CANVAS.left + 60, box.y + OPEN_CANVAS.top + 60);
    await page.mouse.down();
    await page.mouse.move(box.x + OPEN_CANVAS.left + 200, box.y + OPEN_CANVAS.top + 160);
    await page.mouse.up();
    await expect.poll(async () => (await sceneElements(page)).length).toBe(1);
    await page.keyboard.press("v");
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(async () => (await sceneElements(page)).length).toBe(0);
    await expect(start(page)).toHaveCount(0);
  });

  test("is pressed by key, and what is added takes it away", async ({ page }) => {
    await openBoard(page, "e2e");
    await start(page).focus();
    await page.keyboard.press("Enter");
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(start(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await card(page).click();
    await add(page).click();
    await expect.poll(async () => (await sceneElements(page)).length).toBeGreaterThan(5);
    await expect(start(page)).toHaveCount(0);
    await page.keyboard.press("r");
    await expect.poll(() => activeTool(page), "the keys are the board's").toBe("rectangle");
  });

  test("in a low window is clear of the words, or not there", async ({ page }) => {
    await openBoard(page, "e2e");
    const faults: string[] = [];
    for (const width of [320, 390, 768, 1280]) {
      for (const height of [480, 540, 561, 580, 600, 620, 660]) {
        await page.setViewportSize({ width, height });
        const over = await page.evaluate(async () => {
          // The chrome learns its size from an observer, and is drawn anew in the frame after.
          for (let frame = 0; frame < 3; frame += 1) await new Promise(requestAnimationFrame);
          const button = [...document.querySelectorAll("button")].find(
            (one) => one.textContent === "Start from a template",
          );
          const at = button?.getBoundingClientRect();
          if (!at?.width) return [];
          return [...document.querySelectorAll(".welcome .tips li, .welcome .wordmark")]
            .filter((other) => {
              const { left, right, top, bottom } = other.getBoundingClientRect();
              return at.left < right && at.right > left && at.top < bottom && at.bottom > top;
            })
            .map((other) => other.textContent);
        });
        if (over.length > 0) faults.push(`${width} by ${height}: over ${over.join(", ")}`);
      }
    }
    expect(faults).toEqual([]);
    await expect(start(page), "1280 by 660 has room").toBeVisible();
  });

  test("is not on a board that has a drawing", async ({ page }) => {
    await openBoard(page, "e2e", { scene: [rectangleElement("mine")] });
    await expect.poll(async () => (await sceneElements(page)).length).toBe(1);
    await expect(start(page)).toHaveCount(0);
  });

  for (const [width, height] of [
    [320, 640],
    [390, 844],
    [768, 1024],
    [1024, 768],
    [1280, 800],
    [1440, 900],
  ] as const) {
    test.describe(`on ${width} by ${height}`, () => {
      const touch = width < 1100;
      test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });

      test("stands clear of the bars and of the words in the middle", async ({ page }) => {
        await openBoard(page, "e2e");
        await expect(start(page)).toBeVisible();
        const box = (await start(page).boundingBox())!;
        if (touch) expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
        const over = await start(page).evaluate((button) => {
          const at = button.getBoundingClientRect();
          return [
            ...document.querySelectorAll(
              '[data-viewport-ui], .welcome .tips li, .welcome .wordmark, [aria-label="Hydrawn on GitHub"]',
            ),
          ]
            .filter((other) => {
              const { left, right, top, bottom } = other.getBoundingClientRect();
              return at.left < right && at.right > left && at.top < bottom && at.bottom > top;
            })
            .map((other) => other.getAttribute("aria-label") ?? other.textContent?.trim());
        });
        expect(over).toEqual([]);
      });
    });
  }
});

test("a branch of the mind map takes a longer word on one line, and keeps its lines", async ({
  page,
}) => {
  const scene = await sceneOf("mindmap-trip");
  await openBoard(page, "e2e", { scene });
  const branches = scene.filter((one) => one.type === "text" && one.fontSize === 36);
  expect(branches).toHaveLength(6);
  await page.evaluate(() => window.__drawEngine!.zoomToFit());
  await waitForCameraStable(page);
  const now = async (id: string) => (await sceneElements(page)).find((one) => one.id === id)!;
  const held = async (id: string) =>
    (await sceneElements(page)).filter((one) => one.startBinding === id || one.endBinding === id)
      .length;
  for (const { id, text } of branches) {
    await test.step(text!, async () => {
      const lines = await held(id);
      expect(lines, "one from the bus, and its twigs").toBeGreaterThan(2);
      const { x, y, width, height } = await now(id);
      const at = await page.evaluate(
        ([wx, wy]) => {
          const { x: left, y: top, scale } = window.__drawEngine!.camera;
          const canvas = document.querySelector("canvas")!.getBoundingClientRect();
          return { x: canvas.left + left + wx! * scale, y: canvas.top + top + wy! * scale };
        },
        [x + width / 2, y + height / 2],
      );
      await page.mouse.dblclick(at.x, at.y);
      const editor = page.locator("textarea[aria-label='Text editor']");
      await expect(editor).toBeVisible();
      await editor.fill("Transportation");
      await page.keyboard.press("Escape");
      await expect.poll(async () => (await now(id)).text).toBe("Transportation");
      const after = await now(id);
      expect(after.height, "one line of 36").toBeCloseTo(45, 0);
      expect(after.x + after.width / 2, "about its own middle").toBeCloseTo(x + width / 2, 0);
      expect(await held(id)).toBe(lines);
      await page.keyboard.press("Escape");
    });
  }
});

/** The boards that are shown a frame at a time, and their frames in order. */
const SHOWN = {
  "Pitch an idea": [
    "1. Title",
    "2. The problem",
    "3. The idea",
    "4. How it works",
    "5. The plan",
    "6. The ask",
  ],
  Storyboard: ["The map", "The hill", "The storm", "The boat", "The island", "Home"],
};

test.describe("added to a drawing with slides of its own, a template's come after them in their own order", () => {
  const slide = (id: string, step: number): SceneElement & Record<string, unknown> => ({
    ...rectangleElement(id, step * 400, -2000),
    type: "frame",
    width: 320,
    height: 180,
    name: id,
    pathStep: step,
  });
  const addTo = async (page: Page, name: string) => {
    await openTemplates(page);
    await card(page, name).click();
    await add(page).click();
    await expect(dialog(page)).toBeHidden();
  };
  const mine = [slide("Mine 1", 0), slide("Mine 2", 1)];

  test("whatever places they stand at", async ({ page }) => {
    await openBoard(page, "e2e", { scene: mine });
    // Not in the order they stand from left to right, nor of their names: the file's is theirs.
    const names = ["Second", "Third", "First"];
    await serveInstead(page, (b) => {
      for (const [at, x] of [1000, 0, 2000].entries()) {
        b.frame(names[at]!, { x, y: 0, w: 640, h: 360 });
      }
    });
    await addTo(page, NAME);
    expect(await framesInOrder(page)).toEqual(["Mine 1", "Mine 2", ...names]);
  });

  for (const [name, frames] of Object.entries(SHOWN)) {
    test(name, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await openBoard(page, "e2e", { scene: mine });
      await addTo(page, name);
      const all = ["Mine 1", "Mine 2", ...frames];
      expect(await framesInOrder(page)).toEqual(all);
      await presents(page, all);
    });
  }
});

for (const [name, frames] of Object.entries(SHOWN)) {
  test(`${name}, opened as a new drawing, is presented from its first frame to its last`, async ({
    page,
  }) => {
    // No flight: the camera is where it lands.
    await page.emulateMedia({ reducedMotion: "reduce" });
    const board = await openBoard(page, "e2e");
    await newDrawings(page);
    await openTemplates(page);
    await card(page, name).click();
    await openNew(page).click();
    await expect(page).toHaveURL(/\/boards\/new-board(?:$|[?#])/);
    await expect.poll(() => framesInOrder(page)).toEqual(frames);

    await focusBoard(board);
    await presents(page, frames);
  });
}

test("the notes of a template have no date in a new drawing, and today's when they are added to one", async ({
  page,
}) => {
  await openBoard(page, "e2e");
  const made = await newDrawings(page);
  type Note = SceneElement & { created?: number | null };
  const notes = (elements: SceneElement[]) =>
    elements.filter(({ type }) => type === "stickynote") as Note[];
  const name = "Look back at the work";
  const file = notes(await sceneOf("retro-board"));
  expect(file.length, "a board of notes").toBeGreaterThan(10);

  await openTemplates(page);
  await card(page, name).click();
  await add(page).click();
  await expect.poll(async () => notes(await sceneElements(page)).length).toBe(file.length);
  const today = new Date().toDateString();
  for (const { created } of notes(await sceneElements(page))) {
    expect(new Date(created!).toDateString()).toBe(today);
  }

  await openTemplates(page);
  await card(page, name).click();
  await openNew(page).click();
  await expect(page).toHaveURL(/\/boards\/new-board(?:$|[?#])/);
  expect(notes(made.filled)).toHaveLength(file.length);
  for (const note of notes(made.filled)) expect(note).not.toHaveProperty("created");
  // The address changes before the canvas does, and the drawing she left has notes with today's
  // date. The new drawing's are known by their ids, the file's own.
  const ids = (list: Note[]) => list.map(({ id }) => id).sort();
  await expect.poll(async () => ids(notes(await sceneElements(page)))).toEqual(ids(file));
  for (const { created } of notes(await sceneElements(page))) expect(created ?? null).toBeNull();
});

test("what is on the board is where it was when nothing was chosen", async ({ page }) => {
  const { box } = await openBoard(page);
  await pickTool(page, "Rectangle");
  await page.mouse.move(box.x + OPEN_CANVAS.left + 60, box.y + OPEN_CANVAS.top + 60);
  await page.mouse.down();
  await page.mouse.move(box.x + OPEN_CANVAS.left + 200, box.y + OPEN_CANVAS.top + 160);
  await page.mouse.up();
  const before = { scene: await sceneElements(page), camera: await camera(page) };
  await openTemplates(page);
  await card(page).click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  expect({ scene: await sceneElements(page), camera: await camera(page) }).toEqual(before);
});
