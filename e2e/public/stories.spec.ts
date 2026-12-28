import { expect, test } from "../fixtures.ts";
import { sceneElements } from "../board.ts";
import { drawingReady } from "./drawing.ts";

/**
 * The gallery's Stories collection (`docs/reference/stories.md`): a story is opened as a
 * new drawing of its own. It is never put into a drawing she already has — a few hundred
 * elements of somebody else's story are not something to find in your own board.
 */

test("a story opens as a new drawing of its own, and a drawing already there is untouched", async ({
  page,
}) => {
  // A drawing of her own, named and empty.
  await page.goto("/gallery");
  await page.getByPlaceholder("New board title…").fill("hello");
  await page.getByRole("button", { name: "+ New Board" }).click();
  const hello = page.getByRole("link", { name: /hello/ });
  await expect(hello).toContainText("0 elements");

  // The collection is its own section, under her drawings.
  const stories = page.getByRole("region", { name: "Stories" });
  await expect(stories.getByRole("heading", { name: "Stories" })).toBeVisible();
  const story = stories.getByRole("button", { name: /Mia & Pip go around the world/ });
  await expect(story).toContainText("about 2 minutes");
  await expect(story.locator("img")).toHaveJSProperty("complete", true);
  expect(
    await story.locator("img").evaluate((image: HTMLImageElement) => image.naturalWidth),
    "the story's picture loaded",
  ).toBeGreaterThan(0);

  // Opening it goes to a new drawing, with the story's cover where the board opens.
  await story.click();
  await expect(page).toHaveURL(/\/boards\/[a-z0-9]+$/);
  await drawingReady(page);
  const elements = await sceneElements(page);
  expect(elements.filter((element) => element.type === "frame").map((frame) => frame.name)).toEqual(
    ["The world", "Home", "France", "Egypt", "Japan", "Brazil", "The end"],
  );
  expect(elements.some((element) => element.text === "Mia & Pip")).toBe(true);

  // The gallery now has both: hers, as empty as it was, and the story.
  await page.goto("/gallery");
  await expect(page.getByRole("link", { name: /hello/ })).toContainText("0 elements");
  const opened = page.getByRole("link", { name: /Mia & Pip go around the world/ });
  await expect(opened).toHaveCount(1);
  await expect(opened).toContainText(`${elements.length} elements`);
});
