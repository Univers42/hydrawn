import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  OPEN_CANVAS,
  camera,
  focusBoard,
  openBoard,
  pickTool,
  rectangleElement,
  regionInk,
  relay,
  sceneElements,
  waitForCameraLanded,
  type SceneElement,
} from "./board.ts";
import { boardPanel, downloadFilm, openDownload, pickFilm, played } from "./film.ts";
import { fingers } from "./hands.ts";
import { inFrench } from "./smallRig.ts";
import { findFilmCommand, threeFamilies } from "./videos.ts";

const BROWSER = process.env.E2E_BROWSER ?? "chromium";
const MAKES_WEBM = BROWSER !== "firefox";
const CHOOSE_DIALOG = "The presentations of this drawing";
const boardDialog = (page: Page) => page.getByRole("dialog", { name: "Board" });
const timeline = (page: Page) => page.getByRole("region", { name: "Timeline" });
const canvasMenu = (page: Page) => page.getByRole("menu", { name: "Canvas menu" });

/** Chooses a presentation from the Board panel's chip and waits for the menu to shut. */
async function choosePresentation(page: Page, name: string): Promise<void> {
  await boardPanel(page).locator(".film-chip").first().click();
  const menu = page.getByRole("dialog", { name: CHOOSE_DIALOG });
  await menu.getByRole("button", { name: new RegExp(name) }).click();
  await expect(menu).toHaveCount(0);
}

/** A single-finger long press on the screen until the canvas menu opens. */
async function longPress(page: Page, at: { x: number; y: number }): Promise<void> {
  const hand = await fingers(page);
  await hand.down(at);
  await page.waitForTimeout(700);
  await hand.up();
}

/** Where a scene's frame lies on screen, from the engine's own camera. */
function frameBoxOnScreen(page: Page, id: string) {
  return page.evaluate((target) => {
    const engine = window.__drawEngine!;
    const canvas = document.querySelector("canvas")!.getBoundingClientRect();
    const box = engine.sceneBoxes().find((item) => item.id === target);
    if (!box) throw new Error(`missing scene box ${target}`);
    return {
      left: canvas.left + box.x,
      top: canvas.top + box.y,
      right: canvas.left + box.x + box.width,
      bottom: canvas.top + box.y + box.height,
      width: box.width,
      height: box.height,
    };
  }, id);
}

test("a plain board keeps ten badges and has no presentation controls at rest", async ({
  page,
}) => {
  const scene = Array.from({ length: 10 }, (_, i) => ({
    ...rectangleElement("frame-" + i, i * 400, 0),
    type: "frame",
  }));
  const board = await openBoard(page, "plain", { scene });
  await focusBoard(board);
  await findFilmCommand(page, "Scenes");
  await expect(page.locator(".path-badge")).toHaveCount(10);
  await expect(page.locator(".film-chip,.film-tag,[data-place=sceneFilm]")).toHaveCount(0);
  expect((await sceneElements(page)).some((el) => el.film)).toBe(false);
});
test("choosing a presentation gives it seven stops, each numbered from one", async ({ page }) => {
  await threeFamilies(page);
  await findFilmCommand(page, "Choose the presentation");
  await page
    .getByRole("dialog", { name: "The presentations of this drawing" })
    .getByRole("button", { name: /Tutorial/ })
    .click();
  await expect(page.locator(".path-badge")).toHaveCount(7);
  await page.getByRole("application").focus();
  await page.keyboard.press("Control+Alt+p");
  await expect(page.locator(".counter")).toHaveText("1 / 7");
});
test("two cuts make three presentations in one undo", async ({ page }) => {
  await threeFamilies(page, false);
  await findFilmCommand(page, "Split the scenes into presentations");
  const dialog = page.getByRole("dialog", { name: "Split into presentations" });
  for (const n of [8, 15])
    await dialog
      .getByRole("button", { name: new RegExp("Start a presentation at scene " + n + ":") })
      .click();
  await dialog.getByRole("button", { name: "Make 3 presentations" }).click();
  await expect
    .poll(async () => new Set((await sceneElements(page)).map((el) => el.film)).size)
    .toBe(3);
  await page.getByRole("application").focus();
  await page.keyboard.press("Control+z");
  await expect
    .poll(async () => (await sceneElements(page)).filter((el) => el.film))
    .toHaveLength(0);
});
test("renaming to a name in use needs a second press and joins every scene", async ({ page }) => {
  await threeFamilies(page);
  await findFilmCommand(page, "Choose the presentation");
  const menu = page.getByRole("dialog", { name: "The presentations of this drawing" });
  await menu.getByRole("button", { name: /Pitch/ }).click();
  await page.locator(".film-chip").first().click();
  await menu.getByRole("button", { name: "Rename…" }).click();
  const field = menu.getByRole("textbox");
  await field.fill("");
  await field.press("Enter");
  await expect(menu.getByRole("status")).toHaveText("A presentation needs a name.");
  await field.fill("Launch");
  await field.press("Enter");
  await expect(menu.getByRole("button", { name: "Join them" })).toBeVisible();
  expect((await sceneElements(page)).filter((el) => el.film === "Pitch")).toHaveLength(7);
  await menu.getByRole("button", { name: "Join them" }).click();
  await expect
    .poll(async () => (await sceneElements(page)).filter((el) => el.film === "Launch"))
    .toHaveLength(14);
});
test("taking a presentation apart leaves its frames and Undo restores their name", async ({
  page,
}) => {
  await threeFamilies(page);
  await findFilmCommand(page, "Choose the presentation");
  const menu = page.getByRole("dialog", { name: "The presentations of this drawing" });
  await menu.getByRole("button", { name: /Pitch/ }).click();
  await page.locator(".film-chip").first().click();
  await menu.getByRole("button", { name: "Take all its scenes out" }).click();
  const pitch = async () => (await sceneElements(page)).filter((el) => el.film === "Pitch");
  await expect.poll(pitch).toHaveLength(0);
  await page
    .getByRole("button", { name: "Undo", exact: true })
    .filter({ visible: true })
    .last()
    .click();
  await expect.poll(pitch).toHaveLength(7);
});

test("three families are named apart from a selection, and each is then numbered from 1", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await threeFamilies(page, false);
  const putFamily = async (mod: number, name: string) => {
    const ids = Array.from({ length: 7 }, (_, step) => `frame-${step * 3 + mod}`);
    await page.evaluate((target) => {
      window.__drawEngine!.select(target);
      window.__drawEngine!.showInRoom(target[0]!);
    }, ids);
    await waitForCameraLanded(page);
    const box = await frameBoxOnScreen(page, ids[0]!);
    await page.mouse.click((box.left + box.right) / 2, box.top + 2, { button: "right" });
    await expect(canvasMenu(page)).toBeVisible();
    await canvasMenu(page).getByRole("menuitem", { name: "Put in a presentation…" }).click();
    const putMenu = page.getByRole("dialog", { name: "Put 7 scenes in a presentation" });
    await expect(putMenu).toBeVisible();
    const input = putMenu.getByRole("textbox");
    await input.fill(name);
    await input.press("Enter");
    await expect(putMenu).toHaveCount(0);
  };

  await putFamily(0, "Launch");
  await putFamily(1, "Pitch");

  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  await page.locator(".film-chip").first().click();
  const choose = page.getByRole("dialog", { name: CHOOSE_DIALOG });
  await choose.getByRole("button", { name: /Other scenes/ }).click();
  await expect(choose).toHaveCount(0);

  await page.locator(".film-chip").first().click();
  await choose.getByRole("button", { name: "Name these scenes…" }).click();
  const split = page.getByRole("dialog", { name: "Split into presentations" });
  await expect(split).toBeVisible();
  await split.getByRole("textbox", { name: "Name of presentation 1" }).fill("Tutorial");
  await split.getByRole("button", { name: "Make 1 presentation" }).click();
  await expect(split).toHaveCount(0);

  const boxes = await page.evaluate(() => window.__drawEngine!.sceneBoxes());
  for (const name of ["Launch", "Pitch", "Tutorial"]) {
    expect(
      boxes.filter((b) => b.film === name).map((b) => b.step),
      `${name} is numbered from 1`,
    ).toEqual([1, 2, 3, 4, 5, 6, 7]);
  }
});

test("a scene is put in a presentation from its Scene row and comes last in it", async ({
  page,
}) => {
  await threeFamilies(page);
  await page.evaluate(() => window.__drawEngine!.select(["frame-0"]));
  const row = boardPanel(page).locator("[data-place=sceneFilm]");
  await expect(row).toContainText("Launch");
  await row.click();
  const putMenu = page.getByRole("dialog", { name: "Put 1 scene in a presentation" });
  await expect(putMenu).toBeVisible();
  await putMenu.getByRole("button", { name: /Pitch/ }).click();
  await expect(putMenu).toHaveCount(0);

  await expect(row).toContainText("Pitch");
  const pitch = await page.evaluate(() =>
    window.__drawEngine!.sceneBoxes().filter((b) => b.film === "Pitch"),
  );
  expect(pitch).toHaveLength(8);
  expect(pitch.at(-1)?.id).toBe("frame-0");
  expect(pitch.at(-1)?.step).toBe(8);
});

test("a scene is taken out from the canvas menu, and the numbers after it close up", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await threeFamilies(page);
  await page.evaluate(() => {
    window.__drawEngine!.select(["frame-6"]);
    window.__drawEngine!.showInRoom("frame-6");
  });
  await waitForCameraLanded(page);
  const box = await frameBoxOnScreen(page, "frame-6");
  await page.mouse.click((box.left + box.right) / 2, box.top + 2, { button: "right" });
  await expect(canvasMenu(page)).toBeVisible();
  await canvasMenu(page).getByRole("menuitem", { name: "Take out of “Launch”" }).click();

  await expect
    .poll(async () => (await sceneElements(page)).find((el) => el.id === "frame-6")?.film)
    .toBeUndefined();
  const launch = await page.evaluate(() =>
    window.__drawEngine!.sceneBoxes().filter((b) => b.film === "Launch"),
  );
  expect(launch.map((b) => b.step)).toEqual([1, 2, 3, 4, 5, 6]);
  expect(launch[2]?.id).toBe("frame-9");
});

test("a rename changes every scene and closes the menu", async ({ page }) => {
  await threeFamilies(page);
  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  await choosePresentation(page, "Launch");
  await page.locator(".film-chip").first().click();
  const menu = page.getByRole("dialog", { name: CHOOSE_DIALOG });
  await menu.getByRole("button", { name: "Rename…" }).click();
  const field = menu.getByRole("textbox");
  await field.fill("Keynote");
  await field.press("Enter");
  await expect(menu).toHaveCount(0);
  await expect(page.locator(".film-chip").first()).toContainText("Keynote");
  const all = await sceneElements(page);
  expect(all.filter((el) => el.film === "Keynote")).toHaveLength(7);
  expect(all.filter((el) => el.film === "Launch")).toHaveLength(0);
});

test('the Board tab, the timeline and Present speak of the current presentation only ("1 / 7" on a board of 21)', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const board = await threeFamilies(page);
  await findFilmCommand(page, "Scenes");
  await choosePresentation(page, "Launch");
  await expect(boardDialog(page).locator(".stop")).toHaveCount(7);
  await expect(boardDialog(page).locator(".stop .name")).toHaveText([
    "Launch 1",
    "Launch 2",
    "Launch 3",
    "Launch 4",
    "Launch 5",
    "Launch 6",
    "Launch 7",
  ]);

  await focusBoard(board);
  await page.keyboard.press("Alt+KeyB");
  await expect(timeline(page)).toBeVisible();
  await expect(timeline(page).locator(".block")).toHaveCount(7);
  await expect(timeline(page).locator(".film-chip")).toContainText("Launch");

  await timeline(page).locator(".film-chip").click();
  const menu = page.getByRole("dialog", { name: CHOOSE_DIALOG });
  await menu.getByRole("button", { name: /Pitch/ }).click();
  await expect(menu).toHaveCount(0);
  await expect(timeline(page).locator(".block")).toHaveCount(7);
  await expect(boardDialog(page).locator(".stop")).toHaveCount(7);
  await expect(boardDialog(page).locator(".stop .name").first()).toHaveText("Pitch 1");
  await expect(page.locator(".path-badge")).toHaveCount(7);

  await focusBoard(board);
  await page.keyboard.press("Control+Alt+p");
  const counter = page.locator(".counter");
  await expect(counter).toHaveText("1 / 7");
  await expect(counter).toHaveAttribute("aria-label", "Pitch, slide 1 of 7");
});

test("a corner number is where the engine says its scene is, and stays on a frame being dragged", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await threeFamilies(page);
  await findFilmCommand(page, "Scenes");
  await choosePresentation(page, "Launch");
  await page.evaluate(() => window.__drawEngine!.showInRoom("frame-0"));
  await waitForCameraLanded(page);

  const measure = () =>
    page.evaluate(() => {
      const canvas = document.querySelector("canvas")!.getBoundingClientRect();
      const badge = document
        .querySelector<HTMLElement>('.path-badge[data-frame="frame-0"]')
        ?.getBoundingClientRect();
      const box = window.__drawEngine!.sceneBoxes().find((b) => b.id === "frame-0");
      if (!badge || !box) return null;
      return {
        boxX: box.x,
        boxY: box.y,
        dx: badge.left - canvas.left - (box.x + 6),
        dy: badge.top - canvas.top - (box.y + 6),
        grabX: canvas.left + box.x + box.width * 0.25,
        grabY: canvas.top + box.y,
      };
    });

  const before = (await measure())!;
  expect(before).not.toBeNull();
  expect(Math.abs(before.dx)).toBeLessThanOrEqual(2);
  expect(Math.abs(before.dy)).toBeLessThanOrEqual(2);

  await page.mouse.move(before.grabX, before.grabY);
  await page.mouse.down();
  await page.mouse.move(before.grabX + 120, before.grabY + 60, { steps: 6 });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => done(undefined))));

  const during = (await measure())!;
  expect(during).not.toBeNull();
  expect(during.boxX - before.boxX).toBeGreaterThan(80);
  expect(Math.abs(during.dx)).toBeLessThanOrEqual(2);
  expect(Math.abs(during.dy)).toBeLessThanOrEqual(2);

  await page.mouse.up();
  const after = (await measure())!;
  expect(after).not.toBeNull();
  expect(Math.abs(after.dx)).toBeLessThanOrEqual(2);
  expect(Math.abs(after.dy)).toBeLessThanOrEqual(2);
});

test("each scene of a named presentation wears its presentation's name, and the tag takes no press", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const board = await threeFamilies(page);
  await page.evaluate(() => window.__drawEngine!.showInRoom("frame-0"));
  await waitForCameraLanded(page);

  const tag = page.locator(".film-tag").first();
  await expect(tag).toBeVisible();
  await expect(tag).toHaveText("Launch");
  const { pointerEvents, cx, cy } = await tag.evaluate((node) => {
    const r = node.getBoundingClientRect();
    return {
      pointerEvents: getComputedStyle(node).pointerEvents,
      cx: r.left + r.width / 2,
      cy: r.top + r.height / 2,
    };
  });
  expect(pointerEvents).toBe("none");

  await page.mouse.click(cx, cy);
  await expect(page.locator(".film-menu")).toHaveCount(0);

  await focusBoard(board);
  await page.keyboard.press("Alt+z");
  await expect(page.locator(".film-tag")).toHaveCount(0);
});

test("while a presentation plays, a scene of another presentation in the picture is blank paper", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const scene: SceneElement[] = [
    {
      ...rectangleElement("frame-a", 0, 0),
      type: "frame",
      width: 640,
      height: 360,
      name: "Alpha 1",
      film: "Alpha",
      scene: { hold: 8000, instant: true },
    } as SceneElement,
    {
      ...rectangleElement("rect-a", 40, 60),
      width: 180,
      height: 180,
      backgroundColor: "#e03131",
      strokeColor: "#e03131",
      fillStyle: "solid",
      frameId: "frame-a",
      enter: { kind: "none" },
    } as SceneElement,
    {
      ...rectangleElement("frame-b", 340, 40),
      type: "frame",
      width: 240,
      height: 260,
      name: "Beta 1",
      film: "Beta",
      scene: { hold: 8000, instant: true },
    } as SceneElement,
    {
      ...rectangleElement("rect-b", 380, 80),
      width: 160,
      height: 180,
      backgroundColor: "#1971c2",
      strokeColor: "#1971c2",
      fillStyle: "solid",
      frameId: "frame-b",
      enter: { kind: "none" },
    } as SceneElement,
  ];
  const board = await openBoard(page, "blank-other", { scene });
  await page.evaluate(() => window.__drawEngine!.showInRoom("frame-a"));
  await waitForCameraLanded(page);

  const inkOf = async (box: { x: number; y: number; w: number; h: number }) => {
    const rect = await page.evaluate((b) => {
      const { x, y, scale } = window.__drawEngine!.camera;
      return {
        left: b.x * scale + x + 8,
        top: b.y * scale + y + 8,
        right: (b.x + b.w) * scale + x - 8,
        bottom: (b.y + b.h) * scale + y - 8,
      };
    }, box);
    return regionInk(page, rect);
  };
  const aBox = { x: 40, y: 60, w: 180, h: 180 };
  const bBox = { x: 380, y: 80, w: 160, h: 180 };

  expect(await inkOf(aBox), "Alpha's shape is drawn at rest").toBeGreaterThan(0.5);
  expect(await inkOf(bBox), "Beta's shape is drawn at rest").toBeGreaterThan(0.5);

  await page.evaluate(() => window.__drawEngine!.select(["frame-a"]));
  await focusBoard(board);
  await page.keyboard.press("Alt+Shift+P");
  const bar = page.getByRole("group", { name: "Presentation controls" });
  await expect(bar).toBeVisible();
  await expect(bar.getByRole("button", { name: /^Pause/ })).toBeVisible();
  await expect
    .poll(() => inkOf(bBox), { message: "Beta is blank paper while Alpha plays" })
    .toBe(0);
  expect(await inkOf(aBox), "Alpha's shape stays visible").toBeGreaterThan(0.5);

  await page.keyboard.press("Escape");
  await expect(bar).toBeHidden();
  await expect.poll(() => inkOf(bBox), { message: "Beta returns at rest" }).toBeGreaterThan(0.5);
});

test("the Download line and the file made are the current presentation's, in its own shape (seven vertical beside twelve landscape)", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const makeRun = (film: string, count: number, width: number, height: number, y: number) =>
    Array.from({ length: count }, (_, i): SceneElement[] => {
      const id = `${film}-${i}`;
      const x = i * (width + 120);
      return [
        {
          ...rectangleElement(id, x, y),
          type: "frame",
          width,
          height,
          name: `${film} ${i + 1}`,
          pathStep: i,
          film,
          scene: { hold: 500, transition: "cut", instant: true },
        } as SceneElement,
        {
          ...rectangleElement(`${id}-sheet`, x, y),
          width,
          height,
          strokeColor: "transparent",
          backgroundColor: i % 2 === 0 ? "#e03131" : "#1971c2",
          fillStyle: "solid",
          frameId: id,
          enter: { kind: "none" },
        } as SceneElement,
      ];
    }).flat();

  const scene = [...makeRun("Shorts", 7, 360, 640, 0), ...makeRun("Wide", 12, 640, 360, 900)];
  await openBoard(page, "shapes", { scene });
  await openDownload(page);

  const facts = boardPanel(page).locator(".facts");
  await expect(boardPanel(page).locator(".film-chip")).toContainText("Shorts");
  await expect(facts).toContainText(/720\s*[×x]\s*1280|1080\s*[×x]\s*1920/);

  await boardPanel(page).locator(".film-chip").click();
  const menu = page.getByRole("dialog", { name: CHOOSE_DIALOG });
  await menu.getByRole("button", { name: /Wide/ }).click();
  await expect(menu).toHaveCount(0);
  await expect(facts).toContainText(/1280\s*[×x]\s*720|1920\s*[×x]\s*1080/);

  if (MAKES_WEBM) {
    await boardPanel(page).locator(".film-chip").click();
    await menu.getByRole("button", { name: /Shorts/ }).click();
    await pickFilm(page, { Format: "WebM", Size: "720", "Pictures a second": "25" });
    const { bytes, name } = await downloadFilm(page);
    expect(name.toLowerCase()).toContain("shorts");
    const info = await played(page, bytes, "video/webm");
    expect(info.width).toBeLessThan(info.height);
  }
});

test('"New presentation…" on a board with scenes makes a presentation of its own, numbered from 1, and one undo takes back scenes and presentation', async ({
  page,
}) => {
  await threeFamilies(page);
  await page.getByRole("button", { name: "Open main menu", exact: true }).click();
  await page.getByRole("menuitem", { name: "New presentation…" }).click();
  const dialog = page.getByRole("dialog", { name: "New presentation" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Your script").fill("First idea\nSecond idea");
  await expect(dialog.getByLabel("Name of the presentation")).toHaveValue("First idea");
  await expect(dialog.locator(".membership-status")).toHaveText("A presentation of its own.");
  await dialog.getByRole("button", { name: "Make the scenes" }).click();
  await expect(dialog).toHaveCount(0);

  const made = await page.evaluate(() =>
    window.__drawEngine!.sceneBoxes().filter((b) => b.film === "First idea"),
  );
  expect(made.map((b) => b.step)).toEqual([1, 2]);
  await expect(boardPanel(page).locator(".film-chip")).toContainText("First idea");

  await page.getByRole("application").focus();
  await page.keyboard.press("Control+z");
  await expect
    .poll(async () => (await sceneElements(page)).filter((el) => el.film === "First idea"))
    .toHaveLength(0);
  expect((await sceneElements(page)).filter((el) => el.type === "frame")).toHaveLength(21);
});

test("a frame drawn while a presentation is current is in none, and one press adds it last", async ({
  page,
}) => {
  const board = await threeFamilies(page);
  await findFilmCommand(page, "Scenes");
  await choosePresentation(page, "Launch");
  await expect(boardPanel(page).locator(".film-chip")).toContainText("Launch");
  await expect(boardDialog(page).locator(".stop")).toHaveCount(7);

  await focusBoard(board);
  await pickTool(page, "Frame");
  const x = board.box.x + OPEN_CANVAS.left + 60;
  const y = board.box.y + OPEN_CANVAS.top + 60;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 220, y + 140, { steps: 6 });
  await page.mouse.up();

  await expect
    .poll(async () => (await sceneElements(page)).filter((el) => el.type === "frame").length)
    .toBe(22);
  const drawn = (await sceneElements(page)).find(
    (el) => el.type === "frame" && !el.id.startsWith("frame-"),
  )!;
  expect(drawn.film).toBeUndefined();
  await expect(boardPanel(page).locator(".film-chip")).toContainText("Launch");
  await expect(boardDialog(page).locator(".stop")).toHaveCount(7);

  const addButton = boardDialog(page).getByRole("button", {
    name: "Add the selected scene to “Launch”",
  });
  await expect(addButton).toBeVisible();
  await addButton.click();

  await expect(boardDialog(page).locator(".stop")).toHaveCount(8);
  const launch = await page.evaluate(() =>
    window.__drawEngine!.sceneBoxes().filter((b) => b.film === "Launch"),
  );
  expect(launch.at(-1)?.id).toBe(drawn.id);
  expect(launch.at(-1)?.step).toBe(8);
});

test("selecting a scene of another named presentation shows that presentation; selecting a frame in none does not; panning does not", async ({
  page,
}) => {
  const scene: SceneElement[] = [
    {
      ...rectangleElement("a1", 0, 0),
      type: "frame",
      width: 400,
      height: 240,
      name: "A 1",
      film: "Launch",
    } as SceneElement,
    {
      ...rectangleElement("b1", 500, 0),
      type: "frame",
      width: 400,
      height: 240,
      name: "B 1",
      film: "Pitch",
    } as SceneElement,
    {
      ...rectangleElement("b1-box", 560, 60),
      width: 120,
      height: 80,
      frameId: "b1",
    } as SceneElement,
    {
      ...rectangleElement("stray", 1000, 0),
      type: "frame",
      width: 400,
      height: 240,
      name: "Stray",
    } as SceneElement,
  ];
  await openBoard(page, "follow-sel", { scene });
  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  const chip = boardPanel(page).locator(".film-chip");
  await expect(chip).toContainText("Launch");

  await page.evaluate(() => window.__drawEngine!.select(["b1-box"]));
  await expect(chip).toContainText("Pitch");

  await page.evaluate(() => window.__drawEngine!.select(["stray"]));
  await expect(chip).toContainText("Pitch");

  await page.evaluate(() => window.__drawEngine!.zoomAt(200, 200, 1.4));
  await expect(chip).toContainText("Pitch");
});

test("a peer's rename is followed: the chip changes its word and the list does not move", async ({
  page,
  browser,
}) => {
  const families = ["Launch", "Pitch", "Tutorial"];
  const scene = Array.from({ length: 21 }, (_, i) => {
    const family = families[i % 3]!;
    const step = Math.floor(i / 3);
    return {
      ...rectangleElement("frame-" + i, step * 700, (i % 3) * 400),
      type: "frame",
      width: 640,
      height: 360,
      name: family + " " + (step + 1),
      pathStep: step,
      film: family,
    } as SceneElement;
  });
  const live = relay();
  await openBoard(page, "peer-rename", { scene, live: live.join });
  const hash = new URL(page.url()).hash;
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const peer = await context.newPage();
  try {
    await openBoard(peer, "peer-rename", { scene, live: live.join, hash });
    await page.getByRole("button", { name: "Board panel", exact: true }).click();
    await choosePresentation(page, "Launch");
    const chip = boardPanel(page).locator(".film-chip");
    await expect(chip).toContainText("Launch");
    await expect(boardDialog(page).locator(".stop")).toHaveCount(7);
    const before = await camera(page);

    await peer.getByRole("button", { name: "Board panel", exact: true }).click();
    await choosePresentation(peer, "Launch");
    await peer.locator(".film-chip").first().click();
    const peerMenu = peer.getByRole("dialog", { name: CHOOSE_DIALOG });
    await peerMenu.getByRole("button", { name: "Rename…" }).click();
    await peerMenu.getByRole("textbox").fill("Release");
    await peerMenu.getByRole("textbox").press("Enter");
    await expect(peerMenu).toHaveCount(0);

    await expect(chip).toContainText("Release");
    await expect(boardDialog(page).locator(".stop")).toHaveCount(7);
    expect(await camera(page)).toEqual(before);
  } finally {
    await context.close();
  }
});

test("Alt+Page Down stops at the last scene of its presentation", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const board = await threeFamilies(page);
  await page.evaluate(() => {
    window.__drawEngine!.setReducedMotion(true);
    window.__drawEngine!.showInRoom("frame-0");
  });
  await waitForCameraLanded(page);
  await focusBoard(board);
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Alt+PageDown");
  }
  await expect.poll(() => page.evaluate(() => window.__drawEngine!.sceneInView())).toBe("frame-18");
});

test("in French the chip, the menu and the row say « présentation »", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await inFrench(page);
  await threeFamilies(page);
  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  const chip = boardPanel(page).locator(".film-chip");
  await expect(chip).toHaveAttribute("aria-label", /Présentation : Pitch/);
  await chip.click();
  const menu = page.getByRole("dialog", { name: "Les présentations de ce dessin" });
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);

  await page.evaluate(() => {
    window.__drawEngine!.select(["frame-0"]);
    window.__drawEngine!.showInRoom("frame-0");
  });
  await waitForCameraLanded(page);
  await boardPanel(page).getByRole("tab", { name: "Frame" }).click();
  await expect(boardPanel(page)).toContainText("Dans la présentation");
  await expect(boardPanel(page).locator("[data-place=sceneFilm]")).toHaveAttribute(
    "aria-label",
    "La présentation de cette scène",
  );

  const box = await frameBoxOnScreen(page, "frame-0");
  await page.mouse.click((box.left + box.right) / 2, box.top + 2, { button: "right" });
  await expect(canvasMenu(page)).toBeVisible();
  await expect(
    canvasMenu(page).getByRole("menuitem", { name: "Mettre dans une présentation…" }),
  ).toBeVisible();
  await expect(
    canvasMenu(page).getByRole("menuitem", { name: "Retirer de «\u00a0Launch\u00a0»" }),
  ).toBeVisible();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("a long press puts scenes in a presentation: every row 44px and more, nothing wider than the screen", async ({
    page,
  }) => {
    const scene: SceneElement[] = [
      {
        ...rectangleElement("s1", 0, 0),
        type: "frame",
        width: 300,
        height: 200,
        name: "One",
      } as SceneElement,
      {
        ...rectangleElement("s2", 360, 0),
        type: "frame",
        width: 300,
        height: 200,
        name: "Two",
      } as SceneElement,
    ];
    await openBoard(page, "phone-put", { scene });
    await page.evaluate(() => window.__drawEngine!.zoomToFit());
    await waitForCameraLanded(page);
    await page.evaluate(() => window.__drawEngine!.select(["s1"]));
    const box = await frameBoxOnScreen(page, "s1");
    await longPress(page, { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 });
    await expect(canvasMenu(page)).toBeVisible();
    await canvasMenu(page).getByRole("menuitem", { name: "Put in a presentation…" }).tap();

    const putMenu = page.getByRole("dialog", { name: "Put 1 scene in a presentation" });
    await expect(putMenu).toBeVisible();
    const layout = await putMenu.evaluate((node) => {
      const controls = Array.from(node.querySelectorAll<HTMLElement>("button, input")).map((el) => {
        const r = el.getBoundingClientRect();
        return { width: r.width, height: r.height };
      });
      return {
        controls,
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        cardRight: node.getBoundingClientRect().right,
        innerWidth: window.innerWidth,
      };
    });
    expect(layout.overflow).toBeLessThanOrEqual(0);
    expect(layout.cardRight).toBeLessThanOrEqual(layout.innerWidth + 0.5);
    expect(layout.controls.length).toBeGreaterThan(0);
    for (const control of layout.controls) {
      expect(control.width).toBeGreaterThanOrEqual(40);
      expect(control.height).toBeGreaterThanOrEqual(44);
    }

    const input = putMenu.getByRole("textbox");
    await input.fill("Phone Deck");
    await input.press("Enter");
    await expect(putMenu).toHaveCount(0);
    expect((await sceneElements(page)).find((el) => el.id === "s1")?.film).toBe("Phone Deck");
  });

  test("the Scene sheet says which presentation a scene is in and changes it; the card's field is in the top half of the screen and is 16px", async ({
    page,
  }) => {
    await threeFamilies(page);
    await page.evaluate(() => window.__drawEngine!.zoomToFit());
    await waitForCameraLanded(page);
    await page.evaluate(() => window.__drawEngine!.select(["frame-0"]));
    await page
      .getByRole("toolbar", { name: "Shape actions" })
      .getByRole("button", { name: "Scene", exact: true })
      .tap();
    const sheet = page.getByRole("dialog", { name: "Scene", exact: true });
    await expect(sheet).toBeVisible();
    const row = sheet.locator("[data-place=sceneFilm]");
    await expect(row).toContainText("Launch");
    const rowBox = (await row.boundingBox())!;
    expect(rowBox.height).toBeGreaterThanOrEqual(44);
    await row.tap();

    const putMenu = page.getByRole("dialog", { name: "Put 1 scene in a presentation" });
    await expect(putMenu).toBeVisible();
    const metrics = await putMenu.evaluate((node) => {
      const input = node.querySelector<HTMLInputElement>("input")!;
      const r = input.getBoundingClientRect();
      const buttons = Array.from(node.querySelectorAll<HTMLButtonElement>("button")).map((b) => {
        const br = b.getBoundingClientRect();
        return { width: br.width, height: br.height };
      });
      return {
        inputBottom: r.bottom,
        halfHeight: window.innerHeight / 2,
        fontSize: parseFloat(getComputedStyle(input).fontSize),
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        buttons,
      };
    });
    expect(metrics.overflow).toBeLessThanOrEqual(0);
    expect(metrics.inputBottom).toBeLessThanOrEqual(metrics.halfHeight);
    expect(metrics.fontSize).toBeGreaterThanOrEqual(16);
    for (const btn of metrics.buttons) {
      expect(btn.width).toBeGreaterThanOrEqual(40);
      expect(btn.height).toBeGreaterThanOrEqual(44);
    }

    await putMenu.getByRole("button", { name: /Pitch/ }).tap();
    await expect(putMenu).toHaveCount(0);
    expect((await sceneElements(page)).find((el) => el.id === "frame-0")?.film).toBe("Pitch");
    await expect(row).toContainText("Pitch");
  });

  test("the split dialog's rows and fields are a finger's, its list scrolls and its foot does not", async ({
    page,
  }) => {
    await threeFamilies(page, false);
    await page.evaluate(() => window.__drawEngine!.zoomToFit());
    await waitForCameraLanded(page);
    await page.evaluate(() => window.__drawEngine!.select(["frame-0"]));
    const box = await frameBoxOnScreen(page, "frame-0");
    await longPress(page, { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 });
    await canvasMenu(page).getByRole("menuitem", { name: "Put in a presentation…" }).tap();
    const putMenu = page.getByRole("dialog", { name: "Put 1 scene in a presentation" });
    await putMenu.getByRole("button", { name: /Split the scenes into presentations/ }).tap();

    const split = page.getByRole("dialog", { name: "Split into presentations" });
    await expect(split).toBeVisible();
    const metrics = await split.evaluate((node) => {
      const runs = node.querySelector<HTMLElement>(".runs")!;
      const footer = node.querySelector<HTMLElement>("footer")!;
      const input = node.querySelector<HTMLInputElement>("input")!;
      const rows = Array.from(node.querySelectorAll<HTMLElement>(".scene-row")).map((el) => {
        const r = el.getBoundingClientRect();
        return { width: r.width, height: r.height };
      });
      const footButtons = Array.from(footer.querySelectorAll<HTMLElement>("button")).map((el) => {
        const r = el.getBoundingClientRect();
        return { width: r.width, height: r.height };
      });
      return {
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        runsScrolls: runs.scrollHeight > runs.clientHeight,
        footerBottom: footer.getBoundingClientRect().bottom,
        innerHeight: window.innerHeight,
        inputHeight: input.getBoundingClientRect().height,
        inputFontSize: parseFloat(getComputedStyle(input).fontSize),
        rows,
        footButtons,
      };
    });
    expect(metrics.overflow).toBeLessThanOrEqual(0);
    expect(metrics.runsScrolls).toBe(true);
    expect(metrics.footerBottom).toBeLessThanOrEqual(metrics.innerHeight + 0.5);
    expect(metrics.inputHeight).toBeGreaterThanOrEqual(44);
    expect(metrics.inputFontSize).toBeGreaterThanOrEqual(16);
    for (const row of metrics.rows) {
      expect(row.width).toBeGreaterThanOrEqual(40);
      expect(row.height).toBeGreaterThanOrEqual(44);
    }
    for (const btn of metrics.footButtons) {
      expect(btn.width).toBeGreaterThanOrEqual(40);
      expect(btn.height).toBeGreaterThanOrEqual(44);
    }
  });

  test("the Scenes list's two nudge buttons are a finger's", async ({ page }) => {
    await threeFamilies(page);
    await page.getByRole("button", { name: "Board panel", exact: true }).tap();
    await expect(boardDialog(page)).toBeVisible();
    const metrics = await boardDialog(page).evaluate((node) => {
      const nudges = Array.from(node.querySelectorAll<HTMLElement>(".nudge")).map((el) => {
        const r = el.getBoundingClientRect();
        return { width: r.width, height: r.height };
      });
      const chip = node.querySelector<HTMLElement>(".film-chip")!.getBoundingClientRect();
      return {
        nudges,
        chipHeight: chip.height,
        overflow: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    expect(metrics.overflow).toBeLessThanOrEqual(0);
    expect(metrics.chipHeight).toBeGreaterThanOrEqual(44);
    expect(metrics.nudges.length).toBeGreaterThan(0);
    for (const nudge of metrics.nudges) {
      expect(nudge.width).toBeGreaterThanOrEqual(40);
      expect(nudge.height).toBeGreaterThanOrEqual(40);
    }
  });
});

test.describe("on a tablet", () => {
  test.use({ viewport: { width: 820, height: 1180 }, hasTouch: true });

  test("the Scene popover changes a scene's presentation and the timeline chip stays compact", async ({
    page,
  }) => {
    await threeFamilies(page);
    await page.evaluate(() => window.__drawEngine!.zoomToFit());
    await waitForCameraLanded(page);
    await page.evaluate(() => window.__drawEngine!.select(["frame-0"]));
    const opens = page
      .getByRole("complementary", { name: "Style panel" })
      .getByRole("button", { name: "Scene", exact: true });
    await opens.tap();
    const popover = page.getByRole("dialog", { name: "Scene", exact: true });
    await expect(popover).toBeVisible();
    const row = popover.locator("[data-place=sceneFilm]");
    await expect(row).toContainText("Launch");
    expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await row.tap();
    const putMenu = page.getByRole("dialog", { name: "Put 1 scene in a presentation" });
    await expect(putMenu).toBeVisible();
    await putMenu.getByRole("button", { name: /Pitch/ }).tap();
    await expect(putMenu).toHaveCount(0);
    expect((await sceneElements(page)).find((el) => el.id === "frame-0")?.film).toBe("Pitch");

    // The popover stays for another change, over where the timeline opens: put away first.
    await opens.tap();
    await expect(popover).toHaveCount(0);
    await page.getByRole("application").focus();
    await page.keyboard.press("Alt+KeyB");
    await expect(timeline(page)).toBeVisible();
    const chip = timeline(page).locator(".film-chip");
    await expect(chip).toBeVisible();
    const chipBox = (await chip.boundingBox())!;
    expect(chipBox.width).toBeLessThan(400);
    await chip.tap();
    const choose = page.getByRole("dialog", { name: CHOOSE_DIALOG });
    await choose.getByRole("button", { name: /Tutorial/ }).tap();
    await expect(choose).toHaveCount(0);
    await expect(timeline(page).locator(".block")).toHaveCount(7);
  });
});
