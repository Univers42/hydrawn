import type { Browser, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  camera,
  clickElement,
  OPEN_CANVAS,
  openBoard,
  patchedElements,
  rectangleElement,
  relay,
  sceneElements,
  selection,
  type SceneElement,
} from "./board.ts";
import {
  importRoomKey,
  open,
  parseRoomKeyFromHash,
  type SealedEnvelope,
} from "../apps/web/src/lib/realtime/roomCrypto.ts";
import {
  checkbox,
  keepRows,
  libraryBody,
  openLibrary,
  plusTile,
  puppet,
  said,
  select,
  tiles,
} from "./library.ts";
import { fillableQuota } from "./public/drawing.ts";

/**
 * The library (`docs/reference/library.md`): a drawing kept once and put into any drawing
 * of this browser. What an item is and where it lands are `ci_library.rs`'s; what is kept,
 * and what is said when it is not, are `library/session.test.ts`'s. Here is what a person
 * does with a mouse, a keyboard and a finger.
 */

const canvasMenu = (page: Page) => page.getByRole("menu", { name: "Canvas menu" });
const addRow = (page: Page) => canvasMenu(page).getByRole("menuitem", { name: "Add to library" });

/** The puppet on the board, kept from the menu, and the board tab open on it. */
async function withPuppetKept(page: Page): Promise<void> {
  await openBoard(page, "e2e", { scene: puppet() });
  await select(page, ["body", "arm"]);
  await openLibrary(page);
  await plusTile(page).click();
  await expect(tiles(page)).toHaveCount(1);
}

/** The board's elements that were not there when it opened. */
const inserted = async (page: Page): Promise<SceneElement[]> =>
  (await sceneElements(page)).filter(({ id }) => !["body", "arm"].includes(id));

test("the menu keeps the selection in the library, by mouse and by keyboard", async ({ page }) => {
  const board = await openBoard(page, "e2e", { scene: puppet() });
  await clickElement(board, 0);
  await clickElement(board, 0, { button: "right" });
  const rows = await canvasMenu(page).getByRole("menuitem").allTextContents();
  const at = rows.findIndex((row) => row.trim() === "Add to library");
  expect(rows[at - 1], "after the groups").toMatch(/^\s*Ungroup/);
  expect(rows[at + 1], "before the lock").toMatch(/^\s*Lock/);
  await addRow(page).click();
  await expect(said(page, "Added to library")).toBeVisible();
  await expect(canvasMenu(page)).toHaveCount(0);
  expect((await selection(page)).length, "it is still selected").toBe(2);

  await clickElement(board, 0, { button: "right" });
  await addRow(page).focus();
  await page.keyboard.press("Enter");
  await openLibrary(page);
  await expect(tiles(page)).toHaveCount(2);
  await expect(tiles(page).first()).toHaveAccessibleName("Insert library item 1 of 2");

  // The board's own menu is about no thing: there is nothing to keep.
  await page.evaluate(() => window.__drawEngine!.clearSelection());
  await page.mouse.click(board.box.x + OPEN_CANVAS.right - 20, board.box.y + OPEN_CANVAS.top + 20, {
    button: "right",
  });
  await expect(canvasMenu(page)).toBeVisible();
  await expect(addRow(page)).toHaveCount(0);
});

test("Find a command keeps the selection, and goes to the library", async ({ page }) => {
  await openBoard(page, "e2e", { scene: puppet() });
  await select(page, ["body", "arm"]);
  const find = async (typed: string, name: string): Promise<void> => {
    await page.getByRole("application").focus();
    await page.keyboard.press("ControlOrMeta+/");
    await page.keyboard.type(typed);
    await page.getByRole("option", { name }).first().click();
  };
  await find("add to library", "Add to library");
  await expect(said(page, "Added to library")).toBeVisible();
  await page.evaluate(() => window.__drawEngine!.clearSelection());
  await find("library", "Go to Library");
  await expect(tiles(page)).toHaveCount(1);
  await expect(tiles(page).first(), "the first tile has the keys").toBeFocused();
});

test("the tile with a plus keeps the selection and lets go of it", async ({ page }) => {
  await openBoard(page, "e2e", { scene: puppet() });
  await openLibrary(page);
  await expect(libraryBody(page)).toContainText("No items added yet...");
  await expect(libraryBody(page)).toContainText("Select an item on canvas to add it here.");
  await expect(plusTile(page)).toHaveCount(0);

  await select(page, ["body", "arm"]);
  await expect(libraryBody(page)).not.toContainText("No items added yet...");
  await plusTile(page).focus();
  await page.keyboard.press("Enter");
  await expect(tiles(page)).toHaveCount(1);
  await expect(tiles(page).first().locator("img")).toBeVisible();
  await expect.poll(() => selection(page)).toEqual([]);
  await expect(plusTile(page)).toHaveCount(0);
  await expect(page.getByRole("application"), "the keys are the board's").toBeFocused();
});

for (const how of ["a click", "Enter"] as const) {
  test(`${how} on a tile puts it in the middle, and the board has the keys`, async ({ page }) => {
    await withPuppetKept(page);
    // Somewhere else, and zoomed: the middle is the view's, not the drawing's.
    await page.evaluate(() => {
      window.__drawEngine!.panBy(-700, 180);
      window.__drawEngine!.zoomAt(0, 0, 1.5);
    });
    if (how === "a click") await tiles(page).first().click();
    else {
      await tiles(page).first().focus();
      await page.keyboard.press("Enter");
    }
    await expect.poll(async () => (await inserted(page)).length).toBe(2);

    const [body, arm] = await inserted(page);
    const { x, y, scale } = await camera(page);
    const box = (await page.locator("canvas").first().boundingBox())!;
    // The puppet is 230 by 160, from its body's corner to the end of its arm.
    expect((body!.x + 115) * scale + x).toBeCloseTo(box.width / 2, 0);
    expect((body!.y + 80) * scale + y).toBeCloseTo(box.height / 2, 0);
    expect([arm!.x - body!.x, arm!.y - body!.y], "as it was drawn").toEqual([140, 20]);
    expect((await selection(page)).sort()).toEqual([body!.id, arm!.id].sort());

    await expect(page.getByRole("application")).toBeFocused();
    await page.keyboard.press("Delete");
    await expect.poll(async () => (await inserted(page)).length).toBe(0);
    await page.keyboard.press("ControlOrMeta+z");
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(async () => (await sceneElements(page)).length).toBe(2);
  });
}

test("it is there after a reload, and in another drawing", async ({ page }) => {
  await withPuppetKept(page);
  await page.reload();
  await page.waitForFunction(() => window.__drawEngine !== undefined);
  await openLibrary(page);
  await expect(tiles(page)).toHaveCount(1);

  await openBoard(page, "another");
  await openLibrary(page);
  await tiles(page).first().click();
  await expect.poll(async () => (await sceneElements(page)).length).toBe(2);
});

test("what is being typed is done before a tile acts", async ({ page }) => {
  const editor = page.getByRole("textbox", { name: "Text editor" });
  const texts = async (): Promise<unknown[]> =>
    (await sceneElements(page)).map((each) => (each as { text?: string }).text).filter(Boolean);
  const board = await openBoard(page, "e2e", { scene: [rectangleElement("box", 560, 260)] });
  await openLibrary(page);
  await clickElement(board, 0);
  // A label, begun and not ended: it is in the item all the same.
  await page.keyboard.press("Enter");
  await expect(editor).toBeVisible();
  await page.keyboard.type("Hello");
  await plusTile(page).click();
  await expect(tiles(page)).toHaveCount(1);
  await expect(editor).toHaveCount(0);
  expect(await texts()).toEqual(["Hello"]);

  // And a text begun on the board stays where it is, beside what is put in.
  await page.mouse.dblclick(board.box.x + 900, board.box.y + 560);
  await expect(editor).toBeVisible();
  await page.keyboard.type("Bye");
  await tiles(page).first().click();
  await expect.poll(async () => (await texts()).sort()).toEqual(["Bye", "Hello", "Hello"]);
  await expect(editor).toHaveCount(0);
});

test("an embed is refused, with the reason", async ({ page }) => {
  await openBoard(page);
  const id = await page.evaluate(() =>
    window.__drawEngine!.insertEmbed("https://www.youtube.com/watch?v=aqz-KE-bpKQ", 800, 400),
  );
  await select(page, [id!]);
  await openLibrary(page);
  await plusTile(page).click();
  await expect(said(page, "Embeddable elements cannot be added to the library.")).toBeVisible();
  await expect(tiles(page)).toHaveCount(0);
});

test("a full browser says so, and shows nothing as added", async ({ page }) => {
  const fill = await fillableQuota(page);
  await openBoard(page, "e2e", { scene: puppet() });
  await openLibrary(page);
  await select(page, ["body", "arm"]);
  await fill();
  await plusTile(page).click();
  await expect(said(page, "this browser has no room left")).toBeVisible();
  await expect(tiles(page)).toHaveCount(0);
  expect((await selection(page)).length, "it is still selected, to be tried again").toBe(2);
});

test("an item that cannot be read says so and inserts nothing; the others go in", async ({
  page,
}) => {
  await withPuppetKept(page);
  await keepRows(page, ["{ not a drawing"]);
  await page.reload();
  await page.waitForFunction(() => window.__drawEngine !== undefined);
  await openLibrary(page);
  const broken = tiles(page).first();
  await expect(broken).toHaveAccessibleName("Library item 1 of 2 cannot be read");
  await broken.click();
  await expect(said(page, "cannot be read, so nothing was inserted")).toBeVisible();
  expect(await inserted(page)).toEqual([]);
  await tiles(page).nth(1).click();
  await expect.poll(async () => (await inserted(page)).length).toBe(2);
});

/** Another person on the same board, in a browser of their own. */
async function colleagueOf(page: Page, browser: Browser, live: ReturnType<typeof relay>) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const other = await context.newPage();
  await openBoard(other, "e2e", { live: live.join, hash: new URL(page.url()).hash });
  return { page: other, close: () => context.close() };
}

/** What the room's frames say, opened with the key its people have. */
async function opened(page: Page, frames: readonly string[]): Promise<{ type: string }[]> {
  const key = await importRoomKey(parseRoomKeyFromHash(new URL(page.url()).hash)!);
  return Promise.all(
    frames.map(async (frame) => {
      const plain = await open(key, JSON.parse(frame) as SealedEnvelope);
      return JSON.parse(new TextDecoder().decode(plain!)) as { type: string };
    }),
  );
}

test("a peer gets what is inserted, and nothing of the library", async ({ page, browser }) => {
  const live = relay();
  await openBoard(page, "e2e", { live: live.join });
  const peer = await colleagueOf(page, browser, live);
  await page.evaluate(
    (json) => window.__drawEngine!.insertJson(json),
    JSON.stringify({ type: "osidraw", version: 1, elements: puppet() }),
  );
  await expect.poll(async () => (await sceneElements(peer.page)).length).toBe(2);
  await openLibrary(page);
  const saved = async (): Promise<number> => (await patchedElements(page)).length;
  await expect.poll(saved).toBeGreaterThan(0);

  // Neither the server nor the room is sent anything of it. What the room does hear is
  // where the pointer is, and that what was selected is not any more.
  const before = await saved();
  const from = live.frames.length;
  await plusTile(page).click();
  await expect(tiles(page)).toHaveCount(1);
  // Longer than the autosave waits.
  await page.waitForTimeout(1_500);
  expect(await saved()).toBe(before);
  const heard = await opened(page, live.frames.slice(from));
  expect(heard.filter(({ type }) => type !== "cursor" && type !== "presence")).toEqual([]);
  const sent = live.frames.length;
  expect((await sceneElements(peer.page)).length).toBe(2);

  await tiles(page).first().click();
  await expect.poll(async () => (await sceneElements(peer.page)).length).toBe(4);
  const types = (await opened(page, live.frames.slice(sent))).map(({ type }) => type);
  expect(types, "the frames are read: what is inserted is in them").toContain("patch");
  await openLibrary(peer.page);
  await expect(tiles(peer.page)).toHaveCount(0);
  await expect(libraryBody(peer.page)).toContainText("No items added yet...");
  await peer.close();
});

test("a picture's address is let go of with its tile", async ({ page }) => {
  await page.addInitScript(() => {
    const held = new Set<string>();
    (window as unknown as { __held: Set<string> }).__held = held;
    const { createObjectURL, revokeObjectURL } = URL;
    URL.createObjectURL = (of) => {
      const url = createObjectURL.call(URL, of);
      if (of instanceof Blob && of.type === "image/png") held.add(url);
      return url;
    };
    URL.revokeObjectURL = (url) => {
      held.delete(url);
      revokeObjectURL.call(URL, url);
    };
  });
  await withPuppetKept(page);
  const held = () =>
    page.evaluate(() => (window as unknown as { __held: Set<string> }).__held.size);
  await expect.poll(held).toBe(1);
  await page.getByRole("button", { name: /^Board panel/ }).click();
  await expect(libraryBody(page)).toHaveCount(0);
  expect(await held()).toBe(0);
});

for (const theme of ["light", "dark"] as const) {
  test(`on a phone 320 wide, in the ${theme} theme, a finger keeps and inserts`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 320, height: 640 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    await page.addInitScript((mode) => localStorage.setItem("drawnosaurus:theme", mode), theme);
    await openBoard(page, "e2e", {
      scene: [{ ...rectangleElement("box", 60, 200), backgroundColor: "#ffc9c9" } as SceneElement],
    });
    await select(page, ["box"]);
    await openLibrary(page);
    await plusTile(page).tap();
    await expect(tiles(page)).toHaveCount(1);
    await expect(tiles(page).locator("img")).toBeVisible();
    await tiles(page).first().scrollIntoViewIfNeeded();
    // The box is a corner of the picture, and light, as the paper is, in both themes.
    const mark = (await checkbox(page, 1).boundingBox())!;
    expect(Math.max(mark.width, mark.height), "how much it hides").toBeLessThanOrEqual(16);
    await expect(checkbox(page, 1)).toHaveCSS("color-scheme", "light");
    const size = (await tiles(page).first().boundingBox())!;
    expect(size.width, "wide enough for a finger").toBeGreaterThanOrEqual(44);
    expect(size.height).toBeGreaterThanOrEqual(44);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      "nothing is wider than the screen",
    ).toBeLessThanOrEqual(320);
    expect(
      await tiles(page)
        .first()
        .evaluate((tile) => getComputedStyle(tile).backgroundColor),
      "the paper it is pictured on, in both themes",
    ).toBe("rgb(255, 255, 255)");

    await tiles(page).first().tap();
    await expect.poll(async () => (await sceneElements(page)).length).toBe(2);
    await expect(libraryBody(page), "the panel lay over what was inserted").toHaveCount(0);
    await context.close();
  });
}
