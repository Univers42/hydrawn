import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  OPEN_CANVAS,
  camera,
  focusBoard,
  openBoard,
  patchedElements,
  pickTool,
  sceneElements,
  waitForCameraLanded,
  wheelAt,
} from "./board.ts";
import {
  SAID,
  about,
  aboutOf,
  astray,
  back,
  board,
  frame,
  noteOf,
  openScenes,
  placeOf,
  pressMiddle,
  selection,
  together,
  turner,
  words,
} from "./sceneCards.ts";

/**
 * A scene is a card: its drawing on the front, what is said over it on the back
 * (`docs/reference/flip.md`). Turned by the button beside its name, where it stands; its
 * words are the Script section's, written on either; which cards are turned is this page's
 * for this visit, and no part of the drawing.
 *
 * Where a card is comes from the engine (`sceneBoxes`), and that is what a card is measured
 * against here. `/v1/**` is stubbed (`openBoard`).
 */

test.describe("one card", () => {
  test("the button by a scene's name turns it over, and back", async ({ page }) => {
    await openBoard(page, "e2e", { scene: board() });
    const button = turner(page, "Intro");
    await expect(button).toHaveAttribute("aria-pressed", "false");
    // By the name: under the top of the frame's label, and not past the frame.
    const place = await placeOf(page, "one");
    const at = (await button.boundingBox())!;
    expect(at.y + at.height).toBeLessThanOrEqual(place.top + place.y + 1);
    expect(at.x).toBeGreaterThanOrEqual(place.left + place.x + place.nameWidth);

    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(words(page, "Intro")).toHaveValue(SAID);
    const card = back(page, "Intro");
    await expect(card).toContainText("1");
    await expect(card).toContainText("Intro");
    await expect(card).toContainText(/\d\.\d s/);
    await expect(card).toContainText("No voice yet");
    await expect(back(page, "Beach")).toHaveCount(0);

    await button.click();
    await expect(card).toHaveCount(0);
    await expect(button).toHaveAttribute("aria-pressed", "false");
  });

  test("Escape turns it back before it does anything else to the board", async ({ page }) => {
    const opened = await openBoard(page, "e2e", { scene: board() });
    await focusBoard(opened);
    await turner(page, "Intro").click();
    await expect(back(page, "Intro")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(back(page, "Intro")).toHaveCount(0);
  });

  test("Alt+R turns the selected scene, and the palette and its menu have it too", async ({
    page,
  }) => {
    const opened = await openBoard(page, "e2e", { scene: board() });
    await page.evaluate(() => window.__drawEngine!.select(["two"]));
    await focusBoard(opened);
    await page.evaluate(() => window.__drawEngine!.select(["two"]));
    await page.keyboard.press("Alt+r");
    await expect(back(page, "Beach")).toBeVisible();
    await page.keyboard.press("Alt+r");
    await expect(back(page, "Beach")).toHaveCount(0);

    await page.keyboard.press("ControlOrMeta+/");
    await page.keyboard.type("turn this scene");
    await page.keyboard.press("Enter");
    await expect(back(page, "Beach")).toBeVisible();

    // The menu of the card itself: a right-click on it is on the scene, not on its drawing.
    await pressMiddle(page, "two", { button: "right" });
    await page.getByRole("menuitem", { name: "Show the front of this scene" }).click();
    await expect(back(page, "Beach")).toHaveCount(0);
    expect(await selection(page)).toEqual(["two"]);
  });

  test("what is said is text, whatever is written in it", async ({ page }) => {
    const nasty = '<img src=x onerror="window.__ran = true"><b>bold</b>';
    const [first, ...rest] = board();
    await openBoard(page, "e2e", { scene: [{ ...first!, scene: { note: nasty } }, ...rest] });
    await turner(page, "Intro").click();
    await expect(words(page, "Intro")).toHaveValue(nasty);
    await expect(back(page, "Intro").locator("img, b")).toHaveCount(0);
    expect(await page.evaluate(() => (window as { __ran?: boolean }).__ran)).toBeUndefined();
  });
});

test.describe("writing on it", () => {
  test("a click in the middle writes, and the Script section says the same", async ({ page }) => {
    await openBoard(page, "e2e", { scene: board() });
    await turner(page, "Beach").click();
    const field = words(page, "Beach");
    await expect(field).toHaveAttribute("placeholder", "What is said here?");
    await pressMiddle(page, "two");
    await expect(field).toBeFocused();
    await page.keyboard.type("Look at the waves!");
    await page.keyboard.press("Enter");
    // Kept, and still in it: a sentence has no line breaks.
    await expect(field).toBeFocused();
    expect(await noteOf(page, "two")).toBe("Look at the waves!");
    await expect(field).toHaveValue("Look at the waves!");

    await page.keyboard.press("Escape");
    await expect(field).not.toBeFocused();
    await expect(back(page, "Beach")).toBeVisible();
    await openScenes(page);
    const script = page.getByRole("dialog", { name: "Board" }).getByRole("textbox", { name: /2/ });
    await expect(script).toHaveValue("Look at the waves!");

    // The other way: a sentence of the Script section is on the back.
    await script.fill("Two waves.");
    await script.press("Enter");
    await expect(field).toHaveValue("Two waves.");
  });

  test("one undo takes the words back, and no card turns for it", async ({ page }) => {
    const opened = await openBoard(page, "e2e", { scene: board() });
    await turner(page, "Intro").click();
    await pressMiddle(page, "one");
    await words(page, "Intro").fill("Why is the sea blue?");
    await page.keyboard.press("Escape");
    expect(await noteOf(page, "one")).toBe("Why is the sea blue?");
    await focusBoard(opened);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(words(page, "Intro")).toHaveValue(SAID);
    expect(await noteOf(page, "one")).toBe(SAID);
    await expect(back(page, "Intro")).toBeVisible();
  });

  test("Enter on a selected card writes, and an undo with nothing typed is the board's", async ({
    page,
  }) => {
    const opened = await openBoard(page, "e2e", { scene: board() });
    await turner(page, "Intro").click();
    await focusBoard(opened);
    await page.evaluate(() => window.__drawEngine!.select(["one"]));
    await page.keyboard.press("Enter");
    const field = words(page, "Intro");
    await expect(field).toBeFocused();
    await page.keyboard.type(" Why?");
    await page.keyboard.press("Enter");
    expect(await noteOf(page, "one")).toBe(`${SAID} Why?`);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(field).toHaveValue(SAID);
    expect(await noteOf(page, "one")).toBe(SAID);
  });

  test("words left unfinished are kept when the card is turned", async ({ page }) => {
    await openBoard(page, "e2e", { scene: board() });
    await turner(page, "Intro").click();
    await pressMiddle(page, "one");
    await words(page, "Intro").fill("Half a tho");
    await turner(page, "Intro").click();
    await expect(back(page, "Intro")).toHaveCount(0);
    expect(await noteOf(page, "one")).toBe("Half a tho");
  });
});

test.describe("what it shows", () => {
  test("is written under what is said, on as many lines as she likes, and is one step", async ({
    page,
  }) => {
    const opened = await openBoard(page, "e2e", { scene: board() });
    await turner(page, "Intro").click();
    const field = about(page, "Intro");
    await expect(field).toHaveAttribute("placeholder", "What happens here? What is there to draw?");
    const { x, y, width, height } = (await field.boundingBox())!;
    await page.mouse.click(x + width / 2, y + height / 2);
    await expect(field).toBeFocused();
    await page.keyboard.type("The girl points.");
    await page.keyboard.press("Enter");
    await page.keyboard.type("A small boat.");
    await page.keyboard.press("Escape");
    await expect(field).not.toBeFocused();
    expect(await aboutOf(page, "one")).toBe("The girl points.\nA small boat.");
    // What is said is as it was, and so is how long it takes to say.
    expect(await noteOf(page, "one")).toBe(SAID);
    await expect(words(page, "Intro")).toHaveValue(SAID);

    await focusBoard(opened);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(field).toHaveValue("");
    expect(await aboutOf(page, "one")).toBe("");
    await page.keyboard.press("ControlOrMeta+Shift+z");
    await expect(field).toHaveValue("The girl points.\nA small boat.");
  });

  test("is a Tab away from what is said, and is what a small card has when nothing is", async ({
    page,
  }) => {
    await openBoard(page, "e2e", { scene: board() });
    await turner(page, "Beach").click();
    await pressMiddle(page, "two");
    await expect(words(page, "Beach")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(about(page, "Beach")).toBeFocused();
    await page.keyboard.type("Two waves");
    await expect(about(page, "Beach")).toHaveValue("Two waves");
    await page.keyboard.press("Escape");
    await page.evaluate(() => window.__drawEngine!.zoomAt(600, 300, 0.5));
    await expect(page.locator('[data-back="two"]')).toHaveAttribute("data-detail", "words");
    await expect(page.locator('[data-back="two"]')).toContainText("Two waves");
  });

  test("waits, as what is said does, while a colleague has the scene", async ({
    page,
    browser,
  }) => {
    const { host, colleague, close } = await together(page, browser);
    await focusBoard(host);
    await page.evaluate(() => window.__drawEngine!.select(["one"]));
    await turner(colleague.page, "Intro").click();
    await expect(back(colleague.page, "Intro")).toContainText("Ana has this scene");
    await about(colleague.page, "Intro").fill("Draw it blue");
    await about(colleague.page, "Intro").press("Escape");
    await expect(about(colleague.page, "Intro")).toHaveValue("Draw it blue");
    expect(await aboutOf(colleague.page, "one")).toBe("");
    await page.evaluate(() => window.__drawEngine!.clearSelection());
    await expect.poll(() => aboutOf(page, "one")).toBe("Draw it blue");
    await close();
  });
});

test.describe("its look", () => {
  const corner = (page: Page, id: string) =>
    page
      .locator(`[data-back="${id}"]`)
      .evaluate((card) => parseFloat(getComputedStyle(card).borderTopLeftRadius));

  test("has the corners of its frame, at any zoom", async ({ page }) => {
    const [first, ...rest] = board();
    await openBoard(page, "e2e", { scene: [{ ...first!, roundness: 8 }, ...rest] });
    await turner(page, "Intro").click();
    await turner(page, "Beach").click();
    const { radius } = await placeOf(page, "one");
    expect(radius).toBeGreaterThan(2);
    expect(await corner(page, "one")).toBeCloseTo(radius, 1);
    expect(await corner(page, "two"), "a square frame's").toBe(0);
    await page.evaluate(() => window.__drawEngine!.zoomAt(600, 300, 0.5));
    await expect.poll(() => corner(page, "one")).toBeCloseTo(radius / 2, 1);
  });

  test("has a small picture of its front, which follows the drawing", async ({ page }) => {
    await openBoard(page, "e2e", { scene: board() });
    await turner(page, "Intro").click();
    const small = page.locator('[data-back="one"] canvas[data-picture]');
    await expect(small).toBeVisible();
    await expect(page.locator(".card[data-way]"), "at rest").toHaveCount(0);
    const middle = () =>
      small.evaluate((canvas: HTMLCanvasElement) => {
        const at = canvas.getContext("2d")!;
        return [...at.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data];
      });
    expect(await middle()).toEqual([255, 0, 0, 255]);
    const { width, height } = (await small.boundingBox())!;
    expect(width / height).toBeCloseTo(320 / 200, 1);
    expect(width).toBeLessThan(140);
    // As it is now, and not as it was when the scene was turned.
    await page.evaluate(() => {
      const engine = window.__drawEngine!;
      engine.select(["drawing-one"]);
      engine.applyStyle({ backgroundColor: "#0000ff" });
      engine.clearSelection();
    });
    await expect.poll(middle).toEqual([0, 0, 255, 255]);
  });
});

test.describe("all of them", () => {
  test("one command turns every scene over and back, and leaves the one she turned", async ({
    page,
  }) => {
    await openBoard(page, "e2e", { scene: board() });
    await turner(page, "Beach").click();
    await page.keyboard.press("ControlOrMeta+/");
    await page.keyboard.type("turn all scenes");
    await page.keyboard.press("Enter");
    await expect(back(page, "Intro")).toBeVisible();
    await expect(back(page, "Beach")).toBeVisible();

    // The same from the Scenes section, which now offers the way back.
    await openScenes(page);
    await page.getByRole("button", { name: "Show the front of all scenes" }).click();
    await expect(back(page, "Intro")).toHaveCount(0);
    await expect(back(page, "Beach")).toBeVisible();
    await page.getByRole("button", { name: "Show the back of all scenes" }).click();
    await expect(back(page, "Intro")).toBeVisible();
  });
});

test.describe("hers alone", () => {
  test("turning writes nothing, and a show has the front", async ({ page }) => {
    await openBoard(page, "e2e", { scene: board() });
    const before = JSON.stringify(await sceneElements(page));
    await turner(page, "Intro").click();
    await expect(back(page, "Intro")).toBeVisible();
    expect(JSON.stringify(await sceneElements(page))).toBe(before);
    await page.keyboard.press("ControlOrMeta+Alt+p");
    await expect(page.getByRole("button", { name: "Exit presentation" })).toBeVisible();
    await expect(back(page, "Intro")).toHaveCount(0);
    await expect(turner(page, "Intro")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(back(page, "Intro")).toBeVisible();
    // Longer than an autosave waits.
    await page.waitForTimeout(1500);
    expect(await patchedElements(page)).toEqual([]);
  });

  test("a colleague sees the drawing, and has the scene she writes on", async ({
    page,
    browser,
  }) => {
    const { host, colleague, close } = await together(page, browser);
    await turner(page, "Intro").click();
    await pressMiddle(page, "one");
    await expect(words(page, "Intro")).toBeFocused();
    await expect(turner(colleague.page, "Intro")).toHaveAttribute("aria-pressed", "false");
    await expect(back(colleague.page, "Intro")).toHaveCount(0);

    // Theirs waits, as in the Script section, until she lets the scene go.
    await turner(colleague.page, "Intro").click();
    await expect(back(colleague.page, "Intro")).toContainText("Ana has this scene");
    await words(colleague.page, "Intro").fill("From the colleague");
    await words(colleague.page, "Intro").press("Enter");
    expect(await noteOf(colleague.page, "one")).toBe(SAID);
    await page.keyboard.press("Escape");
    await focusBoard(host);
    await page.evaluate(() => window.__drawEngine!.clearSelection());
    await expect(words(page, "Intro")).toHaveValue("From the colleague");
    await close();
  });
});

test.describe("it stays on its frame", () => {
  test("through a pan, a zoom, and in the middle of a drag", async ({ page }) => {
    const opened = await openBoard(page, "e2e", { scene: board() });
    await turner(page, "Intro").click();
    await expect(words(page, "Intro")).toBeVisible();
    await expect.poll(() => astray(page, "one")).toBeLessThan(1);
    await wheelAt(opened, { x: 700, y: 560 }, { x: 40, y: 30 });
    await expect.poll(() => astray(page, "one")).toBeLessThan(1);
    await page.evaluate(() => window.__drawEngine!.zoomAt(600, 300, 1.2));
    await expect.poll(() => astray(page, "one")).toBeLessThan(1);

    // By its edge, just outside the paper: the scene is taken, not a drawing under the card.
    const from = await placeOf(page, "one");
    const edge = { x: from.left + from.x - 2, y: from.top + from.y + from.height / 2 };
    await page.mouse.move(edge.x, edge.y);
    await page.mouse.down();
    await page.mouse.move(edge.x + 60, edge.y + 40, { steps: 5 });
    await expect.poll(async () => (await placeOf(page, "one")).x - from.x).toBeGreaterThan(40);
    await expect.poll(() => astray(page, "one")).toBeLessThan(1);
    await page.mouse.up();
    expect(await selection(page)).toEqual(["one"]);

    // By its corner, once it is selected.
    const now = await placeOf(page, "one");
    const corner = { x: now.left + now.x + now.width, y: now.top + now.y + now.height };
    await page.mouse.move(corner.x + 8, corner.y + 8);
    await page.mouse.down();
    await page.mouse.move(corner.x + 48, corner.y + 38, { steps: 5 });
    await expect
      .poll(async () => (await placeOf(page, "one")).width - now.width)
      .toBeGreaterThan(20);
    await expect.poll(() => astray(page, "one")).toBeLessThan(1);
    await page.mouse.up();
  });

  test("where the scenes are is read while one is dragged, and not while a pen draws", async ({
    page,
  }) => {
    // Nothing in it: a press on its edge is a press on the scene.
    const { box } = await openBoard(page, "e2e", { scene: [frame("one", "Intro", 460)] });
    await page.evaluate(() => {
      const counted = window as unknown as { __reads: number };
      const engine = window.__drawEngine!;
      counted.__reads = 0;
      const read = engine.sceneBoxes.bind(engine);
      engine.sceneBoxes = () => {
        counted.__reads += 1;
        return read();
      };
    });
    // Two frames on, so that what was asked for has been done; then the count starts again.
    const readsSince = () =>
      page.evaluate(async () => {
        const frame = () => new Promise((done) => requestAnimationFrame(done));
        await frame();
        await frame();
        const counted = window as unknown as { __reads: number };
        const reads = counted.__reads;
        counted.__reads = 0;
        return reads;
      });
    const movesFrom = async (x: number, y: number) => {
      for (let at = 1; at <= 12; at += 1) {
        await page.mouse.move(x + at * 5, y + at * 2);
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(done)));
      }
    };

    await pickTool(page, "Draw");
    const pen = { x: box.x + OPEN_CANVAS.left + 60, y: box.y + OPEN_CANVAS.bottom - 80 };
    await page.mouse.move(pen.x, pen.y);
    await page.mouse.down();
    await readsSince();
    await movesFrom(pen.x, pen.y);
    expect(await readsSince(), "during the stroke").toBe(0);
    await page.mouse.up();
    await expect.poll(readsSince, { message: "after the stroke" }).toBeGreaterThan(0);

    await pickTool(page, "Select");
    const { x, y, height, left, top } = await placeOf(page, "one");
    const edge = { x: left + x, y: top + y + height / 2 };
    await page.mouse.move(edge.x, edge.y);
    await page.mouse.down();
    await readsSince();
    await movesFrom(edge.x, edge.y);
    expect(await readsSince(), "while the scene is dragged").toBeGreaterThan(0);
    await page.mouse.up();
    expect((await placeOf(page, "one")).x, "the scene was dragged").toBeGreaterThan(x + 20);
  });

  test("a press on the card is on nothing that is under it", async ({ page }) => {
    await openBoard(page, "e2e", { scene: board() });
    await turner(page, "Intro").click();
    const before = JSON.stringify(await sceneElements(page));
    const place = await placeOf(page, "one");
    const x = place.left + place.x + 40;
    const y = place.top + place.y + 120;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 90, y + 30, { steps: 4 });
    await page.mouse.up();
    await page.mouse.dblclick(x, y);
    await page.keyboard.press("Escape");
    expect(JSON.stringify(await sceneElements(page))).toBe(before);
    expect(await selection(page)).toEqual(["one"]);
  });

  test("zoomed out it has its first words, then its number, and never small print", async ({
    page,
  }) => {
    await openBoard(page, "e2e", { scene: board() });
    await turner(page, "Intro").click();
    const card = page.locator('[data-back="one"]');
    const smallest = () =>
      card.evaluate((node) =>
        Math.min(
          ...[node, ...node.querySelectorAll("*")]
            .filter((each) =>
              [...each.childNodes].some(
                (child) => child.nodeType === 3 && child.textContent!.trim(),
              ),
            )
            .map((each) => parseFloat(getComputedStyle(each).fontSize)),
        ),
      );
    await expect(card).toHaveAttribute("data-detail", "whole");
    expect(await smallest()).toBeGreaterThanOrEqual(12);
    await page.evaluate(() => window.__drawEngine!.zoomAt(600, 300, 0.5));
    await expect(card).toHaveAttribute("data-detail", "words");
    await expect(card).toContainText("A little girl");
    expect(await smallest()).toBeGreaterThanOrEqual(12);
    await page.evaluate(() => window.__drawEngine!.zoomAt(600, 300, 0.4));
    await expect(card).toHaveAttribute("data-detail", "number");
    await expect(card).toHaveText("1");
    expect(await smallest()).toBeGreaterThanOrEqual(12);
    await page.evaluate(() => window.__drawEngine!.zoomAt(600, 300, 0.2));
    await expect(card).toHaveAttribute("data-detail", "blank");

    // Too small to write on: a click goes to it, and writes once it is there.
    const place = await placeOf(page, "one");
    await page.mouse.click(place.left + place.x + place.width / 2, place.top + place.y + 3);
    await expect(words(page, "Intro")).toBeFocused();
    await expect.poll(async () => (await camera(page)).scale).toBeGreaterThan(0.5);
    await expect(words(page, "Intro")).toBeFocused();
  });
});

test.describe("nothing gets lost", () => {
  test("what was selected in a scene is let go as it is turned: Delete takes nothing unseen", async ({
    page,
  }) => {
    const opened = await openBoard(page, "e2e", { scene: board() });
    await focusBoard(opened);
    await page.evaluate(() => window.__drawEngine!.select(["drawing-one", "drawing-two"]));
    await turner(page, "Intro").click();
    expect(await selection(page)).toEqual(["drawing-two"]);
    await page.keyboard.press("Delete");
    const left = (await sceneElements(page)).filter((element) => !element.isDeleted);
    expect(left.map((element) => element.id).sort()).toEqual(["drawing-one", "one", "two"]);
  });

  test("of two cards over each other, the one on top on the board is on top", async ({ page }) => {
    // The one on top is played first, and so is first in the page.
    const under = frame("under", "Under", 600, { pathStep: 2 });
    const over = frame("over", "Over", 460, { pathStep: 1 });
    await openBoard(page, "e2e", { scene: [under, over] });
    expect((await placeOf(page, "over")).step).toBe(1);
    await turner(page, "Under").click();
    await turner(page, "Over").click();
    await expect(back(page, "Over")).toBeVisible();
    // The cards take no pointer, which is what asks the page for the one on top.
    await page.addStyleTag({ content: "[data-back] { pointer-events: auto !important; }" });
    const { left, top, x, y } = await placeOf(page, "under");
    const onTop = () =>
      page.evaluate(
        ([x, y]) =>
          document.elementFromPoint(x!, y!)?.closest<HTMLElement>("[data-back]")?.dataset.back,
        [left + x + 40, top + y + 150],
      );
    await expect(page.locator(".card[data-way]")).toHaveCount(0);
    expect(await onTop()).toBe("over");
  });

  test("a very long word is broken and not cut, however small the card", async ({ page }) => {
    const [first, ...rest] = board();
    const note = "Antidisestablishmentarianism-supercalifragilisticexpialidocious!";
    await openBoard(page, "e2e", { scene: [{ ...first!, scene: { note } }, ...rest] });
    await turner(page, "Intro").click();
    const past = (inside: string) =>
      page
        .locator(`[data-back="one"] ${inside}`)
        .evaluate((node) => node.scrollWidth - node.clientWidth);
    expect(await past("textarea >> nth=0")).toBeLessThanOrEqual(0);
    await page.evaluate(() => window.__drawEngine!.zoomAt(600, 300, 0.5));
    await expect(page.locator('[data-back="one"]')).toHaveAttribute("data-detail", "words");
    expect(await past(".first")).toBeLessThanOrEqual(0);
  });

  test("the wheel moves the board under the words being written", async ({ page }) => {
    await openBoard(page, "e2e", { scene: board() });
    await turner(page, "Intro").click();
    await pressMiddle(page, "one");
    await expect(words(page, "Intro")).toBeFocused();
    const from = await placeOf(page, "one");
    // Moved, the mouse is over the field: it is the field that hears the wheel.
    const middle = { x: from.left + from.x + 160, y: from.top + from.y + 100 };
    await page.mouse.move(middle.x + 3, middle.y + 3);
    await expect
      .poll(() => page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, middle))
      .toBe("TEXTAREA");
    await page.mouse.wheel(30, 20);
    await expect.poll(async () => (await placeOf(page, "one")).x - from.x).toBeLessThan(-10);
    await expect.poll(() => astray(page, "one")).toBeLessThan(1);
    await expect(words(page, "Intro")).toBeFocused();
  });

  test("a scene deleted and brought back is as she left it, with one number on it", async ({
    page,
  }) => {
    const opened = await openBoard(page, "e2e", { scene: board() });
    await openScenes(page);
    await expect(page.locator(".path-badge")).toHaveCount(2);
    await turner(page, "Intro").click();
    // Its back says its number: the badge at its corner is the front's.
    await expect(page.locator(".path-badge")).toHaveCount(1);
    await focusBoard(opened);
    await page.evaluate(() => window.__drawEngine!.select(["one"]));
    await page.keyboard.press("Delete");
    await expect(turner(page, "Intro")).toHaveCount(0);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(back(page, "Intro")).toBeVisible();
    await expect(back(page, "Beach")).toHaveCount(0);
  });
});

test.describe("the turn", () => {
  test("goes about its upright, and is a fade for who wants less motion", async ({ page }) => {
    await openBoard(page, "e2e", { scene: board() });
    const running = () =>
      page.evaluate(() =>
        document
          .getAnimations()
          .map((each) => (each as CSSAnimation).animationName ?? "")
          .filter((name) => /turn|fade/.test(name))
          .map((name) => (name.includes("turn") ? "turn" : "fade")),
      );
    await page.evaluate(() => {
      // Read in the frame after the press: a quarter of a second is short for a test.
      (window as { __seen?: string[] }).__seen = [];
      const look = () => {
        for (const each of document.getAnimations())
          (window as { __seen?: string[] }).__seen!.push(
            (each as CSSAnimation).animationName ?? "",
          );
        requestAnimationFrame(look);
      };
      look();
    });
    const seen = () =>
      page.evaluate(() => [...new Set((window as { __seen?: string[] }).__seen!.splice(0))].join());
    await turner(page, "Intro").click();
    await expect.poll(seen).toMatch(/card-turn/);
    await expect.poll(running).toEqual([]);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await seen();
    await turner(page, "Intro").click();
    let fade = "";
    await expect.poll(async () => (fade += await seen())).toMatch(/card-fade/);
    expect(fade).not.toMatch(/card-turn/);
    await expect(back(page, "Intro")).toHaveCount(0);
  });

  test("is told to who hears the page", async ({ page }) => {
    await openBoard(page, "e2e", { scene: board() });
    await turner(page, "Intro").click();
    await expect(page.locator("[data-turn-said]")).toHaveText("Intro: what is said");
    await turner(page, "Intro").click();
    await expect(page.locator("[data-turn-said]")).toHaveText("Intro: the drawing");
  });
});

for (const [form, viewport] of [
  ["phone", { width: 390, height: 844 }],
  ["tablet", { width: 820, height: 1180 }],
] as const) {
  test.describe(`on a ${form}`, () => {
    test.use({ viewport, hasTouch: true, isMobile: true });

    test("a finger turns a scene, writes on it, and finds the same in its menu and rows", async ({
      page,
    }) => {
      await openBoard(page, "e2e", { scene: board() });
      await page.evaluate(() => window.__drawEngine!.zoomToFitScene("one"));
      await waitForCameraLanded(page);
      await expect(turner(page, "Intro")).toBeInViewport();
      // A finger's size: 44 px of it answer, whatever is seen of it.
      const hit = await turner(page, "Intro").evaluate((button) => {
        const { left, top, width, height } = button.getBoundingClientRect();
        const mine = (dx: number, dy: number) =>
          document.elementFromPoint(left + width / 2 + dx, top + height / 2 + dy) === button;
        return [mine(-21, 0), mine(21, 0), mine(0, -21), mine(0, 21)];
      });
      expect(hit).toEqual([true, true, true, true]);
      await turner(page, "Intro").tap();
      await expect(words(page, "Intro")).toHaveValue(SAID);

      const place = await placeOf(page, "one");
      const x = place.left + place.x + place.width / 2;
      const y = place.top + place.y + place.height / 2;
      await page.touchscreen.tap(x, y);
      await expect(words(page, "Intro")).toBeFocused();
      await words(page, "Intro").fill("With a finger.");
      await words(page, "Intro").press("Escape");
      expect(await noteOf(page, "one")).toBe("With a finger.");

      // Held down, it is the scene's menu and writes nothing.
      const finger = await page.context().newCDPSession(page);
      await finger.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x, y }],
      });
      await expect(page.getByRole("menu", { name: "Canvas menu" })).toBeVisible();
      await finger.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await expect(words(page, "Intro")).not.toBeFocused();
      await page.getByRole("menuitem", { name: "Show the front of this scene" }).tap();
      await expect(back(page, "Intro")).toHaveCount(0);
      await expect(words(page, "Intro")).toHaveCount(0);

      await page.getByRole("button", { name: "Scene", exact: true }).tap();
      await page.getByRole("button", { name: "Show the back of this scene", exact: true }).tap();
      await expect(back(page, "Intro")).toBeVisible();
    });
  });
}
