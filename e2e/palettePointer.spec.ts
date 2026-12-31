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
