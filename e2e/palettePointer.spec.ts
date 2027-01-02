import { expect, test } from "./fixtures.ts";
import { focusBoard, openBoard, sceneElements } from "./board.ts";

/**
 * A pointer lying still chooses nothing in the palette.
 *
 * The list opens over the board, and as often as not under the pointer. A browser tells
 * whatever comes under a still pointer that the pointer has *entered* it, so a list that
 * highlighted on entering gave Enter to the row that happened to be there: "Cut" typed with
 * the pointer on the shape took an eraser. The oracle highlights on a move
 * (`CommandPalette.tsx@1118751f:933`, `:951`).
 */
test("Enter runs the first result, not the row that came under a still pointer", async ({
  page,
}) => {
  const board = await openBoard(page);
  await focusBoard(board);
  // Where the list will be: its first rows are drawn from here down.
  const input = page.getByRole("combobox", { name: "Command palette" });
  await page.keyboard.press("Control+/");
  const second = page.getByRole("option").nth(1);
  await input.fill("add");
  const at = await second.boundingBox();
  if (!at) throw new Error("the list has no second row");
  await page.keyboard.press("Escape");
  await expect(input).toHaveCount(0);
  const x = at.x + at.width / 2;
  const y = at.y + at.height / 2;
  await page.mouse.move(x, y);
  // The last row the browser said the pointer entered. Not `:hover`, which is there a frame
  // before the event a list would answer to.
  await page.evaluate(() => {
    document.addEventListener(
      "mouseenter",
      ({ target }) => {
        if (target instanceof Element && target.role === "option") {
          document.body.dataset.entered = target.id;
        }
      },
      true,
    );
  });

  await page.keyboard.press("Control+/");
  await input.fill("add");
  const first = page.getByRole("option").first();
  await expect(page.locator("body")).toHaveAttribute(
    "data-entered",
    (await second.getAttribute("id")) ?? "no id",
  );
  await expect(first, "a pointer that did not move took the highlight").toHaveAttribute(
    "aria-selected",
    "true",
  );

  // Moved, it does choose.
  await page.mouse.move(x + 3, y);
  await expect(second).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowUp");
  await expect(first).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Enter");
  await expect(input).toHaveCount(0);
  expect((await sceneElements(page)).map(({ type }) => type)).toEqual(["rectangle"]);
});

/**
 * A press beside the palette closes it.
 *
 * Escape did, and nothing else: a phone has no Escape, and whoever opened the palette there
 * from the main menu could leave it only by running a command. The oracle's palette is a
 * dialog that closes on a press outside (`CommandPalette.tsx@1118751f:882-884`,
 * `Modal.tsx@1118751f:58-61`).
 */
for (const phone of [false, true]) {
  test.describe(phone ? "on a phone" : "with a pointer", () => {
    if (phone) test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

    test("a press beside the palette closes it, and draws nothing", async ({ page }) => {
      const board = await openBoard(page);
      await focusBoard(board);
      // The rectangle tool: a press that reached the board would start one.
      await page.keyboard.press("r");
      await page.keyboard.press("Control+/");
      const input = page.getByRole("combobox", { name: "Command palette" });
      await expect(input).toBeVisible();

      // A press on its own card is not one beside it.
      const card = await page.locator(".palette-card").boundingBox();
      if (!card) throw new Error("the palette has no card");
      await page.mouse.click(card.x + card.width / 2, card.y + 8);
      await expect(input, "a press on the card left it open").toBeVisible();

      // Under the card, where nothing but the dimmed board is.
      const under = Math.min(card.y + card.height + 40, (page.viewportSize()?.height ?? 0) - 30);
      if (phone) await page.touchscreen.tap(card.x + card.width / 2, under);
      else await page.mouse.click(card.x + card.width / 2, under);
      await expect(input).toHaveCount(0);
      expect(await sceneElements(page), "nothing was drawn by that press").toEqual([]);
    });
  });
}
