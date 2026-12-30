import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  openBoard,
  rectangleElement,
  sceneElements,
  selection,
  waitForCameraLanded,
  type SceneElement,
} from "./board.ts";

/**
 * The keys go back to the board after a field of the panel (`focusHandback.ts` ›
 * `fieldDone`, `docs/reference/shortcuts.md` › "After a field of the panel").
 *
 * Enter takes the value and gives the keys to the board, as Excalidraw's number fields do
 * (`Stats/DragInput.tsx@1118751f:372-380`); Escape puts back the value the field had when
 * she entered it, and does the same. On every form of the panel: on a tablet and a phone
 * its rows are inside a `role="dialog"`, and a tablet may have a keyboard.
 */

const frame = (id: string, x: number): SceneElement =>
  ({
    ...rectangleElement(id, x, -100),
    type: "frame",
    width: 160,
    height: 120,
    name: id,
  }) as SceneElement;

const FRAMES = [frame("one", -180), frame("two", 20)];

const HOLD = "How long the finished scene stays, in seconds";

/** The two frames, fitted to the screen, with the second selected. */
async function openFrames(page: Page, scene: SceneElement[] = FRAMES): Promise<void> {
  await openBoard(page, "keys-after", { scene });
  await page.evaluate(() => window.__drawEngine!.zoomToFit());
  await waitForCameraLanded(page);
  await page.evaluate(() => window.__drawEngine!.select(["two"]));
  await expect.poll(() => selection(page)).toEqual(["two"]);
}

/** The scene's timing as the board holds it: `undefined` where nobody has said. */
async function timing(page: Page, id: string): Promise<{ hold?: number } | undefined> {
  const found = (await sceneElements(page)).find((element) => element.id === id);
  return (found as unknown as { scene?: { hold?: number } }).scene;
}

const everything = (page: Page) => page.keyboard.press("Control+a");

/**
 * Writes `value` over what a field holds, key by key. Not `fill`, which sets it: only what
 * a person typed is told to the page as the focus leaves, in Firefox and in WebKit.
 */
async function typeOver(field: Locator, value: string): Promise<void> {
  await field.click();
  await field.press("Control+a");
  await field.pressSequentially(value);
}

const FORMS = [
  {
    name: "a laptop",
    use: { viewport: { width: 1600, height: 900 } },
    rows: async (page: Page): Promise<Locator> =>
      page.getByRole("complementary", { name: "Style inspector" }),
  },
  {
    name: "a tablet",
    use: { viewport: { width: 820, height: 1180 }, hasTouch: true },
    rows: async (page: Page): Promise<Locator> => {
      const column = page.getByRole("complementary", { name: "Style panel" });
      await column.getByRole("button", { name: "Scene", exact: true }).tap();
      return page.getByRole("dialog", { name: "Scene", exact: true });
    },
  },
  {
    name: "a phone",
    use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
    rows: async (page: Page): Promise<Locator> => {
      const strip = page.getByRole("toolbar", { name: "Shape actions" });
      await strip.getByRole("button", { name: "Scene", exact: true }).tap();
      return page.getByRole("dialog", { name: "Scene", exact: true });
    },
  },
] as const;

for (const form of FORMS) {
  test.describe(form.name, () => {
    test.use(form.use);

    test("Enter takes the value and gives the keys to the board, the selection kept", async ({
      page,
    }) => {
      await openFrames(page);
      const stays = (await form.rows(page)).getByLabel(HOLD);
      await typeOver(stays, "2");
      await stays.press("Enter");
      await expect(stays, "the field is left").not.toBeFocused();
      expect((await timing(page, "two"))?.hold, "and its value taken").toBe(2000);
      expect(await selection(page)).toEqual(["two"]);
      await everything(page);
      await expect
        .poll(() => selection(page), "Ctrl+A is the board's, not the field's digits")
        .toHaveLength(2);
    });

    test("Escape puts back what the field had, and gives the keys to the board", async ({
      page,
    }) => {
      await openFrames(page);
      const stays = (await form.rows(page)).getByLabel(HOLD);
      const before = { shown: await stays.inputValue(), stored: await timing(page, "two") };
      await typeOver(stays, "9");
      await stays.press("Escape");
      expect(await selection(page), "nothing was let go").toEqual(["two"]);
      await expect(stays, "the rows are still there").toHaveValue(before.shown);
      expect(await timing(page, "two"), "and nothing was written").toEqual(before.stored);
      await everything(page);
      await expect.poll(() => selection(page), "Ctrl+A is the board's").toHaveLength(2);
    });
  });
}

test.describe("what a field does besides", () => {
  test.use({ viewport: { width: 1600, height: 900 } });

  const panel = (page: Page) => page.getByRole("complementary", { name: "Style inspector" });

  // The arrows of a number field write at every press, so there is something to take back:
  // through the field's own handler, as it was put there.
  test("Escape takes back what the arrow keys had already written", async ({ page }) => {
    await openFrames(page, [
      FRAMES[0]!,
      { ...FRAMES[1]!, scene: { hold: 3000 } } as unknown as SceneElement,
    ]);
    const stays = panel(page).getByLabel(HOLD);
    await expect(stays).toHaveValue("3");
    await stays.click();
    await stays.press("ArrowUp");
    await stays.press("ArrowUp");
    expect((await timing(page, "two"))?.hold).toBeGreaterThan(3000);
    await stays.press("Escape");
    await expect(stays).toHaveValue("3");
    expect((await timing(page, "two"))?.hold).toBe(3000);
  });

  test("an act's turn tried on the board and escaped is not kept", async ({ page }) => {
    await openFrames(page, [
      FRAMES[0]!,
      {
        ...rectangleElement("arm", 40, -60),
        width: 60,
        height: 12,
        acts: [{ at: 0, turn: 10 }],
      } as unknown as SceneElement,
    ]);
    await page.evaluate(() => window.__drawEngine!.select(["arm"]));
    const turn = panel(page).getByLabel("Turn, in degrees");
    await turn.click();
    await turn.pressSequentially("5");
    await turn.press("Escape");
    await expect(turn).toHaveValue("10");
    const arm = (await sceneElements(page)).find((element) => element.id === "arm");
    expect((arm as unknown as { acts: unknown }).acts).toEqual([{ at: 0, turn: 10 }]);
  });

  // A press on a panel button is on purpose not a focus, so the field kept the keys and
  // the value stayed in it, written nowhere, while the button did its work without it.
  test("a panel button pressed with no Enter takes the value first", async ({ page }) => {
    await openFrames(page);
    await typeOver(panel(page).getByLabel(HOLD), "2");
    await panel(page).getByRole("button", { name: "Cut", exact: true }).click();
    expect(await timing(page, "two")).toMatchObject({ hold: 2000, transition: "cut" });
    await everything(page);
    await expect.poll(() => selection(page)).toHaveLength(2);
  });

  // The press reaches the engine before the browser moves the focus: without the hand-back
  // the value is taken once the other box is selected, and written on it.
  test("a press on another thing takes the value for the one it was typed for", async ({
    page,
  }) => {
    const box = (id: string, x: number): SceneElement => ({
      ...rectangleElement(id, x, -60),
      width: 60,
      height: 60,
      backgroundColor: "#a5d8ff",
      fillStyle: "solid",
    });
    await openFrames(page, [FRAMES[0]!, box("left", -400), box("two", 40)]);
    await typeOver(panel(page).getByLabel("Angle, in degrees"), "30");
    const at = await page.evaluate(() => {
      const engine = window.__drawEngine!;
      const canvas = document.querySelector("canvas")!.getBoundingClientRect();
      const { x, y, scale } = engine.camera;
      return { x: canvas.left - 370 * scale + x, y: canvas.top - 30 * scale + y };
    });
    await page.mouse.click(at.x, at.y);
    await expect.poll(() => selection(page)).toEqual(["left"]);
    const angles = Object.fromEntries(
      (await sceneElements(page)).map((element) => [element.id, element.angle]),
    );
    expect(angles["two"]).toBeCloseTo(Math.PI / 6, 9);
    expect(angles["left"]).toBe(0);
  });

  // A slider kept the focus the press gave it, and there Ctrl+Z and Delete did nothing to
  // the box she had just changed.
  test("a slider let go gives the keys to the board; one come to by Tab keeps them", async ({
    page,
  }) => {
    await openFrames(page, [FRAMES[0]!, rectangleElement("box", 40, -60)]);
    await page.evaluate(() => window.__drawEngine!.select(["box"]));
    const opacity = async () =>
      (await sceneElements(page)).find((element) => element.id === "box")?.opacity;
    const slider = panel(page).getByRole("slider", { name: "Opacity" });
    await slider.scrollIntoViewIfNeeded();
    const track = (await slider.boundingBox())!;
    await page.mouse.move(track.x + track.width / 2, track.y + track.height / 2);
    await page.mouse.down();
    await page.mouse.move(track.x + track.width / 4, track.y + track.height / 2, { steps: 4 });
    await page.mouse.up();
    const dragged = await opacity();
    expect(dragged).toBeLessThan(60);
    await expect(slider).not.toBeFocused();
    await page.keyboard.press("Control+z");
    await expect.poll(opacity, "the board's undo").toBe(100);

    await slider.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(slider, "worked by its keys").toBeFocused();
    await expect.poll(opacity).toBeLessThan(100);
  });

  // The colour picker answers its own Enter and Escape.
  test("a picker's own field keeps its keys", async ({ page }) => {
    await openFrames(page, [FRAMES[0]!, rectangleElement("box", 40, -60)]);
    await page.evaluate(() => window.__drawEngine!.select(["box"]));
    await panel(page).getByRole("button", { name: "Stroke", exact: true }).click();
    const picker = page.getByRole("dialog", { name: "Stroke colour picker" });
    await expect(picker).toBeVisible();
    const hex = picker.getByRole("textbox");
    await hex.fill("#2f9e44");
    await hex.press("Escape");
    await expect(picker, "Escape goes to the picker, still open").toBeFocused();
    const box = (await sceneElements(page)).find((element) => element.id === "box");
    expect(box?.strokeColor, "which keeps the colour it had applied").toBe("#2f9e44");
  });
});
