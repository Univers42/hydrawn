import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  OPEN_CANVAS,
  expectBesidePanel,
  focusBoard,
  openBoard,
  patchedElements,
  rectangleElement,
  sceneElements,
  selection,
  type SceneElement,
} from "./board.ts";
import { clickOn, editor, element, writeText, type BoardElement } from "./textBoard.ts";

/**
 * The font family row, as Excalidraw's FontPicker (`components/FontPicker/*@1118751f`):
 * three quick picks and a list of the families shipped, the board's own first, searched,
 * walked with the keys, a hovered family shown on the canvas before it is picked — and a
 * family's face loaded before any text is laid out in it.
 */

const AT = { x: OPEN_CANVAS.left + 120, y: OPEN_CANVAS.top + 120 };
const WORDS = "Wide words iiii";

const panel = (page: Page) => page.getByRole("complementary", { name: "Style inspector" });
const quickPicks = (page: Page) => panel(page).getByRole("radiogroup", { name: "Font family" });
const picker = (page: Page) => page.getByRole("dialog", { name: "Font picker" });

/** The width `words` measures at 20px in `family`, on a canvas of its own. */
function measured(page: Page, words: string, family: string): Promise<number> {
  return page.evaluate(
    ({ words, family }) => {
      const probe = document.createElement("canvas").getContext("2d")!;
      probe.font = `20px ${family}`;
      return probe.measureText(words).width;
    },
    { words, family },
  );
}

test("a family picked from the list is loaded, then the text is laid out in it", async ({
  page,
}) => {
  const board = await openBoard(page);
  const text = await writeText(board, AT, WORDS);
  await clickOn(board, text.id);
  await expect(quickPicks(page).getByRole("radio", { name: "Hand-drawn" })).toBeChecked();

  // Whether the face was in when the engine was told: laid out in a fallback first, a
  // label's shape would keep the growth (`actionProperties.tsx@1118751f:1302-1356`).
  await page.evaluate(() => {
    const engine = window.__drawEngine as unknown as { setFontFamily(id: number): void };
    const original = engine.setFontFamily.bind(engine);
    const seen: boolean[] = [];
    (window as unknown as { loadedWhenSet: boolean[] }).loadedWhenSet = seen;
    engine.setFontFamily = (id) => {
      seen.push(document.fonts.check('20px "Lilita One"'));
      original(id);
    };
  });

  await panel(page).getByRole("button", { name: "Show font picker" }).click();
  await expect(picker(page)).toBeVisible();
  const inScene = picker(page).getByRole("group", { name: "In this scene" });
  const available = picker(page).getByRole("group", { name: "Available fonts" });
  await expect(inScene.getByRole("button")).toHaveText(["Excalifont"]);
  // Label order, and none of the deprecated families the board does not use.
  await expect(available.getByRole("button")).toHaveText([
    "Comic Shanns",
    "League Gothic",
    "Lilita One",
    "Nunito",
    "Oswald",
  ]);

  await available.getByRole("button", { name: "Lilita One" }).click();
  await expect(picker(page)).toBeHidden();
  await expect.poll(async () => (await element(board, text.id)).fontFamily).toBe(7);
  expect(
    await page.evaluate(() => (window as unknown as { loadedWhenSet: boolean[] }).loadedWhenSet),
    "laid out before its face was in",
  ).toEqual([true]);
  const lilita = await measured(page, WORDS, '"Lilita One"');
  expect(Math.abs(lilita - (await measured(page, WORDS, "sans-serif")))).toBeGreaterThan(1);
  expect((await element(board, text.id)).width).toBeCloseTo(lilita, 0);
});

test("the list opens beside the panel and leaves the panel as it was", async ({ page }) => {
  const board = await openBoard(page);
  const text = await writeText(board, AT, WORDS);
  await clickOn(board, text.id);
  await panel(page).getByRole("button", { name: "Show font picker" }).click();
  await expect(picker(page)).toBeVisible();
  await expect(picker(page).getByRole("textbox", { name: "Quick search" })).toBeFocused();
  await expectBesidePanel(page, picker(page));
});

test("the list is searched and walked from the keyboard, and shows a family before it is picked", async ({
  page,
}) => {
  const board = await openBoard(page);
  const text = await writeText(board, AT, WORDS);
  // `writeText` leaves the text as the sole selection, and a plain click on that —
  // already the sole selection — reopens it for typing instead of just selecting it
  // (`ci_text_edit.rs` › entry), which would swallow Shift+F below as a letter typed.
  // Deselect first so the click here is a fresh select.
  await focusBoard(board);
  await clickOn(board, text.id);

  // Shift+F opens it, on the search (`App.tsx@1118751f:5921-5950`).
  await page.keyboard.press("Shift+F");
  await expect(picker(page)).toBeVisible();
  await expect(picker(page).getByRole("textbox", { name: "Quick search" })).toBeFocused();

  // A search hovers the first family it finds, and the canvas shows it.
  await page.keyboard.type("nun");
  await expect(picker(page).locator('[data-hovered="true"]')).toHaveText("Nunito");
  await expect.poll(async () => (await element(board, text.id)).fontFamily).toBe(6);
  await expect(quickPicks(page).getByRole("radio", { name: "Hand-drawn" })).toBeChecked();
  await page.keyboard.type("zz");
  await expect(picker(page)).toContainText("No fonts found");
  await expect.poll(async () => (await element(board, text.id)).fontFamily).toBe(5);

  // Escape takes the preview back and commits nothing.
  await page.keyboard.press("Escape");
  await expect(picker(page)).toBeHidden();
  expect((await element(board, text.id)).fontFamily).toBe(5);
  const sent = await patchedElements(page);
  expect(sent.some((each) => (each as BoardElement).fontFamily === 6)).toBe(false);

  // The arrows walk on from the family chosen: Excalifont, the board's, is first.
  await page.keyboard.press("Shift+F");
  await expect(picker(page)).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await expect(picker(page).locator('[data-hovered="true"]')).toHaveText("Comic Shanns");
  // Up from the first goes round to the last, then on up the list.
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await expect(picker(page).locator('[data-hovered="true"]')).toHaveText("Oswald");
  await page.keyboard.press("ArrowUp");
  await expect(picker(page).locator('[data-hovered="true"]')).toHaveText("Nunito");
  await page.keyboard.press("Enter");
  await expect(picker(page)).toBeHidden();
  await expect.poll(async () => (await element(board, text.id)).fontFamily).toBe(6);
  expect(await selection(page)).toEqual([text.id]);
});

test("a selection of two families checks neither, and a pick sets both", async ({ page }) => {
  const board = await openBoard(page);
  const first = await writeText(board, AT, "one");
  const second = await writeText(board, { x: AT.x, y: AT.y + 140 }, "two");
  await clickOn(board, second.id);
  await quickPicks(page).getByRole("radio", { name: "Normal" }).click();
  await expect.poll(async () => (await element(board, second.id)).fontFamily).toBe(6);

  await focusBoard(board);
  await page.keyboard.press("Control+a");
  await expect.poll(async () => (await selection(page)).length).toBe(2);
  await expect(quickPicks(page).getByRole("radio", { checked: true })).toHaveCount(0);
  await expect(panel(page).getByRole("button", { name: "Show font picker" })).toHaveAttribute(
    "title",
    "Font family: mixed",
  );

  await quickPicks(page).getByRole("radio", { name: "Code" }).click();
  await expect.poll(async () => (await element(board, first.id)).fontFamily).toBe(8);
  expect((await element(board, second.id)).fontFamily).toBe(8);
  await expect(quickPicks(page).getByRole("radio", { name: "Code" })).toBeChecked();
});

test("a family picked while typing is the one the editor types in", async ({ page }) => {
  const board = await openBoard(page);
  await page.mouse.dblclick(board.box.x + AT.x, board.box.y + AT.y);
  await expect(editor(board)).toBeVisible();
  await page.keyboard.type("abc");
  await expect(editor(board)).toHaveCSS("font-family", /Excalifont/);

  // The quick picks keep the focus, so the editor stays open and takes the new face.
  await quickPicks(page).getByRole("radio", { name: "Code" }).click();
  await expect(editor(board)).toBeFocused();
  await expect(editor(board)).toHaveCSS("font-family", /Comic Shanns/);
  await expect(editor(board)).toHaveValue("abc");

  await page.keyboard.press("Control+Enter");
  await expect(editor(board)).toHaveCount(0);
  const [text] = await sceneElements(page);
  expect(text).toMatchObject({ type: "text", text: "abc", fontFamily: 8 });
});

test("a family picked from the list while typing gives the keys back to the typing", async ({
  page,
}) => {
  const board = await openBoard(page);
  await page.mouse.dblclick(board.box.x + AT.x, board.box.y + AT.y);
  await expect(editor(board)).toBeFocused();
  await page.keyboard.type("abc");

  // The list takes the keys while it is open; once a family is picked, the editor has
  // them again, as the oracle's takes the focus back (`textWysiwyg.tsx@1118751f:1008-1016`).
  await panel(page).getByRole("button", { name: "Show font picker" }).click();
  await expect(picker(page)).toBeVisible();
  await picker(page).getByRole("button", { name: "Nunito" }).hover();
  await picker(page).getByRole("button", { name: "Nunito" }).click();
  await expect(picker(page)).toBeHidden();
  await expect(editor(board)).toBeFocused();
  await page.keyboard.type("de");
  await expect(editor(board)).toHaveValue("abcde");

  await page.keyboard.press("Control+Enter");
  const [text] = await sceneElements(page);
  expect(text).toMatchObject({ type: "text", text: "abcde", fontFamily: 6 });
});

test("a family only hovered while typing is not the one a press on the board commits", async ({
  page,
}) => {
  const board = await openBoard(page);
  await page.mouse.dblclick(board.box.x + AT.x, board.box.y + AT.y);
  await expect(editor(board)).toBeFocused();
  await page.keyboard.type("abc");

  // The search hovers Nunito: the editor shows it, nothing is picked.
  await panel(page).getByRole("button", { name: "Show font picker" }).click();
  await expect(picker(page)).toBeVisible();
  // Every face the list is shown in has arrived, and Nunito's, before the hover: no face
  // arriving afterwards restyles the editor, so the hover itself has to.
  await page.evaluate(async () => {
    await document.fonts.load("10px Nunito");
    await document.fonts.ready;
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
  await page.keyboard.type("nun");
  await expect(picker(page).locator('[data-hovered="true"]')).toHaveText("Nunito");
  await expect(editor(board)).toHaveCSS("font-family", /Nunito/);

  // A press on the board ends the edit before the list closes: the hover is given back
  // first, as the oracle's picker puts back what it cached (`actionProperties.tsx@1118751f:
  // 1483-1500`), rather than committed with the words.
  await page.mouse.click(
    board.box.x + OPEN_CANVAS.right - 60,
    board.box.y + OPEN_CANVAS.bottom - 60,
  );
  await expect(editor(board)).toHaveCount(0);
  await expect(picker(page)).toBeHidden();
  const [text, ...others] = await sceneElements(page);
  expect(others).toEqual([]);
  expect(text).toMatchObject({ type: "text", text: "abc", fontFamily: 5 });
  await expect
    .poll(async () => (await patchedElements(page)).some((each) => each.id === text!.id))
    .toBe(true);
  const sent = await patchedElements(page);
  expect(sent.some((each) => (each as BoardElement).fontFamily === 6)).toBe(false);
});

/**
 * The two condensed faces, League Gothic (61) and Oswald (60). They are not Excalidraw's,
 * which ships no condensed face: a fresh design of 2026-12-29, in the oracle's own picker.
 *
 * The widths below are compared with each other and never with a number of pixels: every
 * face in the comparison is a file this app ships, so the ratio is the same on every
 * machine, where a system fallback's is not. On the specimen the faces were chosen from,
 * one line was 10.73 em in League Gothic and 19.12 em in Nunito: a little over half.
 */
const SPECIMEN = "Condensed lettering, wide enough to tell";

/** Picks `name` from the list, the text being selected. */
async function pickFromList(page: Page, name: string): Promise<void> {
  await panel(page).getByRole("button", { name: "Show font picker" }).click();
  await expect(picker(page)).toBeVisible();
  await picker(page).getByRole("button", { name }).click();
  await expect(picker(page)).toBeHidden();
}

test("the same words are narrower in League Gothic than in Nunito, and in Oswald", async ({
  page,
}) => {
  const board = await openBoard(page);
  const text = await writeText(board, AT, SPECIMEN);
  await clickOn(board, text.id);

  // Whether each face was in when the engine was told, as the first test asks of Lilita One.
  await page.evaluate(() => {
    const engine = window.__drawEngine as unknown as {
      setFontFamily(id: number): void;
      fontFamily(id: number): string;
    };
    const original = engine.setFontFamily.bind(engine);
    const seen: Array<[number, boolean]> = [];
    (window as unknown as { loadedWhenSet: Array<[number, boolean]> }).loadedWhenSet = seen;
    engine.setFontFamily = (id) => {
      const name = engine.fontFamily(id).split(",")[0];
      seen.push([id, document.fonts.check(`20px "${name}"`)]);
      original(id);
    };
  });

  await pickFromList(page, "Nunito");
  await expect.poll(async () => (await element(board, text.id)).fontFamily).toBe(6);
  const nunito = (await element(board, text.id)).width;

  // Each is listed in its own face, so the list shows what a pick would give.
  await panel(page).getByRole("button", { name: "Show font picker" }).click();
  for (const name of ["League Gothic", "Oswald"]) {
    const listed = picker(page).getByRole("button", { name }).locator(".name");
    await expect(listed).toHaveCSS("font-family", new RegExp(`^"?${name}"?, sans-serif`));
  }
  await page.keyboard.press("Escape");
  await expect(picker(page)).toBeHidden();

  await pickFromList(page, "League Gothic");
  await expect.poll(async () => (await element(board, text.id)).fontFamily).toBe(61);
  const league = await element(board, text.id);
  expect(league.width).toBeCloseTo(await measured(page, SPECIMEN, '"League Gothic"'), 0);
  expect(league.width / nunito).toBeLessThan(0.7);
  // Its own line height: the file's ascent and descent fill 1.2 em, and one line is one.
  expect(league).toMatchObject({ lineHeight: 1.2, height: 24 });

  await pickFromList(page, "Oswald");
  await expect.poll(async () => (await element(board, text.id)).fontFamily).toBe(60);
  const oswald = await element(board, text.id);
  expect(oswald.width).toBeCloseTo(await measured(page, SPECIMEN, '"Oswald"'), 0);
  expect(oswald.width / nunito).toBeLessThan(0.9);
  expect(league.width).toBeLessThan(oswald.width);
  expect(oswald).toMatchObject({ lineHeight: 1.48 });
  expect(oswald.height).toBeCloseTo(20 * 1.48, 5);

  expect(
    await page.evaluate(
      () => (window as unknown as { loadedWhenSet: Array<[number, boolean]> }).loadedWhenSet,
    ),
    "laid out before its face was in",
  ).toEqual([
    [6, true],
    [61, true],
    [60, true],
  ]);
});

test("a French capital with a mark is drawn by the face's own second file", async ({ page }) => {
  await openBoard(page);
  // Ÿ is in the Latin Extended shard and in no other. A range that left it out would send
  // it to the fallback: a letter about twice as wide, in the middle of a word.
  const asked = await page.evaluate(async () => {
    const probe = document.createElement("canvas").getContext("2d")!;
    const width = (font: string): number => {
      probe.font = font;
      return probe.measureText("ŸÉÀÇŒ").width;
    };
    await document.fonts.load("20px Nunito", "ŸÉÀÇŒ");
    const out: Record<string, { faces: number; range: string; width: number }> = {};
    for (const family of ["League Gothic", "Oswald"]) {
      const faces = await document.fonts.load(`20px "${family}"`, "Ÿ");
      await document.fonts.load(`20px "${family}"`, "ÉÀÇŒ");
      out[family] = {
        faces: faces.length,
        range: faces[0]?.unicodeRange ?? "",
        width: width(`20px "${family}"`),
      };
    }
    return { faces: out, nunito: width("20px Nunito") };
  });
  for (const [family, ratio] of [
    ["League Gothic", 0.7],
    ["Oswald", 0.9],
  ] as const) {
    const face = asked.faces[family];
    if (!face) throw new Error(`nothing was asked of ${family}`);
    expect(face.faces, family).toBe(1);
    expect(face.range, family).toMatch(/^U\+100-2BA\b/i);
    expect(face.width / asked.nunito, family).toBeLessThan(ratio);
  }
});

test("an exported SVG, opened on its own, draws the words in the face it carries", async ({
  page,
}) => {
  const board = await openBoard(page);
  const text = await writeText(board, AT, SPECIMEN);
  await clickOn(board, text.id);
  await pickFromList(page, "Nunito");
  await expect.poll(async () => (await element(board, text.id)).fontFamily).toBe(6);
  const nunito = (await element(board, text.id)).width;

  for (const [name, id, ratio] of [
    ["League Gothic", 61, 0.7],
    ["Oswald", 60, 0.9],
  ] as const) {
    await pickFromList(page, name);
    await expect.poll(async () => (await element(board, text.id)).fontFamily).toBe(id);
    const onBoard = (await element(board, text.id)).width;
    const svg = await page.evaluate(
      () => (window.__drawEngine as unknown as { exportSvg(): string | null }).exportSvg() ?? "",
    );
    expect(svg.match(/@font-face/g) ?? [], name).toHaveLength(2);

    // A document of its own: nothing of the app is in it, so the only place the face can
    // come from is the file. Served rather than typed in as a `data:` address, which a
    // browser will not open as a page.
    const alone = await page.context().newPage();
    await alone.route("**/drawing.svg", (route) =>
      route.fulfill({ contentType: "image/svg+xml", body: svg }),
    );
    await alone.goto("http://exported.invalid/drawing.svg");
    const drawn = await alone.evaluate(async (family) => {
      const words = document.querySelector("text") as SVGTextElement;
      await document.fonts.load(`20px "${family}"`, words.textContent ?? "");
      await document.fonts.ready;
      return {
        loaded: [...document.fonts].filter((face) => face.status === "loaded").length,
        family: words.getAttribute("font-family"),
        length: words.getComputedTextLength(),
      };
    }, name);
    await alone.close();

    expect(drawn.family, name).toBe(`${name}, sans-serif, Segoe UI Emoji`);
    // The Latin shard is the one these words need; the other stays unloaded.
    expect(drawn.loaded, name).toBeGreaterThanOrEqual(1);
    expect(drawn.length, name).toBeCloseTo(onBoard, 0);
    expect(drawn.length / nunito, name).toBeLessThan(ratio);
  }
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  /** A text the board opens with: nothing is typed on a phone to make one. */
  const WRITTEN: SceneElement = {
    ...rectangleElement("words", 60, 300),
    type: "text",
    width: 150,
    height: 25,
    text: WORDS,
    originalText: WORDS,
    fontSize: 20,
    fontFamily: 5,
    lineHeight: 1.25,
  } as SceneElement;

  test("the list of families is whole on the screen, and a condensed face is picked from it", async ({
    page,
  }) => {
    const board = await openBoard(page, "e2e", { scene: [WRITTEN] });
    const camera = await page.evaluate(() => window.__drawEngine!.camera);
    const written = await element(board, "words");
    await page.touchscreen.tap(
      board.box.x + (written.x + written.width / 2) * camera.scale + camera.x,
      board.box.y + (written.y + written.height / 2) * camera.scale + camera.y,
    );
    expect(await selection(page)).toEqual(["words"]);

    // The sheet's font row has the three quick picks and the trigger; every other family,
    // the two condensed faces among them, is reached through the list alone.
    await page.getByRole("button", { name: "Text properties" }).tap();
    await page.getByRole("button", { name: "Show font picker" }).tap();
    await expect(picker(page)).toBeVisible();
    const list = await picker(page).boundingBox();
    const screen = page.viewportSize()!;
    if (!list) throw new Error("the list has no box");
    expect(list.x, "its left edge").toBeGreaterThanOrEqual(0);
    expect(list.x + list.width, "its right edge").toBeLessThanOrEqual(screen.width);
    expect(list.y, "its top edge").toBeGreaterThanOrEqual(0);
    expect(list.y + list.height, "its bottom edge").toBeLessThanOrEqual(screen.height);

    await picker(page).getByRole("button", { name: "League Gothic" }).tap();
    await expect(picker(page)).toBeHidden();
    await expect.poll(async () => (await element(board, "words")).fontFamily).toBe(61);
    expect((await element(board, "words")).width).toBeCloseTo(
      await measured(page, WORDS, '"League Gothic"'),
      0,
    );
  });
});
