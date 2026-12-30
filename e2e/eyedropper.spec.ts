import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  focusBoard,
  openBoard,
  pickTool,
  rectangleElement,
  sceneElements,
  type SceneElement,
  type SelectHandle,
} from "./board.ts";
import { CARD, colouredOnScreen, quarter, sceneFrame, trace } from "./traceCard.ts";

/**
 * A colour picked off the board (`docs/reference/console.md` › "Picking a colour off the
 * board"), on every browser: the engine reads it (`engine/sample.rs`), so none of this
 * leans on the browser's own `EyeDropper`, which only Chromium has. Run in Chromium, and
 * with `E2E_BROWSER=firefox` and `webkit`.
 *
 * The keys are the oracle's: Shift+S the line, I and Shift+G the fill, Alt the other one.
 */

const RED = "#c2410c";

const swatch = (page: Page): Locator => page.locator(".eye-drop .swatch");

function box(id: string, x: number, y: number, more: Record<string, unknown>): SceneElement {
  return { ...rectangleElement(id, x, y), roughness: 0, ...more } as SceneElement;
}

function next(page: Page): Promise<{ strokeColor: string; backgroundColor: string }> {
  return page.evaluate(() =>
    (
      window.__drawEngine as unknown as {
        getNextStyle(): { strokeColor: string; backgroundColor: string };
      }
    ).getNextStyle(),
  );
}

async function drawStroke(page: Page, at: { x: number; y: number }): Promise<SceneElement> {
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 80, at.y + 30, { steps: 6 });
  await page.mouse.up();
  return (await sceneElements(page)).filter((el) => el.type === "freedraw").at(-1)!;
}

test("the picker has the button on every browser, and the line's picker picks the line", async ({
  page,
}) => {
  const board = await openBoard(page, "pick", {
    scene: [box("patch", 500, 250, { width: 120, height: 90, backgroundColor: RED })],
  });
  await pickTool(page, "Draw");
  const panel = page.getByRole("complementary", { name: "Style inspector" });
  for (const [row, key] of [
    ["Stroke", "strokeColor"],
    ["Background", "backgroundColor"],
  ] as const) {
    await panel.getByRole("button", { name: row, exact: true }).click();
    const picker = page.getByRole("dialog", { name: `${row} colour picker` });
    await picker.getByRole("button", { name: "Pick a colour from the board" }).click();
    await expect(picker, "it is out of the way of what is picked").toBeHidden();
    await page.mouse.move(board.box.x + 560, board.box.y + 290);
    await expect(swatch(page)).toHaveText(row);
    await expect(swatch(page)).toHaveAttribute("data-color", RED);
    await page.mouse.click(board.box.x + 560, board.box.y + 290);
    await expect(swatch(page)).toHaveCount(0);
    expect((await next(page))[key]).toBe(RED);
  }
  expect((await sceneElements(page)).length, "a pick draws nothing").toBe(1);
  // And the keys are the board's: the next letter is a tool.
  await page.keyboard.press("r");
  expect(await page.evaluate(() => window.__drawEngine!.getTool())).toBe("rectangle");
});

test("Shift+S gives the pen the colour under it, and I the fill, and each says which", async ({
  page,
}) => {
  const line = {
    ...rectangleElement("line", 500, 300),
    type: "freedraw",
    width: 200,
    height: 0,
    points: [
      [0, 0],
      [60, 0],
      [120, 0],
      [200, 0],
    ],
    strokeColor: RED,
    strokeWidth: 4,
  } as unknown as SceneElement;
  const board = await openBoard(page, "keys", { scene: [line] });
  await focusBoard(board);
  await pickTool(page, "Draw");
  await page.keyboard.press("p");
  const on = { x: board.box.x + 590, y: board.box.y + 300 };

  await page.keyboard.press("Shift+S");
  // The sheet first: a move in the same frame as the key is still the canvas's, and no hand
  // makes one.
  await expect(page.locator(".eye-drop")).toBeVisible();
  await page.mouse.move(on.x, on.y);
  await expect(swatch(page)).toHaveText("Stroke");
  await page.mouse.click(on.x, on.y);
  const drawn = await drawStroke(page, { x: board.box.x + 500, y: board.box.y + 400 });
  expect(drawn.strokeColor, "word for word, off the edge of a line").toBe(RED);

  // The trap: with the pen in hand, I is the fill's. It says so, and leaves the line alone.
  await page.evaluate(() =>
    (window.__drawEngine as unknown as { setNextStyle(style: object): void }).setNextStyle({
      strokeColor: "#1971c2",
    }),
  );
  await page.keyboard.press("i");
  await page.mouse.move(on.x, on.y);
  await expect(swatch(page)).toHaveText("Background");
  await expect(swatch(page)).toHaveAttribute("data-target", "background");
  await page.mouse.click(on.x, on.y);
  expect(await next(page)).toMatchObject({ strokeColor: "#1971c2", backgroundColor: RED });

  // Alt says the other one, before anything is picked, and picks it.
  await expect(page.getByText("Alt: the stroke instead.", { exact: false })).toHaveCount(0);
  await page.keyboard.press("Shift+G");
  await expect(page.getByText("Alt: the stroke instead.", { exact: false })).toBeVisible();
  await page.mouse.move(on.x + 2, on.y);
  await expect(swatch(page)).toHaveText("Background");
  await page.keyboard.down("Alt");
  await expect(swatch(page)).toHaveText("Stroke");
  await page.mouse.click(on.x, on.y);
  await page.keyboard.up("Alt");
  expect((await next(page)).strokeColor).toBe(RED);

  // Escape leaves with nothing changed.
  const before = await next(page);
  await page.keyboard.press("Shift+S");
  await expect(page.getByText("Click a colour on the board.", { exact: false })).toBeVisible();
  await expect(page.getByText("Alt: the background instead.", { exact: false })).toBeVisible();
  // Where nothing is, it says it is the paper's: a line of it is not seen.
  await page.mouse.move(board.box.x + 900, board.box.y + 600);
  await expect(swatch(page)).toHaveText("Stroke — the paper’s own colour");
  await page.keyboard.press("Escape");
  await expect(page.locator(".eye-drop")).toHaveCount(0);
  expect(await next(page)).toEqual(before);
});

test("with something selected the pick restyles it, in one step", async ({ page }) => {
  const board = await openBoard(page, "restyle", {
    scene: [
      box("patch", 500, 250, { width: 120, height: 90, backgroundColor: RED }),
      box("other", 750, 250, { width: 120, height: 90, backgroundColor: "#ffffff" }),
    ],
  });
  await focusBoard(board);
  await page.evaluate(() => (window.__drawEngine as unknown as SelectHandle).select(["other"]));
  await page.keyboard.press("i");
  await page.mouse.click(board.box.x + 560, board.box.y + 290);
  const other = async () => (await sceneElements(page)).find((el) => el.id === "other")!;
  expect((await other()).backgroundColor).toBe(RED);
  await page.keyboard.press("ControlOrMeta+z");
  expect((await other()).backgroundColor).toBe("#ffffff");
});

test("off a faint tracing picture comes the picture's own colour", async ({ page }) => {
  const board = await openBoard(page, "off-the-card", { scene: [sceneFrame()] });
  await trace(page, 30);
  await pickTool(page, "Draw");
  await focusless(page);
  for (const name of ["red", "blue"] as const) {
    const at = quarter(name);
    await page.keyboard.press("Shift+S");
    await page.mouse.click(board.box.x + at.x, board.box.y + at.y);
    const picked = (await next(page)).strokeColor;
    for (const channel of [1, 3, 5]) {
      const [got, want] = [picked, CARD[name]].map((c) =>
        parseInt(c.slice(channel, channel + 2), 16),
      );
      expect(Math.abs(got! - want!), `${name}: ${picked} for ${CARD[name]}`).toBeLessThanOrEqual(3);
    }
  }
  const drawn = await drawStroke(page, { x: board.box.x + 500, y: board.box.y + 230 });
  expect(drawn.strokeColor).toBe((await next(page)).strokeColor);
  expect(drawn.opacity).toBe(100);

  // Hidden, it is not picked: what she sees there is paper.
  await page.keyboard.press("Alt+T");
  await page.keyboard.press("Shift+S");
  const red = quarter("yellow");
  await page.mouse.click(board.box.x + red.x, board.box.y + red.y);
  expect((await next(page)).strokeColor).toBe("#ffffff");
});

/** The keys to the board without a click on it, which with the pen would leave a mark. */
async function focusless(page: Page): Promise<void> {
  await page.evaluate(() =>
    document.querySelector("canvas")!.closest<HTMLElement>("[tabindex]")!.focus(),
  );
}

test("a see-through mark over a fill gives the mark's own colour, not the mixture", async ({
  page,
}) => {
  const board = await openBoard(page, "marks", {
    scene: [
      box("under", 500, 250, { width: 200, height: 120, backgroundColor: "#1971c2" }),
      box("mark", 540, 280, {
        width: 100,
        height: 60,
        backgroundColor: RED,
        strokeColor: "transparent",
        opacity: 40,
      }),
      box("glass", 660, 280, {
        width: 30,
        height: 60,
        backgroundColor: "#2f9e4480",
        strokeColor: "transparent",
      }),
    ],
  });
  await focusBoard(board);
  const pick = async (x: number, y: number): Promise<string> => {
    await page.keyboard.press("i");
    await page.mouse.click(board.box.x + x, board.box.y + y);
    return (await next(page)).backgroundColor;
  };
  expect(await pick(590, 310)).toBe(RED);
  expect(await pick(675, 310), "see-through by its colour: as it is stored").toBe("#2f9e4480");
  expect(await pick(520, 262)).toBe("#1971c2");
  expect(await pick(900, 600), "bare paper").toBe("#ffffff");
});

test("a colour written as a word is picked off its own line, as it is written", async ({
  page,
}) => {
  const board = await openBoard(page, "words", {
    scene: [
      box("sign", 500, 250, {
        width: 200,
        height: 120,
        strokeColor: "red",
        strokeWidth: 20,
        backgroundColor: "#ffffff",
      }),
      box("glass", 760, 250, {
        width: 100,
        height: 100,
        strokeColor: "transparent",
        backgroundColor: "hsl(210 80% 40% / 0.3)",
      }),
    ],
  });
  await focusBoard(board);
  const pick = async (x: number, y: number): Promise<string> => {
    await page.keyboard.press("i");
    await page.mouse.click(board.box.x + x, board.box.y + y);
    return (await next(page)).backgroundColor;
  };
  expect(await pick(500, 310), "the middle of its line").toBe("red");
  expect(await pick(600, 310), "and inside it").toBe("#ffffff");
  expect(await pick(810, 300)).toBe("hsl(210 80% 40% / 0.3)");
});

test("a picture from another site does not stop the next pick", async ({ page }) => {
  // One pixel, from a site that lets nobody read it: a canvas it is painted on is closed, and
  // the engine lets go of it (`wasm/export.rs` › `sample_colour`).
  await page.route("http://elsewhere.test/dot.png", (route) =>
    route.fulfill({
      contentType: "image/png",
      body: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
        "base64",
      ),
    }),
  );
  await openBoard(page, "elsewhere");
  await page.evaluate(
    (elements) => {
      (window.__drawEngine as unknown as { loadScene(json: string): boolean }).loadScene(
        JSON.stringify({ type: "osidraw", version: 1, elements }),
      );
    },
    [
      box("patch", 700, 250, { width: 120, height: 90, backgroundColor: RED }),
      {
        ...box("photo", 500, 250, { width: 120, height: 90 }),
        type: "image",
        dataUrl: "http://elsewhere.test/dot.png",
      },
    ],
  );
  const sampled = (x: number, y: number): Promise<string | null> =>
    page.evaluate(
      ([x, y]) =>
        (
          window.__drawEngine as unknown as {
            sampleColour(x: number, y: number): { colour: string } | null | undefined;
          }
        ).sampleColour(x!, y!)?.colour ?? null,
      [x, y],
    );
  await expect.poll(() => sampled(560, 290), "it cannot be read").toBeNull();
  expect(await sampled(760, 290), "and what is beside it can").toBe(RED);
});

test("on a dark theme the colour is the one that is stored", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("drawnosaurus:theme", "dark"));
  const board = await openBoard(page, "dark", {
    scene: [box("patch", 500, 250, { width: 120, height: 90, backgroundColor: RED })],
  });
  await focusBoard(board);
  await page.keyboard.press("i");
  await page.mouse.click(board.box.x + 560, board.box.y + 290);
  expect((await next(page)).backgroundColor).toBe(RED);
});

test.describe("on a phone", () => {
  test.skip(process.env.E2E_BROWSER === "firefox", "no phone in this Firefox");
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("the strip shows the colour that was picked", async ({ page }) => {
    const board = await openBoard(page, "strip", {
      scene: [box("patch", 60, 300, { width: 160, height: 120, backgroundColor: RED })],
    });
    await page.evaluate(() =>
      (window.__drawEngine as unknown as { setTool(tool: string): void }).setTool("freedraw"),
    );
    const strip = page.getByRole("toolbar", { name: "Shape actions" });
    const stroke = strip.getByRole("button", { name: "Stroke", exact: true });
    await expect(stroke).not.toHaveAttribute("title", `Stroke: ${RED}`);
    await stroke.tap();
    await page.getByRole("button", { name: "Pick a colour from the board" }).tap();
    await page.touchscreen.tap(board.box.x + 140, board.box.y + 360);
    await expect.poll(async () => (await next(page)).strokeColor).toBe(RED);
    await expect(stroke).toHaveAttribute("title", `Stroke: ${RED}`);
  });
});

test("on a board of 7,500 strokes a pick answers within a frame", async ({ page }) => {
  test.setTimeout(90_000);
  const strokes = Array.from({ length: 7_500 }, (_, i) => ({
    ...rectangleElement(`s${i}`, 440 + ((i * 37) % 700), 170 + ((i * 53) % 460)),
    type: "freedraw",
    width: 40,
    height: 24,
    points: [
      [0, 0],
      [10, 14],
      [22, 6],
      [40, 24],
    ],
    strokeColor: i % 2 ? RED : "#1971c2",
  })) as unknown as SceneElement[];
  await openBoard(page, "crowd", { scene: strokes });
  await expect.poll(() => colouredOnScreen(page)).toBeGreaterThan(10_000);
  const times = await page.evaluate(() => {
    const engine = window.__drawEngine as unknown as {
      sampleColour(x: number, y: number): { colour: string } | null;
    };
    const took: number[] = [];
    for (let i = 0; i < 60; i += 1) {
      const from = performance.now();
      engine.sampleColour(450 + ((i * 97) % 650), 200 + ((i * 61) % 400));
      took.push(performance.now() - from);
    }
    return took.sort((a, b) => a - b);
  });
  const median = times[30]!;
  test.info().annotations.push({
    type: "sample ms",
    description: `median ${median.toFixed(2)}, worst ${times.at(-1)!.toFixed(2)}`,
  });
  console.log(`sample: median ${median.toFixed(2)} ms, worst ${times.at(-1)!.toFixed(2)} ms`);
  expect(median, "of a frame's 16.7 ms").toBeLessThan(16.7);
});

test.describe("under a finger", () => {
  test.skip(process.env.E2E_BROWSER === "firefox", "no touch events in this Firefox");
  test.use({ viewport: { width: 820, height: 1180 }, hasTouch: true });

  test("the swatch stands above it, and the colour is taken when it lifts", async ({ page }) => {
    await openBoard(page, "finger", {
      scene: [
        box("patch", 300, 500, { width: 160, height: 120, backgroundColor: RED }),
        box("blue", 300, 640, { width: 160, height: 120, backgroundColor: "#1971c2" }),
      ],
    });
    await pickTool(page, "Draw");
    const column = page.getByRole("complementary", { name: "Style panel" });
    await column.getByRole("button", { name: "Stroke", exact: true }).tap();
    await page.getByRole("button", { name: "Pick a colour from the board" }).tap();
    await expect(page.getByText("Touch a colour on the board, then lift.")).toBeVisible();
    await expect(swatch(page), "nothing is under a finger that is not there").toHaveCount(0);

    // Down on the red, moved to the blue, held there for longer than a long press, lifted: a
    // real touch in Chromium, and elsewhere the events one is reported as.
    const canvas = (await page.locator("canvas").first().boundingBox())!;
    const touches = (process.env.E2E_BROWSER ?? "chromium") === "chromium";
    const cdp = touches ? await page.context().newCDPSession(page) : null;
    const finger = async (type: string, x: number, y: number): Promise<void> => {
      if (cdp) {
        const at = { x: canvas.x + x, y: canvas.y + y };
        await cdp.send("Input.dispatchTouchEvent", {
          type:
            type === "pointerdown"
              ? "touchStart"
              : type === "pointermove"
                ? "touchMove"
                : "touchEnd",
          touchPoints: type === "pointerup" ? [] : [at],
        });
        return;
      }
      await page.locator(".eye-drop").dispatchEvent(type, {
        pointerId: 7,
        pointerType: "touch",
        isPrimary: true,
        button: type === "pointermove" ? -1 : 0,
        buttons: type === "pointerup" ? 0 : 1,
        clientX: canvas.x + x,
        clientY: canvas.y + y,
        bubbles: true,
        cancelable: true,
      });
    };
    await finger("pointerdown", 380, 560);
    await expect(swatch(page)).toHaveAttribute("data-color", RED);
    await finger("pointermove", 380, 700);
    await expect(swatch(page)).toHaveAttribute("data-color", "#1971c2");
    const at = (await swatch(page).boundingBox())!;
    expect(at.y + at.height, "clear of the finger").toBeLessThan(canvas.y + 700 - 40);
    await page.waitForTimeout(700);
    await expect(page.getByRole("menu"), "a long hold is no menu here").toHaveCount(0);
    await finger("pointerup", 380, 700);
    expect((await next(page)).strokeColor).toBe("#1971c2");
    await expect(page.locator(".eye-drop")).toHaveCount(0);

    // And the way out of it is a button.
    await column.getByRole("button", { name: "Stroke", exact: true }).tap();
    await page.getByRole("button", { name: "Pick a colour from the board" }).tap();
    await page.getByRole("button", { name: "Cancel", exact: true }).tap();
    await expect(page.locator(".eye-drop")).toHaveCount(0);
  });
});
