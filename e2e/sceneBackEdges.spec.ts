import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  camera,
  focusBoard,
  openBoard,
  sceneElements,
  waitForCameraLanded,
  type SceneElement,
} from "./board.ts";
import { checkbox, openLibrary, plusTile, tiles } from "./library.ts";
import { drawnPicture } from "./pictures.ts";
import {
  SAID,
  about,
  astray,
  back,
  board,
  frame,
  noteOf,
  picture,
  placeOf,
  pressMiddle,
  selection,
  together,
  turner,
  words,
} from "./sceneCards.ts";

/**
 * The back of a scene where it is hard (`docs/reference/flip.md`): two fingers, gone close
 * to, a scene in a scene, words with no room or no scene left, and every show having the
 * front. What a card is on an ordinary day is `sceneBack.spec.ts`.
 */

const alive = async (page: Page) =>
  (await sceneElements(page))
    .filter((element) => !element.isDeleted)
    .map((element) => element.id)
    .sort();

const notice = (page: Page) => page.locator(".image-notice");

const zoomTo = (page: Page, id: string, factor: number) =>
  page.evaluate(
    ([id, factor]) => {
      const engine = window.__drawEngine!;
      const box = engine.sceneBoxes().find((each) => each.id === id)!;
      engine.zoomAt(box.x + box.width * 0.6, box.y + box.height * 0.6, factor as number);
    },
    [id, factor] as const,
  );

/** How much of the field's first line is off the window, on its worst side. */
const firstLineOff = (page: Page, name: string) =>
  words(page, name).evaluate((field) => {
    const { left, top } = field.getBoundingClientRect();
    return Math.max(-left, -top, left + 40 - innerWidth, top + 20 - innerHeight);
  });

test.describe("two fingers", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("on a card are a zoom and no click, though the first of them hardly moves", async ({
    page,
  }) => {
    await openBoard(page, "e2e", { scene: board() });
    await page.evaluate(() => window.__drawEngine!.zoomToFitScene("one"));
    await waitForCameraLanded(page);
    await turner(page, "Intro").tap();
    await expect(words(page, "Intro")).toBeVisible();
    await expect(page.locator(".card[data-way]")).toHaveCount(0);
    const at = await placeOf(page, "one");
    const x = at.left + at.x + at.width / 2;
    const y = at.top + at.y + at.height / 2;
    const from = (await camera(page)).scale;
    const client = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", ...points: number[]) =>
      client.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: points.map((dx, id) => ({ x: x + dx, y, id })),
      });
    await touch("touchStart", -30);
    await touch("touchStart", -30, 30);
    for (let i = 1; i <= 8; i++) await touch("touchMove", -30 + (i % 2) * 2, 30 + i * 5);
    await touch("touchEnd");
    await expect.poll(async () => (await camera(page)).scale).toBeGreaterThan(from * 1.2);
    // Writing begins a moment after the lift: long enough for it to have begun.
    await page.waitForTimeout(300);
    await expect(words(page, "Intro")).not.toBeFocused();
    expect(await selection(page)).toEqual([]);
  });
});

test.describe("a scene in a scene", () => {
  const nested = () => [
    frame("outer", "Outer", 460, { width: 600, height: 380 }),
    frame("inner", "Inner", 560, { y: 340, width: 260, height: 160, frameId: "outer" }),
    { ...picture("inner", 600), id: "dot", y: 380, width: 80, height: 60 },
  ];

  test("is under the card of the one it is in, with what it holds: Delete takes none of it", async ({
    page,
  }) => {
    const opened = await openBoard(page, "e2e", { scene: nested() });
    await focusBoard(opened);
    await page.evaluate(() => window.__drawEngine!.select(["dot"]));
    await turner(page, "Outer").click();
    await expect(back(page, "Outer")).toBeVisible();
    expect(await selection(page)).toEqual([]);
    await page.keyboard.press("Delete");
    expect(await alive(page)).toEqual(["dot", "inner", "outer"]);
  });

  test("has no button on the back of the other, and its own card is under it too", async ({
    page,
  }) => {
    await openBoard(page, "e2e", { scene: nested() });
    await turner(page, "Inner").click();
    await expect(back(page, "Inner")).toBeVisible();
    await turner(page, "Outer").click();
    await expect(back(page, "Outer")).toBeVisible();
    await expect(turner(page, "Inner")).toHaveCount(0);
    await expect(back(page, "Inner")).toHaveCount(0);
    await turner(page, "Outer").click();
    await expect(back(page, "Inner"), "as she left it").toBeVisible();
  });
});

test.describe("her words are where she sees them", () => {
  for (const factor of [8, 30]) {
    test(`with the scene gone close to, ${factor} times its size`, async ({ page }) => {
      await openBoard(page, "e2e", { scene: board() });
      await turner(page, "Intro").click();
      await zoomTo(page, "one", factor);
      await expect.poll(() => astray(page, "one")).toBeLessThan(1);
      await expect.poll(() => firstLineOff(page, "Intro")).toBeLessThan(0);
      await page.mouse.click(700, 420);
      await expect(words(page, "Intro")).toBeFocused();
      await page.keyboard.type(" Really?");
      await expect.poll(() => firstLineOff(page, "Intro")).toBeLessThan(0);
      await expect(words(page, "Intro")).toHaveValue(`${SAID} Really?`);
      // Still where she was: nothing had to be gone to.
      expect((await camera(page)).scale).toBeCloseTo(factor, 5);
    });
  }

  test("with the card half off the window: a click brings it in", async ({ page }) => {
    await openBoard(page, "e2e", { scene: board() });
    await turner(page, "Intro").click();
    const at = await placeOf(page, "one");
    await page.evaluate((by) => window.__drawEngine!.panBy(by, 0), -at.x - 160);
    await expect.poll(async () => (await placeOf(page, "one")).x).toBeLessThan(-100);
    await expect.poll(() => astray(page, "one")).toBeLessThan(1);
    const now = await placeOf(page, "one");
    await page.mouse.click(now.left + now.x + 290, now.top + now.y + 80);
    await expect(words(page, "Intro")).toBeFocused();
    await expect.poll(() => firstLineOff(page, "Intro")).toBeLessThan(0);
  });
});

test.describe("words with no room", () => {
  test("a long sentence says that there is more of it, and a short one does not", async ({
    page,
  }) => {
    const [first, ...rest] = board();
    const note = "The sea is blue because of light. ".repeat(147);
    await openBoard(page, "e2e", { scene: [{ ...first!, scene: { note } }, ...rest] });
    await turner(page, "Intro").click();
    await turner(page, "Beach").click();
    const more = (id: string) => page.locator(`[data-back="${id}"] textarea[data-more]`);
    await expect(more("one")).toHaveCount(1);
    await expect(more("two")).toHaveCount(0);
    expect(await more("one").evaluate((field) => getComputedStyle(field).maskImage)).toContain(
      "gradient",
    );
    // Writing on it she scrolls, and sees all of it.
    await pressMiddle(page, "one");
    expect(await words(page, "Intro").evaluate((f) => getComputedStyle(f).maskImage)).toBe("none");
  });

  test("words that are read from the right are set from the right, on a small card too", async ({
    page,
  }) => {
    const [first, ...rest] = board();
    const note = "لماذا البحر أزرق؟ (why?)";
    await openBoard(page, "e2e", { scene: [{ ...first!, scene: { note } }, ...rest] });
    await turner(page, "Intro").click();
    await expect(words(page, "Intro")).toHaveCSS("direction", "rtl");
    // As they are typed, too, where a question stood until then.
    await turner(page, "Beach").click();
    await words(page, "Beach").fill("لماذا");
    await expect(words(page, "Beach")).toHaveCSS("direction", "rtl");
    await page.evaluate(() => window.__drawEngine!.zoomAt(600, 300, 0.5));
    await expect(page.locator('[data-back="one"] .first')).toHaveCSS("direction", "rtl");
  });
});

test("the field's own undo knows only what was typed since the board's", async ({ page }) => {
  await openBoard(page, "e2e", { scene: board() });
  await turner(page, "Intro").click();
  await pressMiddle(page, "one");
  const field = words(page, "Intro");
  await expect(field).toBeFocused();
  await page.keyboard.type(" Why?");
  await page.keyboard.press("Enter");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(field).toHaveValue(SAID);
  await expect(field).toBeFocused();
  await page.keyboard.type(" Is i");
  // A pause, in which Chromium begins another step of its undo.
  await page.waitForTimeout(400);
  await page.keyboard.type("t");
  await page.keyboard.press("Backspace");
  await page.keyboard.type(" deep?");
  const steps: string[] = [];
  while (steps.at(-1) !== SAID && steps.length < 20) {
    await page.keyboard.press("ControlOrMeta+z");
    steps.push(await field.inputValue());
  }
  // Nothing of the sentence the board took back comes up on the way. How many letters go at a
  // step is the browser's affair: it breaks a run of typing in two where there was a pause.
  expect(steps.at(-1)).toBe(SAID);
  for (const step of steps) {
    expect(step.startsWith(SAID), `"${step}" begins with what was kept`).toBe(true);
    expect(step).not.toContain("Why?");
  }
  // Nor is it further back, where the browser's own Edit menu would go and no key does.
  await page.evaluate(() => document.execCommand("undo"));
  expect(await field.inputValue()).toBe(SAID);
  await page.keyboard.press("ControlOrMeta+Shift+z");
  expect(await field.inputValue()).toContain(SAID);
  expect(await noteOf(page, "one")).toBe(SAID);
});

test.describe("words with no scene", () => {
  test("that waited for one somebody deletes: she is told, and has them back to copy", async ({
    page,
    browser,
  }) => {
    const { colleague, close } = await together(page, browser);
    await focusBoard(colleague);
    await colleague.page.evaluate(() => window.__drawEngine!.select(["one"]));
    await turner(page, "Intro").click();
    await expect(back(page, "Intro")).toContainText("has this scene");
    await words(page, "Intro").fill("My whole sentence.");
    await words(page, "Intro").press("Enter");
    await about(page, "Intro").fill("And a boat.");
    await about(page, "Intro").press("Escape");
    // Still holding it.
    await colleague.page.keyboard.press("Delete");
    await expect(turner(page, "Intro")).toHaveCount(0);
    expect(await alive(page)).toEqual(await alive(colleague.page));
    await expect(notice(page)).toContainText("My whole sentence.");
    await expect(notice(page), "both parts of what she wrote").toContainText("And a boat.");
    await expect(notice(page).getByRole("button", { name: "Copy them" })).toBeVisible();
    await expect(page.locator('[role="application"]')).toBeFocused();
    await close();
  });

  test("that she was still typing when it was deleted: the same", async ({ page, browser }) => {
    const { colleague, close } = await together(page, browser);
    await turner(page, "Intro").click();
    await pressMiddle(page, "one");
    await page.keyboard.type(" And more");
    await page.evaluate(() => window.__drawEngine!.clearSelection());
    await focusBoard(colleague);
    await expect
      .poll(async () => {
        await colleague.page.evaluate(() => window.__drawEngine!.select(["one"]));
        await colleague.page.keyboard.press("Delete");
        return alive(colleague.page);
      })
      .not.toContain("one");
    await expect(notice(page)).toContainText("And more");
    await expect(page.locator('[role="application"]')).toBeFocused();
    await close();
  });

  test("are kept as the card goes, in a browser that says nothing of the field it takes away", async ({
    page,
  }) => {
    await openBoard(page, "e2e", { scene: board() });
    await turner(page, "Intro").click();
    await pressMiddle(page, "one");
    // Firefox tells a field that is taken off the page nothing. Chromium says `blur`.
    await page.evaluate(() =>
      window.addEventListener(
        "blur",
        (event) =>
          (event.target as Element).matches?.("textarea") && event.stopImmediatePropagation(),
        true,
      ),
    );
    await words(page, "Intro").fill("Half a tho");
    await turner(page, "Intro").click();
    await expect(back(page, "Intro")).toHaveCount(0);
    expect(await noteOf(page, "one")).toBe("Half a tho");
  });
});

test.describe("the small picture of the front", () => {
  /** How many of its dots are mostly of one colour, in tenths of it. */
  const share = (page: Page, colour: "red" | "green") =>
    page.locator('[data-picture="one"]').evaluate((picture: HTMLCanvasElement, colour) => {
      if (picture.hidden || picture.width === 0) return -1;
      const { data } = picture.getContext("2d")!.getImageData(0, 0, picture.width, picture.height);
      let dots = 0;
      for (let i = 0; i < data.length; i += 4) {
        const [red, green] = [data[i]!, data[i + 1]!];
        if (colour === "red" ? red > 200 && green < 80 : green > 150 && red < 80) dots += 1;
      }
      return Math.round((dots * 40) / data.length);
    }, colour);

  const overlapping = () => [
    frame("one", "Intro", 460),
    { ...picture("one", 460), width: 160, backgroundColor: "#00c000", strokeColor: "#00c000" },
    // As an item of the library lands: over the scene it was made from.
    frame("two", "Beach", 540, { y: 260 }),
    { ...picture("two", 540), y: 260 },
  ];

  test("has what is drawn in it, and nothing of a scene that lies over it", async ({ page }) => {
    await openBoard(page, "e2e", { scene: overlapping() });
    await page.evaluate(() => window.__drawEngine!.select(["one"]));
    await page.keyboard.press("Alt+r");
    await expect.poll(() => share(page, "green")).toBe(5);
    expect(await share(page, "red")).toBe(0);
  });

  test("is there for a scene turned over while part of it is off the window", async ({ page }) => {
    await openBoard(page, "e2e", { scene: overlapping() });
    await page.evaluate(() => {
      window.__drawEngine!.select(["one"]);
      window.__drawEngine!.panBy(0, -300);
    });
    await page.keyboard.press("Alt+r");
    await expect.poll(() => share(page, "green")).toBe(5);
    // And it is the drawing as it is now.
    await page.evaluate(() => {
      window.__drawEngine!.select(["drawing-one"]);
      window.__drawEngine!.deleteSelection();
    });
    await expect.poll(() => share(page, "green")).toBe(0);
  });

  test("has an image in it that is off the window", async ({ page }) => {
    const dataUrl = await drawnPicture(page, { width: 1600, height: 2000 }, [], [], "#00c000");
    const image = { ...picture("one", -200), type: "image", width: 160, dataUrl } as SceneElement;
    await openBoard(page, "e2e", { scene: [frame("one", "Intro", -200), image] });
    await page.evaluate(() => window.__drawEngine!.select(["one"]));
    await page.keyboard.press("Alt+r");
    await expect.poll(() => share(page, "green")).toBe(5);
  });

  test("is painted again when the typeface of its words arrives", async ({ page }) => {
    let arrives = (): void => {};
    const sent = new Promise<void>((done) => (arrives = done));
    await page.route("**/fonts/Oswald/*.woff2", async (route) => {
      await sent;
      await route.continue();
    });
    const title = {
      ...picture("one", 470),
      type: "text",
      y: 300,
      width: 280,
      height: 60,
      text: "WIDE WORDS",
      fontSize: 48,
      fontFamily: 2,
      lineHeight: 1.15,
      textAlign: "left",
      verticalAlign: "top",
    } as SceneElement;
    await openBoard(page, "e2e", { scene: [frame("one", "Intro", 460), title] });
    await page.evaluate(() => {
      window.__drawEngine!.select(["drawing-one"]);
      window.__drawEngine!.setFontFamily(60);
      window.__drawEngine!.select(["one"]);
    });
    await page.keyboard.press("Alt+r");
    const small = page.locator('[data-picture="one"]');
    const painted = () => small.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
    await expect(small).toBeVisible();
    await page.waitForTimeout(600);
    const without = await painted();
    const face = () =>
      page.evaluate(() =>
        [...document.fonts].some(
          (face) => face.family.includes("Oswald") && face.status === "loaded",
        ),
      );
    expect(await face()).toBe(false);
    arrives();
    await expect.poll(face).toBe(true);
    await expect.poll(painted).not.toBe(without);
  });
});

test.describe("a line drawn beside a scene's name", () => {
  test("is where it was to a press: the button is not in its way, until it is gone", async ({
    page,
  }) => {
    await openBoard(page, "e2e", { scene: board() });
    await expect(turner(page, "Intro")).toBeVisible();
    const button = (await turner(page, "Intro").boundingBox())!;
    const x = button.x + button.width / 2;
    const y = button.y + button.height / 2;
    await page.keyboard.press("l");
    await page.mouse.move(x, y - 60);
    await page.mouse.down();
    await page.mouse.move(x, y + 60, { steps: 5 });
    await page.mouse.up();
    await expect(turner(page, "Intro")).toHaveCount(0);
    await expect(turner(page, "Beach"), "the other has its own").toBeVisible();
    await page.keyboard.press("Escape");
    expect(await selection(page)).toEqual([]);
    await page.mouse.click(x, y);
    const line = (await sceneElements(page)).find((element) => element.type === "line")!;
    expect(await selection(page)).toEqual([line.id]);
    await expect(back(page, "Intro")).toHaveCount(0);

    // A key turns it still, and turned over it has the button to go back.
    await page.evaluate(() => window.__drawEngine!.select(["one"]));
    await page.keyboard.press("Alt+r");
    await expect(turner(page, "Intro")).toHaveAttribute("aria-pressed", "true");
    await turner(page, "Intro").click();
    await expect(turner(page, "Intro")).toHaveCount(0);

    await page.evaluate((id) => window.__drawEngine!.select([id]), line.id);
    await page.keyboard.press("Delete");
    await expect(turner(page, "Intro")).toBeVisible();
  });

  test("is past the button seen from further off, and the button comes back", async ({ page }) => {
    await openBoard(page, "e2e", {
      scene: [
        ...board(),
        { ...picture("one", 460), id: "over", frameId: null, y: 200, width: 60, height: 39 },
      ] as SceneElement[],
    });
    await expect(turner(page, "Beach")).toBeVisible();
    await expect(turner(page, "Intro")).toHaveCount(0);
    await zoomTo(page, "one", 0.5);
    await expect(turner(page, "Intro")).toBeVisible();
  });
});

test.describe("a colleague's hand", () => {
  test("moves the card while they drag its scene, and as they resize it", async ({
    page,
    browser,
  }) => {
    const { colleague, close } = await together(page, browser);
    await turner(page, "Intro").click();
    await expect(back(page, "Intro")).toBeVisible();
    const mouse = colleague.page.mouse;
    const from = await placeOf(colleague.page, "one");
    await mouse.move(from.left + from.x - 1, from.top + from.y + 100);
    await mouse.down();
    await mouse.move(from.left + from.x + 60, from.top + from.y + 160, { steps: 6 });
    await expect.poll(async () => (await placeOf(page, "one")).x - from.x).toBeGreaterThan(40);
    await expect.poll(() => astray(page, "one")).toBeLessThan(1);
    await mouse.up();
    const at = await placeOf(colleague.page, "one");
    await mouse.move(at.left + at.x + at.width + 8, at.top + at.y + at.height + 8);
    await mouse.down();
    await mouse.move(at.left + at.x + at.width + 60, at.top + at.y + at.height + 50, { steps: 6 });
    await expect
      .poll(async () => (await placeOf(page, "one")).width - at.width)
      .toBeGreaterThan(30);
    await expect.poll(() => astray(page, "one")).toBeLessThan(1);
    await mouse.up();
    await close();
  });
});

test.describe("beside the library", () => {
  test("words still being typed on a card are in the scene it keeps", async ({ page }) => {
    await openBoard(page, "e2e", { scene: board() });
    await openLibrary(page);
    await turner(page, "Intro").click();
    await pressMiddle(page, "one");
    const field = words(page, "Intro");
    await expect(field).toBeFocused();
    await field.fill("Half a tho");
    // The tile leaves the keys where they are: nothing has told the field to keep its words.
    await plusTile(page).click();
    await expect(tiles(page)).toHaveCount(1);
    await tiles(page).first().click();
    const notes = async () =>
      (await sceneElements(page))
        .filter((element) => element.type === "frame" && element.id !== "two")
        .map((element) => element.scene?.note);
    await expect.poll(notes).toEqual(["Half a tho", "Half a tho"]);
  });

  test("they are in it when the scene's own menu keeps it, too", async ({ page }) => {
    await openBoard(page, "e2e", { scene: board() });
    await openLibrary(page);
    await turner(page, "Intro").click();
    await pressMiddle(page, "one");
    const field = words(page, "Intro");
    await expect(field).toBeFocused();
    await field.fill("Half a tho");
    // On the line over the field, which is the card's and not a field's.
    const { x, y, left, top } = await placeOf(page, "one");
    await page.mouse.click(left + x + 160, top + y + 20, { button: "right" });
    await page.getByRole("menuitem", { name: "Add to library" }).click();
    await expect(tiles(page)).toHaveCount(1);
    await tiles(page).first().click();
    const notes = async () =>
      (await sceneElements(page))
        .filter((element) => element.type === "frame" && element.id !== "two")
        .map((element) => element.scene?.note);
    await expect.poll(notes).toEqual(["Half a tho", "Half a tho"]);
  });

  test("Escape lets go of what is chosen in it, then turns the scene back", async ({ page }) => {
    const opened = await openBoard(page, "e2e", { scene: board() });
    await openLibrary(page);
    await page.evaluate(() => window.__drawEngine!.select(["one"]));
    await plusTile(page).click();
    await expect(tiles(page)).toHaveCount(1);
    // What was said of it is the first thing an Escape puts away.
    await page.keyboard.press("Escape");
    await expect(notice(page)).toHaveCount(0);
    await turner(page, "Intro").click();
    await expect(back(page, "Intro")).toBeVisible();
    await checkbox(page, 1).check();
    await focusBoard(opened);
    // The pointer is over the panel, where the chosen one is.
    await checkbox(page, 1).hover();
    await page.keyboard.press("Escape");
    await expect(checkbox(page, 1)).not.toBeChecked();
    await expect(back(page, "Intro"), "one thing a press").toBeVisible();
    await page.keyboard.press("Escape");
    await expect(back(page, "Intro")).toHaveCount(0);
  });
});
