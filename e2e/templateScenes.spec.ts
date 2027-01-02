import { expect, test } from "./fixtures.ts";
import { openBoard, rectangleElement, sceneElements, type SceneElement } from "./board.ts";
import { add, card, dialog, openTemplates } from "./templatesWindow.ts";

/**
 * A template added to a drawing with slides of its own arrives as a presentation of its own,
 * leaving the drawing's existing scenes and their order untouched (`docs/reference/videos.md`).
 * The storyboard is the template to ask: its six scenes keep their file order under the
 * presentation name "Storyboard", while the drawing's own scenes stay in "Other scenes".
 */

const steps = async (
  page: Parameters<typeof sceneElements>[0],
): Promise<[string, number | undefined, string | undefined][]> =>
  (await sceneElements(page))
    .filter((element) => element.type === "frame")
    .map((frame) => [
      String(frame.name),
      (frame as { pathStep?: number }).pathStep,
      (frame as { film?: string }).film,
    ]);

test("a storyboard added to a drawing with an order of its own leaves that order alone, and plays as a presentation of its own", async ({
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
    ["Mine 1", 0, undefined],
    ["Mine 2", 1, undefined],
    ["The map", undefined, "Storyboard"],
    ["The hill", undefined, "Storyboard"],
    ["The storm", undefined, "Storyboard"],
    ["The boat", undefined, "Storyboard"],
    ["The island", undefined, "Storyboard"],
    ["Home", undefined, "Storyboard"],
  ]);

  // The storyboard is current and lists its six scenes in file order; the drawing's own stay
  // untouched in "Other scenes".
  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  const stops = page.getByRole("dialog", { name: "Board" }).locator(".stop .name");
  await expect(stops).toHaveText([
    "The map",
    "The hill",
    "The storm",
    "The boat",
    "The island",
    "Home",
  ]);
  await page.locator(".film-chip").first().click();
  await page
    .getByRole("dialog", { name: "The presentations of this drawing" })
    .getByRole("button", { name: /Other scenes/ })
    .click();
  await expect(stops).toHaveText(["Mine 1", "Mine 2"]);
});
