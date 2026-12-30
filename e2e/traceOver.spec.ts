import { readFile } from "node:fs/promises";
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  activeTool,
  focusBoard,
  openBoard,
  pickTool,
  relay,
  sceneElements,
  selection,
  type SceneElement,
  type SelectHandle,
} from "./board.ts";
import { boardPanel, downloadFilm, openDownload, pickFilm } from "./film.ts";
import {
  SCENE,
  SCENE_ID,
  cardPng,
  chooseCard,
  colouredOnScreen,
  pixelsOf,
  pixelsOfVideo,
  quarter,
  sceneFrame,
  trace,
  tracing,
  watchEncoder,
} from "./traceCard.ts";

/**
 * A picture to draw over (`docs/reference/tracing.md`): set up in one action, never in the
 * way, never in anything the app hands out, taken away in one action — on a laptop, a tablet
 * and a phone.
 *
 * The native half is `ci_underlay.rs`, a test for each place that must not see one. This
 * half is what a person does, and **the files**: each is made by the app's own button and
 * then decoded, and the card's colours looked for in it (`traceCard.ts`). The last test of
 * that group runs the same looks over the same card as an ordinary picture and finds it, so
 * a look that finds nothing is not one that cannot.
 */

const BROWSER = process.env.E2E_BROWSER ?? "chromium";
/** What each browser of the image makes a film as (`filmFiles.spec.ts`). */
const FILM = BROWSER === "chromium" ? "WebM" : "MP4";
/** Firefox draws an SVG that draws itself as it is before it begins: nothing of it yet. */
const shows = (name: keyof Files): boolean => name !== "drawsItself" || BROWSER !== "firefox";

const panel = (page: Page): Locator => page.getByRole("complementary", { name: "Style inspector" });
const row = (page: Page, name: string): Locator => page.getByRole("button", { name, exact: true });

async function select(page: Page, ids: string[]): Promise<void> {
  await page.evaluate((ids) => (window.__drawEngine as unknown as SelectHandle).select(ids), ids);
}

/** A stroke across the scene, drawn by the pointer with the tool in hand. */
async function stroke(page: Page, box: { x: number; y: number }, dy = 0): Promise<void> {
  const from = { x: box.x + SCENE.x + 80, y: box.y + SCENE.y + 60 + dy };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 200, from.y + 40, { steps: 8 });
  await page.mouse.move(from.x + 420, from.y + 10, { steps: 8 });
  await page.mouse.up();
}

const strokes = async (page: Page): Promise<SceneElement[]> =>
  (await sceneElements(page)).filter((el) => el.type === "freedraw");

test("a scene, a picture, three strokes: every step from the panel, and the strokes are the pen's own", async ({
  page,
}) => {
  const board = await openBoard(page, "trace", { scene: [sceneFrame()] });
  await select(page, [SCENE_ID]);
  await chooseCard(page, panel(page).getByRole("button", { name: "Trace over a picture…" }));

  // Faint, in the scene, and the pen is in hand.
  await expect.poll(async () => (await tracing(page)).picture?.strength).toBe(30);
  await expect.poll(() => activeTool(page)).toBe("freedraw");
  expect(await selection(page)).toEqual([]);
  await expect(page.getByRole("status").filter({ hasText: "Draw over it." })).toBeVisible();
  await expect.poll(() => colouredOnScreen(page)).toBeGreaterThan(100_000);
  const card = (await sceneElements(page)).find((el) => el.type === "image")!;
  expect(card).toMatchObject({ ...SCENE, frameId: SCENE_ID, underlay: true, opacity: 30 });

  for (const dy of [0, 60, 120]) await stroke(page, board.box, dy);
  const drawn = await strokes(page);
  expect(drawn).toHaveLength(3);
  expect(drawn.map((el) => el.opacity)).toEqual([100, 100, 100]);
  expect(drawn.map((el) => el.frameId)).toEqual([SCENE_ID, SCENE_ID, SCENE_ID]);

  // A click on it with Select in hand is a click on the paper.
  await pickTool(page, "Select");
  const bare = quarter("yellow");
  await page.mouse.click(board.box.x + bare.x, board.box.y + bare.y);
  expect(await selection(page)).toEqual([]);
  await page.mouse.click(board.box.x + bare.x, board.box.y + bare.y, { button: "right" });
  await expect(page.getByRole("menuitem", { name: /^Vectorize/ })).toHaveCount(0);
  await page.keyboard.press("Escape");

  // Taken away, and what she drew stays.
  await select(page, [SCENE_ID]);
  await row(page, "Remove").click();
  await expect.poll(async () => (await tracing(page)).count).toBe(0);
  expect(await strokes(page)).toHaveLength(3);
  // Nothing selected: a selection's own frame has a colour.
  await focusBoard(board);
  await expect.poll(() => colouredOnScreen(page)).toBe(0);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await tracing(page)).count).toBe(1);
});

test("with the pen in hand it is hidden and shown, and made stronger, and the pen is not", async ({
  page,
}) => {
  const board = await openBoard(page, "trace", { scene: [sceneFrame()] });
  await trace(page);
  await pickTool(page, "Draw");
  const there = await colouredOnScreen(page);

  await panel(page).getByRole("button", { name: "Hide", exact: true }).click();
  await expect.poll(() => colouredOnScreen(page)).toBe(0);
  await expect.poll(() => activeTool(page)).toBe("freedraw");
  await panel(page).getByRole("button", { name: "Show", exact: true }).click();
  await expect.poll(() => colouredOnScreen(page)).toBe(there);

  // The key, with the keys where a press of the panel left them.
  await stroke(page, board.box);
  await page.keyboard.press("Alt+T");
  await expect.poll(() => colouredOnScreen(page)).toBe(0);
  expect(await activeTool(page)).toBe("freedraw");
  await page.keyboard.press("Alt+T");
  await expect.poll(() => colouredOnScreen(page)).toBeGreaterThan(100_000);

  const slider = panel(page).getByRole("slider", { name: "Strength of the tracing picture" });
  await expect(slider).toHaveValue("30");
  await slider.fill("80");
  await expect.poll(async () => (await tracing(page)).picture?.strength).toBe(80);
  await expect(panel(page).getByText("Strength — 80 %")).toBeVisible();
  await expect(panel(page).getByText("Opacity — 100%")).toBeVisible();
  await stroke(page, board.box, 80);
  expect((await strokes(page)).map((el) => el.opacity)).toEqual([100, 100]);
});

test("moved and resized by its own button, then out of reach again", async ({ page }) => {
  const board = await openBoard(page, "trace", { scene: [sceneFrame()] });
  const id = await trace(page);
  await pickTool(page, "Draw");
  await stroke(page, board.box);
  await pickTool(page, "Select");
  await select(page, [SCENE_ID]);
  await row(page, "Move or resize").click();
  await expect(page.getByText("Drag the picture, or its corners.")).toBeVisible();
  const at = async () => (await sceneElements(page)).find((el) => el.id === id)!;

  // Where the stroke lies over it.
  const from = { x: board.box.x + SCENE.x + 280, y: board.box.y + SCENE.y + 100 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 30, from.y + 20, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await at()).x).toBe(SCENE.x + 30);
  expect((await at()).frameId, "it is still its scene's").toBe(SCENE_ID);
  expect((await strokes(page))[0]!.x, "and the stroke is where it was").toBeCloseTo(
    SCENE.x + 80,
    0,
  );

  await row(page, "Done").click();
  await expect.poll(() => activeTool(page)).toBe("freedraw");
  await expect(page.getByText("Drag the picture, or its corners.")).toHaveCount(0);
  // The keys are the board's again, though the button that was pressed is gone.
  await page.keyboard.press("Alt+T");
  await expect.poll(async () => (await tracing(page)).shown).toBe(false);
  await page.keyboard.press("Alt+T");
  await pickTool(page, "Select");
  const bare = quarter("yellow");
  await page.mouse.move(board.box.x + bare.x, board.box.y + bare.y);
  await page.mouse.down();
  await page.mouse.move(board.box.x + bare.x + 40, board.box.y + bare.y + 40, { steps: 4 });
  await page.mouse.up();
  expect((await at()).x).toBe(SCENE.x + 30);
});

test("with the pen in hand it is moved, made ordinary and taken away, without the scene's rows", async ({
  page,
}) => {
  await openBoard(page, "trace", { scene: [sceneFrame()] });
  const id = await trace(page);
  await pickTool(page, "Draw");
  await panel(page).getByRole("button", { name: "Move or resize", exact: true }).click();
  await expect.poll(async () => (await tracing(page)).adjusting).toBe(id);
  await row(page, "Done").click();
  await expect.poll(() => activeTool(page)).toBe("freedraw");

  // Ordinary again: as it was before, in hand, and one step.
  await panel(page).getByRole("button", { name: "Make it an ordinary picture" }).click();
  await expect.poll(async () => (await tracing(page)).count).toBe(0);
  const picture = async () => (await sceneElements(page)).find((el) => el.id === id)!;
  expect((await picture()).opacity).toBe(100);
  expect(await picture()).not.toHaveProperty("underlay");
  expect(await selection(page)).toEqual([id]);
  await expect.poll(() => activeTool(page), "to be moved, not drawn on").toBe("select");
  await expect(page.getByRole("status").filter({ hasText: "ordinary picture" })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await tracing(page)).count).toBe(1);

  await pickTool(page, "Draw");
  await panel(page).getByRole("button", { name: "Remove", exact: true }).click();
  await expect.poll(async () => (await tracing(page)).count).toBe(0);
  expect((await sceneElements(page)).map((el) => el.id)).toEqual([SCENE_ID]);
});

test("one that lies in no scene has the same rows, and goes alone", async ({ page }) => {
  const loose = (id: string, x: number): SceneElement =>
    ({
      ...sceneFrame(id, x),
      type: "image",
      name: undefined,
      width: 200,
      dataUrl:
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      underlay: true,
      locked: true,
      opacity: 30,
    }) as unknown as SceneElement;
  await openBoard(page, "loose", { scene: [loose("one", 460), loose("two", 720)] });
  await pickTool(page, "Draw");
  await panel(page).getByRole("button", { name: "Remove", exact: true }).click();
  await expect.poll(async () => (await tracing(page)).count).toBe(1);
});

test("a right-click on it is about it, on the board and in hand", async ({ page }) => {
  const board = await openBoard(page, "trace", { scene: [sceneFrame()] });
  const id = await trace(page);
  await pickTool(page, "Select");
  const at = quarter("yellow");
  const menu = page.getByRole("menu", { name: "Canvas menu" });
  const open = async (x = at.x, y = at.y): Promise<void> => {
    await page.mouse.click(board.box.x + x, board.box.y + y, { button: "right" });
    await expect(menu).toBeVisible();
  };
  // Beside it, the board's menu says nothing of it.
  await open(SCENE.x + SCENE.width + 30, SCENE.y + SCENE.height + 60);
  await expect(menu.getByRole("menuitem", { name: /tracing picture|ordinary/ })).toHaveCount(0);
  await page.keyboard.press("Escape");

  await open();
  await menu.getByRole("menuitem", { name: "Move or resize the tracing picture" }).click();
  await expect.poll(async () => (await tracing(page)).adjusting).toBe(id);
  // In hand it is still no ordinary picture: no Unlock, no Send to back.
  await open();
  await expect(menu.getByRole("menuitem", { name: /ock|Send|Duplicate|Trace over/ })).toHaveCount(
    0,
  );
  await menu.getByRole("menuitem", { name: "Done", exact: true }).click();
  await expect.poll(async () => (await tracing(page)).adjusting).toBe(null);
  await expect.poll(() => activeTool(page)).toBe("freedraw");

  await open();
  await menu.getByRole("menuitem", { name: "Make it an ordinary picture" }).click();
  await expect.poll(async () => (await tracing(page)).count).toBe(0);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await tracing(page)).count).toBe(1);
  await open();
  await menu.getByRole("menuitem", { name: "Remove the tracing picture" }).click();
  await expect.poll(async () => (await tracing(page)).count).toBe(0);
});

test("a picture already on the board becomes one from its own menu, a faint locked one too", async ({
  page,
}) => {
  const card = `data:image/png;base64,${(
    await (async () => {
      await openBoard(page, "blank");
      return cardPng(page);
    })()
  ).toString("base64")}`;
  const picture = {
    ...sceneFrame("photo"),
    type: "image",
    name: undefined,
    dataUrl: card,
    opacity: 30,
    locked: true,
    frameId: SCENE_ID,
  } as unknown as SceneElement;
  const board = await openBoard(page, "old-way", { scene: [picture, sceneFrame()] });
  const at = quarter("red");
  await page.mouse.click(board.box.x + at.x, board.box.y + at.y, { button: "right" });
  await page.getByRole("menuitem", { name: "Trace over this picture" }).click();
  await expect.poll(async () => (await tracing(page)).picture?.id).toBe("photo");
  await expect.poll(() => activeTool(page)).toBe("freedraw");
});

test("the menu makes a scene for it on a bare board, and the board tab takes them all away", async ({
  page,
}) => {
  await openBoard(page, "bare");
  await page.getByRole("button", { name: "Open main menu" }).click();
  await chooseCard(page, page.getByRole("menuitem", { name: "Trace over a picture…" }));
  await expect.poll(async () => (await tracing(page)).count).toBe(1);
  const frame = (await sceneElements(page)).find((el) => el.type === "frame")!;
  expect([frame.width, frame.height]).toEqual([1920, 1080]);
  await page.keyboard.press("Alt+T");
  await expect.poll(async () => (await tracing(page)).shown, "her keys draw").toBe(false);
  await page.keyboard.press("Alt+T");
  // It is brought into sight whole, and clear of the panel that came with the pen.
  const beside = (await panel(page).boundingBox())!;
  await expect
    .poll(() =>
      page.evaluate(
        ({ frame: { x, width }, from }) => {
          const { camera } = window.__drawEngine!;
          const [left, right] = [
            x * camera.scale + camera.x,
            (x + width) * camera.scale + camera.x,
          ];
          return left >= from && right <= window.innerWidth;
        },
        { frame, from: beside.x + beside.width },
      ),
    )
    .toBe(true);

  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  const rows = boardPanel(page);
  const scenes = rows.getByRole("button", { name: "Scenes", exact: true });
  if ((await scenes.getAttribute("aria-expanded")) === "false") await scenes.click();
  await expect(rows.getByText("Tracing pictures (1)")).toBeVisible();
  await rows.getByRole("button", { name: "Hide", exact: true }).click();
  await expect.poll(() => colouredOnScreen(page)).toBe(0);
  await rows.getByRole("button", { name: "Remove all" }).click();
  await expect(rows.getByText("Tracing pictures (1)")).toHaveCount(0);
  expect((await sceneElements(page)).map((el) => el.type)).toEqual(["frame"]);
});

test("a presentation has none, and it is back when that ends", async ({ page }) => {
  await openBoard(page, "show", { scene: [sceneFrame()] });
  await trace(page, 100);
  await page.keyboard.press("Escape");
  await page.evaluate(() => document.querySelector<HTMLElement>("canvas")!.focus());
  await page.keyboard.press("ControlOrMeta+Alt+p");
  await expect.poll(() => colouredOnScreen(page)).toBe(0);
  await page.keyboard.press("Escape");
  await expect.poll(() => colouredOnScreen(page)).toBeGreaterThan(100_000);
});

test("nor has the screen of someone following it, and theirs is back when they stop", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  const live = relay();
  await openBoard(page, "watched", { live: live.join, scene: [sceneFrame()] });
  await trace(page, 100);
  const { hash } = new URL(page.url());
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    const guest = await context.newPage();
    await openBoard(guest, "watched", { live: live.join, hash, scene: [sceneFrame()] });
    await expect.poll(() => colouredOnScreen(guest), { timeout: 15_000 }).toBeGreaterThan(100_000);
    await page.evaluate(() => document.querySelector<HTMLElement>("canvas")!.focus());
    await page.keyboard.press("ControlOrMeta+Alt+p");
    await guest.getByRole("button", { name: "Follow", exact: true }).click();
    await expect(guest.getByText("Following — press Esc to stop")).toBeVisible();
    await expect.poll(() => colouredOnScreen(guest)).toBe(0);
    // The Follow button took the keys with it as it went.
    await guest.getByRole("application").focus();
    await guest.keyboard.press("Escape");
    await expect.poll(() => colouredOnScreen(guest)).toBeGreaterThan(10_000);
  } finally {
    await context.close();
  }
});

// ── In no file the app writes ───────────────────────────────────────────────────────

/** Every file the app makes of a board, by the button that makes it. */
async function saved(page: Page, press: () => Promise<void>): Promise<Buffer> {
  const downloading = page.waitForEvent("download");
  await press();
  return readFile(await (await downloading).path());
}

async function openExport(page: Page): Promise<Locator> {
  await page.keyboard.press("ControlOrMeta+Shift+e");
  const dialog = page.getByRole("dialog", { name: /export/i });
  await expect(dialog).toBeVisible();
  return dialog;
}

interface Files {
  png: Buffer;
  svg: Buffer;
  drawsItself: Buffer;
  copied: Buffer;
  thumbnail: Buffer;
}

/** The still pictures: the dialog's three, the clipboard's and the gallery's. */
async function pictureFiles(page: Page): Promise<Files> {
  const png = await saved(page, async () => {
    await (await openExport(page)).getByRole("button", { name: /PNG/ }).click();
  });
  const svg = await saved(page, async () => {
    const dialog = await openExport(page);
    await dialog.getByRole("button", { name: "SVG", exact: false }).first().click();
  });
  const others = await page.evaluate(async (scene) => {
    const engine = window.__drawEngine as unknown as {
      exportSceneSvg(id: string): string | null;
      exportThumbnail(): Promise<Blob | null>;
      copyToClipboard?: unknown;
    };
    const base64 = async (blob: Blob): Promise<string> => {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let text = "";
      for (const byte of bytes) text += String.fromCharCode(byte);
      return btoa(text);
    };
    return {
      drawsItself: await base64(new Blob([engine.exportSceneSvg(scene)!])),
      thumbnail: await base64((await engine.exportThumbnail())!),
    };
  }, SCENE_ID);
  // The clipboard's, as the app hands it to the browser (`copyAsImage.spec.ts`).
  await page.evaluate(() => {
    Object.assign(window, { __copied: null });
    const write = async (items: ClipboardItem[]): Promise<void> => {
      const blob = await items[0]!.getType("image/png");
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let text = "";
      for (const byte of bytes) text += String.fromCharCode(byte);
      Object.assign(window, { __copied: btoa(text) });
    };
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { write, writeText: async () => {} },
    });
  });
  await page.locator("canvas").first().focus();
  await page.keyboard.press("Alt+Shift+c");
  await page.waitForFunction(() => (window as unknown as { __copied: string | null }).__copied);
  const copied = await page.evaluate(() => (window as unknown as { __copied: string }).__copied);
  return {
    png,
    svg,
    drawsItself: Buffer.from(others.drawsItself, "base64"),
    copied: Buffer.from(copied, "base64"),
    thumbnail: Buffer.from(others.thumbnail, "base64"),
  };
}

const TYPES: Record<keyof Files, string> = {
  png: "image/png",
  svg: "image/svg+xml",
  drawsItself: "image/svg+xml",
  copied: "image/png",
  thumbnail: "image/png",
};

/** A scene with a thick black line in it, short enough to make a film of in a test. */
function filmedScene(): SceneElement[] {
  const line = {
    ...sceneFrame("line"),
    type: "line",
    name: undefined,
    x: SCENE.x + 60,
    y: SCENE.y + 180,
    width: 500,
    height: 0,
    points: [
      [0, 0],
      [500, 0],
    ],
    strokeColor: "#1e1e1e",
    strokeWidth: 12,
    frameId: SCENE_ID,
  } as unknown as SceneElement;
  return [line, { ...sceneFrame(), scene: { hold: 600 } } as unknown as SceneElement];
}

test("no picture the app makes has it: PNG, SVG, the SVG that draws itself, the clipboard's, the gallery's", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const board = await openBoard(page, "files", { scene: filmedScene() });
  await trace(page, 100);
  const card = (await sceneElements(page)).find((el) => el.type === "image");
  const url = (card as unknown as { dataUrl: string }).dataUrl;
  await focusBoard(board);
  const files = await pictureFiles(page);
  for (const [name, file] of Object.entries(files) as [keyof Files, Buffer][]) {
    const pixels = await pixelsOf(page, file, TYPES[name]);
    expect(pixels.coloured, `${name} has the picture in it`).toBe(0);
    if (shows(name)) {
      expect(pixels.ink, `${name} has the drawing in it`).toBeGreaterThan(50);
    }
    // Nor its bytes, seen or not: a PNG and an SVG carry the board inside them.
    const text = file.toString("latin1");
    expect(text.includes(url.slice(0, 200)), `${name} carries its bytes`).toBe(false);
  }
  // The board's own file is the board.
  expect(await page.evaluate(() => window.__drawEngine!.exportJson())).toContain(
    '"underlay": true',
  );
  // And each is, byte for byte, the file made with no such picture on the board.
  await page.evaluate(() =>
    (window.__drawEngine as unknown as { removeUnderlays(): number }).removeUnderlays(),
  );
  const without = await pictureFiles(page);
  for (const name of Object.keys(files) as (keyof Files)[]) {
    expect(files[name].equals(without[name]), `${name} is another file for it`).toBe(true);
  }
  // The scene each file carries, opened by the app: the drawing, and no picture.
  for (const file of [files.png, files.svg]) {
    const opened = await page.evaluate((base64) => {
      const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
      const engine = window.__drawEngine as unknown as {
        restoreFromImage(bytes: Uint8Array): { restored: boolean };
      };
      return engine.restoreFromImage(bytes).restored;
    }, file.toString("base64"));
    expect(opened).toBe(true);
    expect((await sceneElements(page)).map((el) => el.type).sort()).toEqual(["frame", "line"]);
  }
});

test("no film has it, nor a recording of the board", async ({ page }) => {
  test.setTimeout(180_000);
  const board = await openBoard(page, "film", { scene: filmedScene() });
  await trace(page, 100);
  await openDownload(page);
  await pickFilm(page, { Format: FILM, Size: "720" });
  const encoded = await watchEncoder(page);
  const { bytes: film } = await downloadFilm(page);
  const seen = await encoded();
  expect(seen.pictures, "pictures looked at").toBeGreaterThan(10);
  expect(seen.coloured).toBe(0);
  expect(seen.ink).toBeGreaterThan(500);
  if (BROWSER === "chromium") {
    const played = await pixelsOfVideo(page, film, "video/webm");
    expect(played.pictures).toBeGreaterThan(3);
    expect(played.coloured).toBe(0);
    expect(played.ink).toBeGreaterThan(500);
  }

  await openDownload(page);
  await pickFilm(page, { Format: "GIF" });
  const gif = await pixelsOf(page, (await downloadFilm(page)).bytes, "image/gif");
  expect(gif.coloured).toBe(0);
  expect(gif.ink).toBeGreaterThan(100);
  await expect.poll(() => colouredOnScreen(page), "and it is back").toBeGreaterThan(100_000);

  // Only Chromium's recordings can be looked at here: this WebKit records nothing.
  if (BROWSER !== "chromium") return;
  // The board as she works on it, recorded: her own Show is chosen all through. The pen,
  // since a drag of Select draws a box with a colour of its own.
  await pickTool(page, "Draw");
  // The pen's own look goes ahead of the board tab until that is asked for again.
  await boardPanel(page).getByRole("tab", { name: "Board" }).click();
  await boardPanel(page).getByRole("button", { name: "Record the board" }).click();
  const pill = page.getByRole("status", { name: /^Recording, / });
  await expect(pill).toBeVisible();
  await stroke(page, board.box, 60);
  await page.waitForTimeout(700);
  await pill.getByRole("button", { name: "Stop recording" }).click();
  // The two films are kept there too, and the newest is first once it is.
  const takes = boardPanel(page).getByRole("list", { name: "Recordings" }).getByRole("listitem");
  await expect(takes).toHaveCount(3);
  const take = takes.first();
  const bytes = await saved(page, () => take.getByRole("button", { name: /^Download / }).click());
  const isMp4 = bytes.subarray(4, 8).toString("latin1") === "ftyp";
  const taken = await pixelsOfVideo(page, bytes, isMp4 ? "video/mp4" : "video/webm");
  expect(taken.pictures).toBeGreaterThan(3);
  expect(taken.coloured, "from its first picture to its last").toBe(0);
  expect((await tracing(page)).shown).toBe(true);
  await expect.poll(() => colouredOnScreen(page)).toBeGreaterThan(100_000);
});

test("the same looks find the same card when it is an ordinary picture", async ({ page }) => {
  test.setTimeout(120_000);
  const board = await openBoard(page, "ordinary", { scene: filmedScene() });
  const id = await trace(page, 100);
  await page.evaluate((id) => {
    const engine = window.__drawEngine as unknown as { setUnderlay(id: string, on: boolean): void };
    engine.setUnderlay(id, false);
  }, id);
  await focusBoard(board);
  const files = await pictureFiles(page);
  for (const [name, file] of Object.entries(files) as [keyof Files, Buffer][]) {
    if (!shows(name)) continue;
    expect((await pixelsOf(page, file, TYPES[name])).coloured, name).toBeGreaterThan(1_000);
  }
  await openDownload(page);
  await pickFilm(page, { Format: FILM, Size: "720" });
  const encoded = await watchEncoder(page);
  const { bytes: film } = await downloadFilm(page);
  expect((await encoded()).coloured).toBeGreaterThan(1_000);
  if (BROWSER === "chromium") {
    expect((await pixelsOfVideo(page, film, "video/webm")).coloured).toBeGreaterThan(1_000);
  }
  await openDownload(page);
  await pickFilm(page, { Format: "GIF" });
  const gif = await pixelsOf(page, (await downloadFilm(page)).bytes, "image/gif");
  expect(gif.coloured).toBeGreaterThan(1_000);
});

// ── A tablet and a phone ────────────────────────────────────────────────────────────

for (const [form, size, mobile] of [
  ["a tablet", { width: 820, height: 1180 }, false],
  ["a phone", { width: 390, height: 844 }, true],
] as const) {
  test.describe(form, () => {
    // No `isMobile` in Firefox (`playwright.config.ts`).
    test.skip(process.env.E2E_BROWSER === "firefox" && mobile, "no phone in this Firefox");
    test.use({
      viewport: size,
      hasTouch: true,
      ...(mobile && process.env.E2E_BROWSER !== "firefox" ? { isMobile: true } : {}),
    });

    test("chosen from the scene's rows, hidden and shown by one tap with the pen, taken away", async ({
      page,
    }) => {
      const small = { ...sceneFrame(), x: 20, y: 300, width: 340, height: 191 } as SceneElement;
      await openBoard(page, "touch", { scene: [small] });
      await select(page, [SCENE_ID]);
      const chrome = mobile
        ? page.getByRole("toolbar", { name: "Shape actions" })
        : page.getByRole("complementary", { name: "Style panel" });
      await chrome.getByRole("button", { name: "Scene", exact: true }).tap();
      const rows = page.getByRole("dialog", { name: "Scene", exact: true });
      await rows.getByRole("button", { name: "Trace over a picture…" }).scrollIntoViewIfNeeded();
      await chooseCard(page, rows.getByRole("button", { name: "Trace over a picture…" }));
      await expect.poll(async () => (await tracing(page)).count).toBe(1);
      await expect.poll(() => activeTool(page)).toBe("freedraw");
      await expect.poll(() => colouredOnScreen(page)).toBeGreaterThan(10_000);

      // The pen in hand: Show and Hide are on the first level.
      const hide = chrome.getByRole("button", { name: "Tracing picture: Hide" });
      const at = (await hide.boundingBox())!;
      expect(at.x, "on the screen, not scrolled off it").toBeGreaterThanOrEqual(0);
      expect(at.x + at.width).toBeLessThanOrEqual(size.width);
      await hide.tap();
      await expect.poll(() => colouredOnScreen(page)).toBe(0);
      await chrome.getByRole("button", { name: "Tracing picture: Show" }).tap();
      await expect.poll(() => colouredOnScreen(page)).toBeGreaterThan(10_000);

      // Its strength, beside the pen's own opacity: on the tablet alone.
      const strength = page.getByRole("slider", { name: "Strength of the tracing picture" });
      if (mobile) {
        await chrome.getByRole("button", { name: "Opacity", exact: true }).tap();
        await expect(page.getByRole("slider", { name: "Opacity" })).toBeVisible();
        await expect(strength).toHaveCount(0);
        const opacity = page.getByRole("dialog", { name: "Opacity" });
        for (const name of ["Move or resize", "Make it an ordinary picture", "Remove"]) {
          const button = opacity.getByRole("button", { name, exact: true });
          expect((await button.boundingBox())!.height, name).toBeGreaterThanOrEqual(40);
        }
      } else {
        await chrome.getByRole("button", { name: "Shape properties", exact: true }).tap();
        await strength.fill("60");
        await expect.poll(async () => (await tracing(page)).picture?.strength).toBe(60);
      }

      await select(page, []);
      await page.evaluate(() =>
        (window.__drawEngine as unknown as { setTool(tool: string): void }).setTool("select"),
      );
      await select(page, [SCENE_ID]);
      await chrome.getByRole("button", { name: "Scene", exact: true }).tap();
      await rows.getByRole("button", { name: "Remove", exact: true }).tap();
      await expect.poll(async () => (await tracing(page)).count).toBe(0);
    });
  });
}
