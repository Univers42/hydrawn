import { expect, test } from "./fixtures.ts";
import { openBoard, rectangleElement, sceneElements, type SceneElement } from "./board.ts";
import { add, card, dialog, openTemplates } from "./templatesWindow.ts";

/**
 * A template added to a drawing is a paste, not scenes somebody sent: its scenes start off
 * the path and play last, in their own order, and the order the drawing had is left alone
 * (`docs/reference/presentation.md` › "Slides: the path"). The storyboard is the template to
 * ask: its six scenes say steps 0 to 5 in its file, which are the steps taken here.
 */

const steps = async (
  page: Parameters<typeof sceneElements>[0],
): Promise<[string, number | undefined][]> =>
  (await sceneElements(page))
    .filter((element) => element.type === "frame")
    .map((frame) => [String(frame.name), (frame as { pathStep?: number }).pathStep]);

test("a storyboard added to a drawing with an order of its own leaves that order alone, and plays after it", async ({
  page,
}) => {
  const mine = [0, 1].map(
    (index) =>
      ({
        ...rectangleElement(`mine-${index}`, index * 1_500, 0),
        type: "frame",
        width: 960,
        height: 540,
        name: `Mine ${index + 1}`,
        pathStep: index,
      }) as unknown as SceneElement,
  );
  await openBoard(page, "scenes", { scene: mine });

  await openTemplates(page);
  await card(page, "Storyboard").first().click();
  await add(page).click();
  await expect(dialog(page)).toBeHidden();
  await expect.poll(async () => (await steps(page)).length, "its six scenes are in").toBe(8);

  expect(await steps(page)).toEqual([
    ["Mine 1", 0],
    ["Mine 2", 1],
    ["The map", undefined],
    ["The hill", undefined],
    ["The storm", undefined],
    ["The boat", undefined],
    ["The island", undefined],
    ["Home", undefined],
  ]);

  // And the show plays them so: hers first, then the six as the storyboard tells them.
  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  const names = (
    await page.getByRole("dialog", { name: "Board" }).locator(".stop .name").allTextContents()
  ).map((name) => name.trim());
  expect(names).toEqual([
    "Mine 1",
    "Mine 2",
    "The map",
    "The hill",
    "The storm",
    "The boat",
    "The island",
    "Home",
  ]);
});
