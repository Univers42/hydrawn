import type { Locator, Page } from "@playwright/test";

/** What of the board is read through something that lies over it, asked of the picture. */

/** How many pixels are not the same in two pictures of one place. */
export const changedPixels = (page: Page, one: Buffer, other: Buffer): Promise<number> =>
  page.evaluate(
    async (pictures) => {
      const [one, other] = await Promise.all(
        pictures.map(async (data) => {
          const image = new Image();
          image.src = `data:image/png;base64,${data}`;
          await image.decode();
          const canvas = document.createElement("canvas");
          [canvas.width, canvas.height] = [image.width, image.height];
          const context = canvas.getContext("2d")!;
          context.drawImage(image, 0, 0);
          return context.getImageData(0, 0, canvas.width, canvas.height).data;
        }),
      );
      let changed = 0;
      for (let at = 0; at < one!.length; at += 4) {
        const far = [0, 1, 2].map((part) => Math.abs(one![at + part]! - other![at + part]!));
        if (Math.max(...far) > 2) changed += 1;
      }
      return changed;
    },
    [one.toString("base64"), other.toString("base64")],
  );

/**
 * What of `it` is not the same once what lies under it is another (`rule`, a style sheet's),
 * `inside` its rounded corners.
 */
export async function shownThrough(
  page: Page,
  it: Locator,
  rule: string,
  inside = 12,
): Promise<number> {
  const { x, y, width, height } = (await it.boundingBox())!;
  const view = page.viewportSize()!;
  // No further than the window.
  const clip = {
    x: x + inside,
    y: y + inside,
    width: Math.min(width, view.width - x) - 2 * inside,
    height: Math.min(height, view.height - y) - 2 * inside,
  };
  const shot = () => page.screenshot({ clip, animations: "disabled" });
  const over = await shot();
  const sheet = await page.addStyleTag({ content: rule });
  const other = await shot();
  await sheet.evaluate((tag) => (tag as Element).remove());
  return changedPixels(page, over, other);
}
