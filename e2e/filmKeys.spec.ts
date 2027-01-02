import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  activeTool,
  clickElement,
  openBoard,
  rectangleElement,
  sceneElements,
  selection,
  type SceneElement,
} from "./board.ts";

/**
 * The keys for a film, and Find a command (`docs/reference/shortcuts.md` › "Keys for a
 * film", `docs/reference/palette.md`): M, Alt+P, Alt+Shift+P and Alt+Page Up and Down, and
 * the places and actions the list knows by the words people type.
 */

const inspector = (page: Page) => page.getByRole("complementary", { name: "Style inspector" });
const boardTab = (page: Page) => page.getByRole("dialog", { name: "Board" });
const canvas = (page: Page) => page.getByRole("application");
const finder = (page: Page) => page.getByRole("combobox", { name: "Command palette" });
const played = (page: Page) => page.getByRole("button", { name: "Stop", exact: true });

const frame = (id: string, x: number, name: string, note = ""): SceneElement =>
  ({
    ...rectangleElement(id, x, 0),
    type: "frame",
    width: 640,
    height: 360,
    name,
    scene: { note, target: 4000 },
  }) as SceneElement;

const box = (id: string, x: number, frameId: string): SceneElement =>
  ({ ...rectangleElement(id, x, 200), width: 120, height: 100, frameId }) as SceneElement;

const FILM = [
  frame("one", 0, "Opening", "Once there was a map."),
  box("a", 420, "one"),
  frame("two", 800, "Middle", "Then it rained."),
  box("b", 1000, "two"),
  frame("three", 1600, "End", "The end."),
];

const see = (page: Page, frameId: string) =>
  page.evaluate((id) => {
    window.__drawEngine!.setReducedMotion(true);
    window.__drawEngine!.showInRoom(id);
  }, frameId);
const inView = (page: Page) => page.evaluate(() => window.__drawEngine!.sceneInView());

/** Opens the list from the keyboard, types, and takes the first answer. */
async function find(page: Page, words: string, takes?: string): Promise<void> {
  await page.keyboard.press("Control+/");
  await expect(finder(page)).toBeFocused();
  await page.keyboard.type(words);
  if (takes) await expect(page.getByRole("option").first()).toContainText(takes);
  await page.keyboard.press("Enter");
  await expect(finder(page)).toBeHidden();
}

test("Alt+P plays the scene with the focus on a slider, and stops it", async ({ page }) => {
  const board = await openBoard(page, "film-keys", { scene: FILM });
  await clickElement(board, 1);
  expect(await selection(page)).toEqual(["a"]);
  await inspector(page).getByRole("slider", { name: "Opacity" }).focus();
  await page.keyboard.press("Alt+p");
  await expect(played(page)).toBeVisible();
  expect(await selection(page), "played where it is, and nothing let go").toEqual(["a"]);
  await page.keyboard.press("Alt+p");
  await expect(played(page)).toBeHidden();
  // In a text it is a sign, and plays nothing.
  await page.getByTitle("Click to rename").click();
  await page.keyboard.press("Alt+p");
  await expect(played(page)).toBeHidden();
});

test("with nothing selected Alt+P plays the scene in view; with no scene it says so", async ({
  page,
}) => {
  await openBoard(page, "film-keys", { scene: FILM });
  await see(page, "two");
  await expect.poll(() => inView(page)).toBe("two");
  await page.evaluate(() => {
    const w = window as unknown as { __shown: string[] };
    const engine = window.__drawEngine as unknown as {
      setPlayback: (id: string, ...rest: number[]) => void;
    };
    w.__shown = [];
    const show = engine.setPlayback.bind(engine);
    engine.setPlayback = (id, ...rest) => {
      w.__shown.push(id);
      show(id, ...rest);
    };
  });
  const shown = () =>
    page.evaluate(() => [...new Set((window as unknown as { __shown: string[] }).__shown)]);
  await canvas(page).focus();
  await page.keyboard.press("Alt+p");
  await expect.poll(shown).toEqual(["two"]);
  await page.keyboard.press("Alt+p");

  await openBoard(page, "film-keys-empty");
  await page.keyboard.press("Alt+p");
  await expect(page.getByText("There is no scene yet.")).toBeVisible();
});

test("Alt+Shift+P plays the whole film from its first scene", async ({ page }) => {
  await openBoard(page, "film-keys", { scene: FILM });
  await see(page, "three");
  await page.keyboard.press("Alt+Shift+p");
  const bar = page.getByRole("group", { name: "Presentation controls" });
  await expect(bar).toBeVisible();
  await expect(bar.getByRole("button", { name: /^Pause/ })).toBeVisible();
  await expect(bar).toContainText("1 / 3");
  await page.keyboard.press("Escape");
  await expect(bar).toBeHidden();
  await expect(canvas(page)).toBeFocused();
});

test("Alt+Page Down and Up go from scene to scene, on from a flight, and past neither end", async ({
  page,
}) => {
  await openBoard(page, "film-keys", { scene: FILM });
  await see(page, "one");
  await expect.poll(() => inView(page)).toBe("one");
  await page.keyboard.press("Alt+PageDown");
  // Pressed again before it has landed: the one after, and not the same one.
  await page.keyboard.press("Alt+PageDown");
  await expect.poll(() => inView(page)).toBe("three");
  await page.keyboard.press("Alt+PageDown");
  await expect.poll(() => inView(page)).toBe("three");
  await page.keyboard.press("Alt+PageUp");
  await expect.poll(() => inView(page)).toBe("two");
  expect(await activeTool(page)).toBe("select");
});

test("in a sentence, Alt+Page Down goes to the next one's end, and keeps this one", async ({
  page,
}) => {
  await openBoard(page, "film-keys", { scene: FILM });
  await page.getByRole("button", { name: "Board panel" }).click();
  const said = (scene: number) =>
    boardTab(page).getByRole("textbox", { name: `What is said in scene ${scene}` });
  await said(1).click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type(" Still.");
  await page.keyboard.press("Alt+PageDown");
  await expect(said(2)).toBeFocused();
  const end = await said(2).evaluate((field) => (field as HTMLTextAreaElement).selectionStart);
  expect(end).toBe("Then it rained.".length);
  const note = (await sceneElements(page)).find((each) => each.id === "one") as unknown as {
    scene: { note: string };
  };
  expect(note.scene.note).toBe("Once there was a map. Still.");
  await page.keyboard.press("Alt+PageUp");
  await expect(said(1)).toBeFocused();
});

test("M goes to how it appears, M again to how it moves; folded or behind the board tab", async ({
  page,
}) => {
  const board = await openBoard(page, "film-keys", { scene: FILM });
  await clickElement(board, 1);
  const row = (name: string) => inspector(page).getByRole("radiogroup", { name, exact: true });
  const fold = inspector(page).getByRole("button", { name: "Animate", exact: true });
  if ((await fold.getAttribute("aria-expanded")) === "true") await fold.click();
  await page.keyboard.press("m");
  await expect(fold).toHaveAttribute("aria-expanded", "true");
  await expect(row("How it appears").getByRole("radio", { checked: true })).toBeFocused();
  await page.keyboard.press("m");
  await expect(row("How it moves").getByRole("radio", { checked: true })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect
    .poll(async () => (await sceneElements(page)).find((each) => each.id === "a"))
    .toHaveProperty("motion");
  await page.keyboard.press("m");
  await expect(row("How it appears").getByRole("radio", { checked: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(canvas(page)).toBeFocused();

  await page.getByRole("button", { name: "Board panel" }).click();
  await expect(boardTab(page)).toBeVisible();
  await page.keyboard.press("m");
  await expect(row("How it appears").getByRole("radio", { checked: true })).toBeFocused();
  // The key is printed beside the two, and nowhere else.
  await expect(inspector(page).locator(".row > .head > kbd")).toHaveText(["M", "M"]);

  await canvas(page).focus();
  await page.evaluate(() => window.__drawEngine!.select([]));
  await page.keyboard.press("m");
  await expect(canvas(page), "with nothing selected it goes nowhere").toBeFocused();
  await expect(page.getByText("Select a drawing first, then press M.")).toBeVisible();
});

test("M with the scenes open shows how it appears, and the scenes are back once it is let go", async ({
  page,
}) => {
  const board = await openBoard(page, "film-keys", { scene: FILM });
  await page.getByRole("button", { name: "Board panel" }).click();
  await clickElement(board, 1);
  await expect(boardTab(page)).toBeVisible();
  await page.keyboard.press("m");
  const row = inspector(page).getByRole("radiogroup", { name: "How it appears", exact: true });
  await expect(row.getByRole("radio", { checked: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(canvas(page)).toBeFocused();
  await page.keyboard.press("Escape");
  expect(await selection(page)).toEqual([]);
  await expect(boardTab(page), "nothing shut them").toBeVisible();
  await expect(canvas(page)).toBeFocused();
});

test("the scene keys go on from the scene of what is selected, and then from where they went", async ({
  page,
}) => {
  const board = await openBoard(page, "film-keys", { scene: FILM });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await clickElement(board, 1);
  // The view is on another scene than the one she is working in.
  await see(page, "two");
  await expect.poll(() => inView(page)).toBe("two");
  await page.evaluate(() => {
    const w = window as unknown as { __shown: string[] };
    const engine = window.__drawEngine as unknown as {
      setPlayback: (id: string, ...rest: number[]) => void;
    };
    w.__shown = [];
    const show = engine.setPlayback.bind(engine);
    engine.setPlayback = (id, ...rest) => {
      w.__shown.push(id);
      show(id, ...rest);
    };
  });
  await page.keyboard.press("Alt+PageDown");
  await expect.poll(() => inView(page), "the one after hers").toBe("two");
  await page.keyboard.press("Alt+PageDown");
  await expect.poll(() => inView(page)).toBe("three");
  // The drawing of the first is still selected, and she has left it.
  expect(await selection(page)).toEqual(["a"]);
  await page.keyboard.press("Alt+p");
  await expect
    .poll(() =>
      page.evaluate(() => [...new Set((window as unknown as { __shown: string[] }).__shown)]),
    )
    .toEqual(["three"]);
  await page.keyboard.press("Alt+p");
});

test("Scenes… brings the scenes in sight in a panel that is open and rolled away from them", async ({
  page,
}) => {
  await openBoard(page, "film-keys", { scene: FILM });
  await find(page, "mp4", "Download the video…");
  await expect(boardTab(page).locator("[data-film='download']")).toBeFocused();
  await find(page, "scenes", "Scenes…");
  const first = page.getByRole("button", { name: "Scene 1: Opening", exact: true });
  await expect(first).toBeFocused();
  await expect(first).toBeInViewport({ ratio: 1 });
});

test("Find a command says why it has nothing, and knows the words for a colour and a pause", async ({
  page,
}) => {
  const board = await openBoard(page, "film-keys", { scene: FILM });
  await page.keyboard.press("Control+/");
  // Beside the list and not in it: it is not a command.
  const why = page.getByRole("dialog", { name: "Command palette" }).getByRole("status");
  await page.keyboard.type("animate");
  await expect(why).toContainText("Select a drawing first");
  await finder(page).fill("nothing like this");
  await expect(why).toContainText("No matching commands");
  await finder(page).fill("pause");
  await expect(page.getByRole("option").first()).toContainText("Play the video");
  await page.keyboard.press("Escape");
  await clickElement(board, 1);
  await page.keyboard.press("Control+/");
  await page.keyboard.type("red");
  await expect(page.getByRole("option").first()).toContainText("Change stroke color");
  await finder(page).fill("group");
  await expect(why).toContainText("Select two drawings or more first");
});

test("Find a command keeps a way to appear, and the drawing shows it", async ({ page }) => {
  const board = await openBoard(page, "film-keys", { scene: FILM });
  await clickElement(board, 1);
  await find(page, "fades", "How it appears: Fades in");
  await expect
    .poll(async () => (await sceneElements(page)).find((each) => each.id === "a"))
    .toHaveProperty("enter.kind", "fade");
  await expect(canvas(page)).toBeFocused();
  await expect(inspector(page).getByText("Fades in: kept.")).toBeVisible();
});

test("a mouse at rest where the list is drawn does not change what Enter takes", async ({
  page,
}) => {
  await openBoard(page, "film-keys", { scene: FILM });
  await page.keyboard.press("Control+/");
  const list = (await page.getByRole("listbox", { name: "Commands" }).boundingBox())!;
  await page.keyboard.press("Escape");
  await page.mouse.move(list.x + list.width / 2, list.y + 130);
  await page.keyboard.press("Control+/");
  await page.keyboard.type("scene");
  const options = page.getByRole("option");
  await expect(options.nth(3)).toBeVisible();
  // Two pictures, for the browser to tell the page what has come under the mouse.
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 200))),
  );
  await expect(options.first()).toHaveAttribute("aria-selected", "true");
  // Moved, it points as it always did.
  await page.mouse.move(list.x + list.width / 2, list.y + 134);
  await page.mouse.move(list.x + list.width / 2, list.y + 136);
  await expect(options.first()).toHaveAttribute("aria-selected", "false");
});

test("Go to … leads to every row the panel has", async ({ page }) => {
  test.setTimeout(120_000);
  const board = await openBoard(page, "film-keys", {
    scene: FILM.map((el) => (el.type === "frame" ? { ...el, film: "Draft" } : el)),
  });
  await clickElement(board, 1);
  await page.keyboard.press("Control+/");
  // By its name: a row may show its key beside it, as the chat's does.
  const places = await page
    .getByRole("option", { name: /^Go to / })
    .locator(".palette-item__label")
    .allTextContents();
  await page.keyboard.press("Escape");
  expect(places.length).toBeGreaterThan(18);
  await page.evaluate(() => window.__drawEngine!.select(["one"]));
  await canvas(page).focus();
  await find(page, "Go to The presentation a scene is in");
  await expect(inspector(page).locator("[data-place=sceneFilm]")).toBeFocused();
  await page.keyboard.press("Escape");
  for (const place of places) {
    await page.evaluate(() => window.__drawEngine!.select(["a"]));
    await canvas(page).focus();
    await find(page, place, place);
    // In the row it names; a section of the board tab, in that section.
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const held = document.activeElement;
            const row = held?.closest<HTMLElement>("[data-label]")?.dataset.label;
            const section = held?.closest("[id^=panel-section-]")?.id.slice(14);
            return `${row ?? ""}|${section ?? ""}`;
          }),
        { message: place },
      )
      .toMatch(expectedPlace(place.slice("Go to ".length)));
    await page.keyboard.press("Escape");
  }
});

/** The row's label, or the section's id, that "Go to `name`" is to end in. */
function expectedPlace(name: string): RegExp {
  const row: Record<string, string> = {
    "The presentation a scene is in": "In the presentation",
    "Speed it appears": "Speed",
    "When it starts": "Start",
    Script: "\\|script$",
    Voice: "\\|voice$",
    Video: "\\|video$",
    Library: "\\|library$",
    Chat: "\\|chat$",
  };
  const said = row[name] ?? name;
  return new RegExp(said.startsWith("\\|") ? said : `^${said}( — [^|]*)?\\|`);
}

test("Record my voice goes to the button of the scene that is meant", async ({ page }) => {
  await openBoard(page, "film-keys", { scene: FILM });
  await see(page, "two");
  await find(page, "voice", "Record my voice…");
  const button = boardTab(page)
    .getByRole("group", { name: /scene 2/ })
    .locator("[data-take]")
    .first();
  await expect(button).toBeFocused();
  await canvas(page).focus();
  await find(page, "mp4", "Download the video…");
  await expect(boardTab(page).locator("[data-film='download']")).toBeFocused();
});

test("the main menu has Find a command…, and the list has the menu's own rows", async ({
  page,
}) => {
  await openBoard(page, "film-keys", { scene: FILM });
  await page.getByRole("button", { name: "Open main menu" }).click();
  await page.getByRole("menuitem", { name: /^Find a command…/ }).click();
  await expect(finder(page)).toBeFocused();
  await page.keyboard.type("canvas background");
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("radiogroup", { name: "Canvas background" }).getByRole("radio").first(),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await find(page, "help", "Keyboard shortcuts");
  const list = page.getByRole("dialog", { name: "Keyboard Shortcuts" });
  await expect(list.getByRole("region", { name: "Video" })).toContainText("Play the video");
  await page.keyboard.press("Escape");
  await find(page, "clear", "Reset the canvas…");
  await expect(page.getByRole("alertdialog", { name: "Clear canvas" })).toBeVisible();
  await page.keyboard.press("Escape");
  // The gallery asks for its list, which this page's stand-in server does not have.
  await page.route("**/v1/**", (route) =>
    route.fulfill({ status: 200, json: { boards: [], nextCursor: null } }),
  );
  await find(page, "my drawings", "My drawings");
  await expect(page).toHaveURL(/\/gallery/);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("Find a command is in the menu, and no key is printed in it", async ({ page }) => {
    await openBoard(page, "film-keys", { scene: FILM });
    await page.getByRole("button", { name: "Open main menu" }).tap();
    await page.getByRole("menuitem", { name: "Find a command…", exact: true }).tap();
    await expect(page.getByRole("option", { name: "Undo", exact: true })).toBeVisible();
    await expect(page.getByRole("listbox").locator("kbd")).toHaveCount(0);
  });

  test("Go to How it appears opens the sheet that has it, from over the scenes too", async ({
    page,
  }) => {
    await openBoard(page, "film-keys", { scene: FILM });
    await page.evaluate(() => window.__drawEngine!.select(["a"]));
    await page.getByRole("button", { name: "Board panel" }).tap();
    await expect(boardTab(page)).toBeVisible();
    await find(page, "animation", "Go to How it appears");
    await expect(boardTab(page)).toHaveCount(0);
    const sheet = page.getByRole("dialog", { name: "Animate", exact: true });
    await expect(
      sheet.getByRole("radiogroup", { name: "How it appears" }).getByRole("radio", {
        checked: true,
      }),
    ).toBeFocused();
  });
});
