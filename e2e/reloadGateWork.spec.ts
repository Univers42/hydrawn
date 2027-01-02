import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  OPEN_CANVAS,
  boardServer,
  camera,
  eraserMenu,
  openBoard,
  openEraserMenu,
  patchedElements,
  pickTool,
  rectangleElement,
  relay,
  sceneElements,
  selection,
  type SceneElement,
} from "./board.ts";
import { boardPanel, colourFilm, filmProgress, keptFilms, openDownload, pickFilm } from "./film.ts";
import { behindNotice, comeBack, NEWER, OURS, siteServes } from "./formats.ts";
import {
  FILE_MICROPHONE,
  fakeMicrophone,
  fakeMicrophoneArgs,
  leastTakeMs,
  needsRecorder,
  sceneVoices,
} from "./voice.ts";

/**
 * What was under way when the tab learned that it is older than the site
 * (`reloadGate.spec.ts` holds the stopping itself; `docs/collaboration.md` › "A tab older
 * than the app"): a voice being recorded, a film being made, a dialog half filled in. None
 * of it is lost without a word, and none of it goes on where she cannot reach it.
 */

if (FILE_MICROPHONE) test.use({ launchOptions: { args: fakeMicrophoneArgs() } });

/** The site gets ahead, and the person comes back to the tab. */
async function fallBehind(page: Page): Promise<void> {
  await siteServes(page, NEWER);
  await comeBack(page);
}

const reloadButton = (page: Page) => behindNotice(page).getByRole("button", { name: "Reload" });

async function reload(page: Page): Promise<void> {
  await siteServes(page, OURS);
  await Promise.all([page.waitForEvent("load"), reloadButton(page).click()]);
  await page.waitForFunction(() => window.__drawEngine !== undefined);
  await page.waitForLoadState("networkidle");
}

const scene = (id: string, note: string, more: Record<string, unknown> = {}): SceneElement =>
  ({
    ...rectangleElement(id, 0, 0),
    type: "frame",
    width: 960,
    height: 540,
    name: "Opening",
    scene: { note, target: 2400 },
    ...more,
  }) as SceneElement;

const boardTab = (page: Page) => page.getByRole("dialog", { name: "Board" });

test.describe("a voice being recorded for a scene", () => {
  const row = (page: Page) =>
    boardTab(page).getByRole("group", { name: "Voice of scene 1", exact: true });
  const prompter = (page: Page) => page.getByRole("status", { name: /^Recording/ });

  async function openVoiced(page: Page): Promise<void> {
    await needsRecorder(page);
    if (!FILE_MICROPHONE) await fakeMicrophone(page);
    await openBoard(page, "voice", { scene: [scene("one", "Bonjour.")] });
  }

  async function openVoices(page: Page): Promise<void> {
    await page.getByRole("button", { name: "Board panel" }).click();
    await page
      .getByRole("navigation", { name: "The steps of a video" })
      .getByRole("button", { name: "Voice" })
      .click();
    await expect(row(page)).toBeVisible();
  }

  async function record(page: Page): Promise<void> {
    await openVoices(page);
    await row(page).getByRole("button", { name: "Record" }).click();
    await expect(prompter(page).getByText("Recording 0:01")).toBeVisible({ timeout: 15_000 });
  }

  test("ends with the tab, on its scene and saved, before Reload can be pressed", async ({
    page,
  }) => {
    await openVoiced(page);
    await record(page);
    await fallBehind(page);
    await expect(behindNotice(page)).toBeVisible();
    await expect(prompter(page), "still recording, with its Stop out of reach").toHaveCount(0);
    await expect(reloadButton(page)).toBeEnabled({ timeout: 10_000 });
    const saved = (await patchedElements(page)).filter((element) => element.id === "one").at(-1);
    expect(saved?.sound, "Reload was offered with the take not saved").toMatch(/^data:audio\//);
    expect(saved?.scene?.voice?.ms).toBeGreaterThan(leastTakeMs(1));
    expect((await sceneVoices(page))[0]).toMatchObject({ frameId: "one", hasSound: true });
    await expect(behindNotice(page)).not.toContainText("voice");
  });

  test("whose scene cannot be saved is kept in this browser, and given back after the reload", async ({
    page,
  }) => {
    await openVoiced(page);
    await page.route("**/v1/boards/*/elements", (route) =>
      route.fulfill({
        status: 422,
        json: { error: { code: "older_app", message: "saved by a newer build" } },
      }),
    );
    await record(page);
    await fallBehind(page);
    await expect(behindNotice(page)).toContainText("Your last changes could not be saved.");
    await expect(behindNotice(page)).toContainText("Your voice is kept in this browser");
    await reload(page);
    await openVoices(page);
    await expect(row(page).getByText("No voice yet")).toBeVisible();
    await row(page).getByRole("button", { name: "Put back the last recording" }).click();
    await expect.poll(async () => (await sceneVoices(page))[0]?.hasSound).toBe(true);
  });
});

test.describe("a film being made", () => {
  const makesWebm = process.env.E2E_BROWSER !== "firefox" && process.env.E2E_BROWSER !== "webkit";
  test.skip(!makesWebm, "the image's Firefox and WebKit have no encoder for a WebM");

  async function making(page: Page, holdMs: number): Promise<void> {
    await openBoard(page, "film", { scene: colourFilm([{ holdMs }]) });
    await openDownload(page);
    await pickFilm(page, { Format: "WebM" });
    await boardPanel(page).getByRole("button", { name: "Download the video", exact: true }).click();
    await expect(filmProgress(page)).toBeVisible();
    // The answer has to be in before anything is looked at: nothing shows that it is.
    const asked = page.waitForResponse("**/format.json");
    await fallBehind(page);
    await asked;
    await page.waitForTimeout(300);
    await expect(filmProgress(page), "it is seen, and so is its Cancel").toBeVisible();
    await expect(behindNotice(page)).toHaveCount(0);
  }

  test("goes on to its file, and the sentence comes after it", async ({ page }) => {
    test.setTimeout(120_000);
    const downloading = page.waitForEvent("download", { timeout: 100_000 });
    await making(page, 20_000);
    expect((await downloading).suggestedFilename()).toMatch(/\.webm$/);
    await expect(filmProgress(page)).toHaveCount(0);
    await expect(behindNotice(page)).toBeVisible();
    await expect(keptFilms(page).getByRole("listitem"), "and kept in the list").toHaveCount(1);
  });

  test("is still hers to stop, with Escape as with the button", async ({ page }) => {
    await making(page, 500_000);
    await page.keyboard.press("Escape");
    await expect(filmProgress(page)).toHaveCount(0);
    await expect(behindNotice(page)).toBeVisible();
    await expect(keptFilms(page), "nothing was kept").toHaveCount(0);
  });
});

test("a show still hears its keys", async ({ page }) => {
  await openBoard(page, "show", {
    scene: [scene("one", ""), scene("two", "", { x: 1100, name: "Second" })],
  });
  await page.keyboard.press("ControlOrMeta+Alt+p");
  const bar = page.getByRole("group", { name: "Presentation controls" });
  await expect(bar).toContainText("1 / 2");
  const asked = page.waitForResponse("**/format.json");
  await fallBehind(page);
  await asked;
  await page.waitForTimeout(300);
  await page.keyboard.press("ArrowRight");
  await expect(bar, "the arrows went dead in the middle of a show").toContainText("2 / 2");
});

test.describe("what was open over the board", () => {
  test("New presentation is shut, and what she had written in it is there after the reload", async ({
    page,
  }) => {
    const open = async () => {
      await page.getByRole("button", { name: "Open main menu" }).click();
      await page.getByRole("menuitem", { name: "New presentation…" }).click();
    };
    const dialog = page.getByRole("dialog", { name: "New presentation" });
    await openBoard(page);
    await open();
    await dialog.getByRole("textbox", { name: "Your script" }).fill("Un. Deux. Trois.");
    await fallBehind(page);
    await expect(behindNotice(page)).toBeVisible();
    await expect(dialog, "open, and out of reach of its own close").toHaveCount(0);
    await reload(page);
    await open();
    await expect(dialog.getByRole("textbox", { name: "Your script" })).toHaveValue(
      "Un. Deux. Trois.",
    );
  });

  test("a sentence being typed in the Script section is on its scene, and saved", async ({
    page,
  }) => {
    await openBoard(page, "script", { scene: [scene("one", "Bonjour.")] });
    await page.getByRole("button", { name: "Board panel" }).click();
    await boardTab(page).getByLabel("What is said in scene 1", { exact: true }).fill("Bonsoir.");
    await fallBehind(page);
    await expect(behindNotice(page)).toBeVisible();
    await expect
      .poll(async () => (await patchedElements(page)).at(-1)?.scene?.note)
      .toBe("Bonsoir.");
  });

  test("the Vectorize dialog is shut, and its trace with it", async ({ page }) => {
    const { box } = await openBoard(page);
    const id = await page.evaluate(
      ({ x, y }) => {
        const canvas = document.createElement("canvas");
        [canvas.width, canvas.height] = [240, 160];
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = "rgb(200, 60, 60)";
        ctx.fillRect(40, 40, 120, 80);
        return window.__drawEngine!.insertImage(canvas.toDataURL("image/png"), 240, 160, x, y);
      },
      { x: OPEN_CANVAS.left + 200, y: OPEN_CANVAS.top + 200 },
    );
    const image = (await sceneElements(page)).find((element) => element.id === id)!;
    const view = await camera(page);
    await page.mouse.click(
      box.x + (image.x + image.width / 2) * view.scale + view.x,
      box.y + (image.y + image.height / 2) * view.scale + view.y,
      { button: "right" },
    );
    await page.getByRole("menuitem", { name: "Vectorize image…" }).click();
    const dialog = page.getByRole("dialog", { name: "Vectorize image" });
    await expect(dialog).toBeVisible();
    await fallBehind(page);
    await expect(behindNotice(page)).toBeVisible();
    await expect(dialog).toHaveCount(0);
  });

  test("the eraser's menu is shut, and its keys and Undo are dead", async ({ page }) => {
    const { box } = await openBoard(page);
    await pickTool(page, "Rectangle");
    await page.mouse.move(box.x + OPEN_CANVAS.left, box.y + OPEN_CANVAS.top);
    await page.mouse.down();
    await page.mouse.move(box.x + OPEN_CANVAS.left + 90, box.y + OPEN_CANVAS.top + 90);
    await page.mouse.up();
    await openEraserMenu(page);
    await expect(eraserMenu(page)).toBeVisible();
    const eraser = () =>
      page.evaluate(() => {
        const engine = window.__drawEngine as unknown as {
          eraserMode(): string;
          eraserSize(): number;
        };
        return [engine.eraserMode(), engine.eraserSize()];
      });
    const before = await eraser();
    await fallBehind(page);
    await expect(behindNotice(page)).toBeVisible();
    await expect(eraserMenu(page)).toHaveCount(0);
    for (const key of ["ArrowDown", "Enter", "Shift+E", "ArrowRight", "]", "ControlOrMeta+z"]) {
      await page.keyboard.press(key);
    }
    expect(await eraser(), "a key still changed the eraser").toEqual(before);
    expect((await sceneElements(page)).length, "Undo still took the shape away").toBe(1);
  });
});

test("a sentence waiting for a scene somebody else has is said not to be saved", async ({
  page,
  browser,
}) => {
  const live = relay();
  const server = boardServer();
  server.merge([scene("one", "Un.")]);
  await openBoard(page, "e2e", { live: live.join, server });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const theirs = await context.newPage();
  await openBoard(theirs, "e2e", {
    live: live.join,
    server,
    hash: new URL(page.url()).hash,
  });
  const select = (target: Page, ids: string[]) =>
    target.evaluate((list) => window.__drawEngine!.select(list), ids);
  await expect
    .poll(async () => {
      await select(theirs, ["one"]);
      await select(page, ["one"]);
      return [await selection(theirs), await selection(page)];
    }, "setup: the colleague holds it")
    .toEqual([["one"], []]);

  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  const field = boardTab(page).getByLabel("What is said in scene 1", { exact: true });
  await field.fill("Bonjour.");
  await field.press("Enter");
  await expect(page.getByText(/is working on this/)).toBeVisible();
  await fallBehind(page);
  await expect(behindNotice(page)).toContainText("Your last changes could not be saved.");
  // Let go of now, it is not written on a board that is no longer saved.
  await select(theirs, []);
  await page.waitForTimeout(1_000);
  expect((await sceneElements(page))[0]?.scene?.note).toBe("Un.");
  await context.close();
});

test("big bytes the room was waiting for are not sent again after a final no", async ({
  page,
  browser,
}) => {
  const live = relay({ payloadCap: 64 * 1024 });
  await openBoard(page, "e2e", { live: live.join });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const theirs = await context.newPage();
  await openBoard(theirs, "e2e", { live: live.join, hash: new URL(page.url()).hash });

  let final = false;
  let refused = 0;
  await page.route("**/v1/boards/*/elements", (route) => {
    if (!final) return route.fulfill({ status: 503, json: { error: { code: "down" } } });
    refused += 1;
    return route.fulfill({ status: 422, json: { error: { code: "invalid" } } });
  });
  // A picture no frame of the live link carries: the stored copy has to take it.
  await page.evaluate(
    ({ x, y }) => {
      const canvas = document.createElement("canvas");
      [canvas.width, canvas.height] = [300, 300];
      const ctx = canvas.getContext("2d")!;
      const noise = ctx.createImageData(300, 300);
      let seed = 7;
      for (let at = 0; at < noise.data.length; at += 1) {
        seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
        noise.data[at] = at % 4 === 3 ? 255 : seed >>> 24;
      }
      ctx.putImageData(noise, 0, 0);
      const url = canvas.toDataURL("image/png");
      if (url.length < 40_000) throw new Error(`setup: ${url.length} characters fit in a frame`);
      window.__drawEngine!.insertImage(url, 300, 300, x, y);
    },
    { x: OPEN_CANVAS.left + 200, y: OPEN_CANVAS.top + 200 },
  );
  await expect(page.getByLabel("Save status", { exact: true })).toContainText("Save failed");
  final = true;
  await fallBehind(page);
  await expect(behindNotice(page)).toContainText("Your last changes could not be saved.");
  const asked = refused;
  // Past the first two of `HELD_BACK_RETRY_MS`.
  await page.waitForTimeout(8_000);
  expect(refused, "asked again after a final answer").toBe(asked);
  await context.close();
});

/**
 * A dialog whose file is gone, in a tab left open across a release that did not change the
 * build's number: nothing has stopped the tab, and the Reload it offers holds for the last
 * save as the notice's own does (`Board.svelte` › `reloadKept`).
 */
test.describe("Reload, pressed in a dialog whose file is gone", () => {
  const dialog = (page: Page) => page.getByRole("dialog", { name: "Mermaid to diagram" });
  /** Not that the tab is older than the app: nobody has said so, and it may not be. */
  const notice = (page: Page) =>
    page.getByRole("alert").filter({ hasText: "Editing has stopped, to reload the page." });

  /** The dialog says so, and what is drawn next is not saved yet when Reload is pressed. */
  async function pressReload(page: Page): Promise<() => number> {
    await page.route(/excalidraw_mermaid-to-excalidraw\.js/, (route) =>
      route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html>" }),
    );
    await page.getByRole("button", { name: "Open main menu" }).click();
    await page.getByRole("menuitem", { name: /^Mermaid to diagram/ }).click();
    const button = dialog(page).getByRole("button", { name: "Reload" });
    await expect(button).toBeVisible();
    let loads = 0;
    page.on("request", (request) => {
      if (request.isNavigationRequest() && request.frame() === page.mainFrame()) loads += 1;
    });
    const placed = await page.evaluate(
      (element) =>
        window.__drawEngine!.insertJson(
          JSON.stringify({ type: "osidraw", version: 1, elements: [element] }),
        ),
      rectangleElement("late", 0, 0),
    );
    expect(placed, "setup: the engine took the rectangle").toBe(true);
    await button.click();
    return () => loads;
  }

  test("waits until what was drawn is saved, then loads the page", async ({ page }) => {
    let answer = (): void => {};
    const answered = new Promise<void>((resolve) => (answer = resolve));
    // Before the route: a board's own would answer in front of it.
    await openBoard(page);
    await page.route("**/v1/boards/*/elements", async (route) => {
      await answered;
      await route.fallback();
    });
    const loads = await pressReload(page);
    await expect(dialog(page)).toHaveCount(0);
    await expect(notice(page)).toContainText("Saving what you did…");
    await page.waitForTimeout(1_000);
    expect(loads(), "reloaded over a save still on its way").toBe(0);
    answer();
    await expect.poll(loads).toBe(1);
    expect((await patchedElements(page)).map(({ type }) => type)).toEqual(["rectangle"]);
  });

  test("waits out a save that fails first, and loads the page by itself when one lands", async ({
    page,
  }) => {
    await openBoard(page);
    let down = true;
    await page.route("**/v1/boards/*/elements", (route) =>
      down
        ? route.fulfill({ status: 503, json: { error: { code: "down", message: "no" } } })
        : route.fallback(),
    );
    const loads = await pressReload(page);
    await expect(notice(page)).toContainText("Your last changes are not saved yet. Trying again.");
    await page.waitForTimeout(1_000);
    expect(loads(), "reloaded over a save that failed").toBe(0);
    down = false;
    await expect.poll(loads, { timeout: 20_000 }).toBe(1);
    expect((await patchedElements(page)).map(({ type }) => type)).toEqual(["rectangle"]);
  });

  test("stays, and says so, when that save is refused", async ({ page }) => {
    await openBoard(page);
    await page.route("**/v1/boards/*/elements", (route) =>
      route.fulfill({ status: 422, json: { error: { code: "invalid", message: "no" } } }),
    );
    const loads = await pressReload(page);
    await expect(notice(page)).toContainText("Your last changes could not be saved.");
    await page.waitForTimeout(1_000);
    expect(loads(), "reloaded over what was not saved").toBe(0);
    await expect(
      notice(page).getByRole("button", { name: "Reload" }),
      "and Reload is hers to press",
    ).toBeEnabled();
  });

  test("stopped by the site while that save is on its way, it says the tab is older, and still loads by itself", async ({
    page,
  }) => {
    let answer = (): void => {};
    const answered = new Promise<void>((resolve) => (answer = resolve));
    await openBoard(page);
    await page.route("**/v1/boards/*/elements", async (route) => {
      await answered;
      await route.fallback();
    });
    const loads = await pressReload(page);
    await expect(notice(page)).toBeVisible();
    await siteServes(page, NEWER);
    await comeBack(page);
    await expect(behindNotice(page)).toContainText("Saving what you did…");
    await expect(page.getByRole("button", { name: "Reload" })).toHaveCount(1);
    expect(loads(), "reloaded over a save still on its way").toBe(0);
    answer();
    await expect.poll(loads).toBe(1);
    expect((await patchedElements(page)).map(({ type }) => type)).toEqual(["rectangle"]);
  });
});
