import type { Page } from "@playwright/test";
import { expect } from "./fixtures.ts";
import { openBoard, rectangleElement, focusBoard } from "./board.ts";

export async function threeFamilies(page: Page, named = true) {
  const families = ["Launch", "Pitch", "Tutorial"];
  const scene = Array.from({ length: 21 }, (_, i) => {
    const family = families[i % 3]!;
    const step = Math.floor(i / 3);
    return {
      ...rectangleElement("frame-" + i, step * 700, (i % 3) * 400),
      type: "frame",
      width: 640,
      height: 360,
      name: family + " " + (step + 1),
      pathStep: named ? step : i,
      ...(named ? { film: family } : {}),
    };
  });
  const board = await openBoard(page, "presentations", { scene });
  await focusBoard(board);
  return board;
}
export async function findFilmCommand(page: Page, name: string) {
  await page.keyboard.press("Control+/");
  const field = page.getByRole("combobox", { name: "Command palette" });
  await expect(field).toBeFocused();
  await field.fill(name);
  await page.keyboard.press("Enter");
}
