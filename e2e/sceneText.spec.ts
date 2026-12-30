import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { openBoard, pickTool, sceneElements, type SceneElement } from "./board.ts";
import { editor } from "./textBoard.ts";
import { sceneFrame } from "./pen.ts";

/**
 * Writing a title in a scene (`docs/reference/dynamic-size.md` › Inside a scene): the size
 * the buttons give is one that can be read in the video, the row says what it counts, the
 * letters being typed are all seen, and a small screen's rows leave the title in sight.
 */

// 270 high: a quarter of the 1,080 the video's picture is.
const SCENE = sceneFrame(500, 220, 480, 270);

const panel = (page: Page) => page.getByRole("complementary", { name: "Style inspector" });

test("a title is 60 px of the video, its row says so, and M is pressed", async ({ page }) => {
  const board = await openBoard(page, "scene-text", { scene: [SCENE] });
  await pickTool(page, "Text");
  await page.mouse.click(board.box.x + 600, board.box.y + 300);
  await expect(editor(board)).toBeFocused();
  await page.keyboard.type("Harbour lights");
  await page.keyboard.press("Control+Enter");
  const written = async () =>
    (await sceneElements(page)).find((element) => element.type === "text") as SceneElement & {
      fontSize: number;
    };
  const made = await written();
  expect(made.frameId).toBe("scene");
  expect(made.fontSize).toBeCloseTo(15, 6);
  await expect(
    panel(page).getByText("Font size — 60 px in the video", { exact: true }),
  ).toBeVisible();
  const sizes = panel(page).getByRole("group", { name: "Font size" });
  await expect(sizes.getByRole("button", { name: "M", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await sizes.getByRole("button", { name: "XL", exact: true }).click();
  const field = panel(page).getByLabel("Font size, as a number");
  await expect(field).toHaveValue("108");
  await field.fill("72");
  await field.press("Enter");
  const typed = await written();
  expect(typed.fontSize).toBeCloseTo(18, 6);
});

// Under 16 units of the board, where the field is laid out larger than it is shown
// (`textEditor.ts` › `grainOf`): 5 and 15 here.
for (const size of [20, 60]) {
  test(`every letter of a text of ${size} is seen as it is typed`, async ({ page }) => {
    const board = await openBoard(page, "scene-text", { scene: [SCENE] });
    await pickTool(page, "Text");
    const field = panel(page).getByLabel("Font size, as a number");
    await field.fill(String(size));
    await field.press("Enter");
    await page.mouse.click(board.box.x + 560, board.box.y + 300);
    await expect(editor(board)).toBeFocused();
    await page.keyboard.type("Wide open water");
    const [text] = (await sceneElements(page)).filter((element) => element.type === "text");
    if (text) expect((text as unknown as { fontSize: number }).fontSize).toBeCloseTo(size / 4, 6);
    // The field has room for all it holds, or it scrolls to the caret and hides the first.
    // Polled: until the face has come, what is laid out and what is shown are two faces.
    const outside = () =>
      editor(board).evaluate((node) =>
        Math.max(node.scrollLeft, node.scrollWidth - node.clientWidth),
      );
    await expect.poll(outside, "pixels of it out of the field").toBe(0);
  });
}

for (const form of [
  {
    name: "a tablet",
    use: { viewport: { width: 820, height: 1180 }, hasTouch: true },
    // Where the rows open: beside the column, at the button.
    text: [100, 330],
    opener: (page: Page) =>
      page
        .getByRole("complementary", { name: "Style panel" })
        .getByRole("button", { name: "Text properties", exact: true }),
  },
  {
    name: "a phone",
    use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
    // The lower half of the screen.
    text: [105, 584],
    opener: (page: Page) =>
      page
        .getByRole("toolbar", { name: "Shape actions" })
        .getByRole("button", { name: "Text properties", exact: true }),
  },
] as const) {
  test.describe(form.name, () => {
    test.use(form.use);

    test("the rows open beside the text they change, not over it", async ({ page }) => {
      const words = {
        ...sceneFrame(form.text[0], form.text[1], 180, 25),
        id: "words",
        type: "text",
        text: "Wide open water",
        originalText: "Wide open water",
        fontSize: 20,
        fontFamily: 6,
      } as unknown as SceneElement;
      const board = await openBoard(page, "scene-text", { scene: [words] });
      await page.evaluate(() => window.__drawEngine!.select(["words"]));
      await form.opener(page).tap();
      const rows = page.getByRole("dialog", { name: "Text properties", exact: true });
      await expect(rows).toBeVisible();
      const apart = async () => {
        const over = (await rows.boundingBox())!;
        const { x, y, scale } = await page.evaluate(() => window.__drawEngine!.camera);
        const [text] = await sceneElements(page);
        const at = {
          left: board.box.x + text!.x * scale + x,
          top: board.box.y + text!.y * scale + y,
          right: board.box.x + (text!.x + text!.width) * scale + x,
          bottom: board.box.y + (text!.y + text!.height) * scale + y,
        };
        const clear =
          at.right <= over.x ||
          at.left >= over.x + over.width ||
          at.bottom <= over.y ||
          at.top >= over.y + over.height;
        const inSight =
          at.left >= board.box.x &&
          at.top >= board.box.y &&
          at.right <= board.box.x + board.box.width &&
          at.bottom <= board.box.y + board.box.height;
        return clear && inSight;
      };
      await expect.poll(apart, "clear of the rows, and on the screen").toBe(true);
    });
  });
}
