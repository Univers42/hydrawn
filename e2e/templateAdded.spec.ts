import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  openBoard,
  rectangleElement,
  sceneElements,
  selection,
  waitForCameraStable,
  type Board,
  type SceneElement,
} from "./board.ts";
import { add, card, openTemplates } from "./templatesWindow.ts";
import { editor } from "./textBoard.ts";

/**
 * A template added to a drawing lands selected, and a press inside the box round a selection is
 * on the selection (`docs/reference/selection.md`): a drag from there carries all of it, and a
 * click takes the one thing under it (`App.tsx@1118751f:9572-9590`, `:12191-12349`). So what was
 * just added is moved, or written over, as it stands, with no click beside it first. Run it with
 * `-b webkit,chromium`.
 */

const TEMPLATES = JSON.parse(
  readFileSync(new URL("../apps/web/src/lib/templates/boards.json", import.meta.url), "utf8"),
) as { id: string; name: string }[];

const filled = (id: string, x: number, y: number): SceneElement => ({
  ...rectangleElement(id, x, y),
  width: 160,
  height: 120,
  backgroundColor: "#ffc9c9",
  fillStyle: "solid",
});
/** What the drawing holds before: the middle one is where the template lands. */
const SHAPES = [filled("one", 480, 250), filled("two", 560, 340), filled("three", 950, 300)];

/** Adds a template to a drawing that holds shapes, and says what it put there. */
async function addTo(page: Page, name: string): Promise<{ board: Board; added: SceneElement[] }> {
  const board = await openBoard(page, "e2e", { scene: SHAPES });
  await openTemplates(page);
  await card(page, name).first().click();
  await add(page).click();
  await expect.poll(async () => (await sceneElements(page)).length).toBeGreaterThan(SHAPES.length);
  await page.waitForTimeout(300);
  await waitForCameraStable(page);
  const added = (await sceneElements(page)).filter(({ id }) => !SHAPES.some((one) => one.id === id)); // prettier-ignore
  expect((await selection(page)).sort(), "it lands selected").toEqual(added.map(({ id }) => id).sort()); // prettier-ignore
  return { board, added };
}

const isFree = (one: SceneElement) =>
  one.type === "text" && !one.containerId && !one.groupIds?.length;

/** The middle of a word, on the page. */
async function middleOf({ page, box }: Board, { x, y, width, height }: SceneElement) {
  const camera = await page.evaluate(() => window.__drawEngine!.camera);
  return [
    box.x + camera.x + (x + width / 2) * camera.scale,
    box.y + camera.y + (y + height / 2) * camera.scale,
  ] as const;
}

const largest = (words: SceneElement[]) =>
  words.reduce((one, other) => ((other.fontSize ?? 0) > (one.fontSize ?? 0) ? other : one));

test.describe("just added to a drawing, a word in no group opens at the first double press:", () => {
  for (const { id, name } of TEMPLATES) {
    test(id, async ({ page }) => {
      const { board, added } = await addTo(page, name);
      const word = largest(added.filter(isFree));
      const at = await middleOf(board, word);
      await page.mouse.click(...at);
      await expect.poll(() => selection(page), "a click takes it alone").toEqual([word.id]);

      await page.evaluate((ids) => window.__drawEngine!.select(ids), added.map((one) => one.id)); // prettier-ignore
      // Long enough after the click to be no third press of it.
      await page.waitForTimeout(600);
      await page.mouse.dblclick(...at);
      await expect(editor(board)).toHaveValue(word.originalText ?? word.text!);
    });
  }
});

test.describe("just added to a drawing, and dragged", () => {
  /** How far each point of a thing went, and of an arrow each of the places it goes through. */
  const went = (before: SceneElement[], after: SceneElement[]) =>
    before.flatMap((was) => {
      const now = after.find(({ id }) => id === was.id)!;
      const points = (one: SceneElement) =>
        (one.points ?? [[0, 0]]).map(([x, y]) => [one.x + x!, one.y + y!] as const);
      return points(was).map(([x, y], at) => {
        const [toX, toY] = points(now)[at]!;
        return {
          what: `${was.type} ${was.text ?? was.id}, ${at}`,
          by: [toX - x, toY - y] as const,
        };
      });
    });

  for (const from of ["a word", "the gap between two things"]) {
    test(`from ${from}, the mind map goes whole, its lines as they were`, async ({ page }) => {
      const { board, added } = await addTo(page, "Mind map");
      const [left, top] =
        from === "a word"
          ? await middleOf(
              board,
              added.find((one) => one.fontSize === 36)!,
            )
          : await page.evaluate(({ x, y }) => {
              const engine = window.__drawEngine! as unknown as {
                hitTest(x: number, y: number, reach: number): unknown;
              };
              for (let down = 250; down < 600; down += 10) {
                for (let along = 500; along < 1000; along += 10) {
                  if (!engine.hitTest(along, down, 12)) return [x + along, y + down] as const;
                }
              }
              throw new Error("no gap");
            }, board.box);
      await page.mouse.move(left, top);
      await page.mouse.down();
      for (let step = 1; step <= 20; step += 1) {
        await page.mouse.move(left + step * 2, top + step * 1.5);
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(done)));
      }
      await page.mouse.up();

      const after = await sceneElements(page);
      const moves = went(added, after);
      const [x, y] = moves.find(({ what }) => what.startsWith("text"))!.by;
      expect(x).toBeGreaterThan(50);
      const astray = moves.filter(({ by }) => Math.hypot(by[0] - x, by[1] - y) > 1);
      expect(astray, `each goes ${x}, ${y}`).toEqual([]);
      expect(await selection(page)).toHaveLength(added.length);
      // And nothing of what was there before.
      expect(went(SHAPES, after).filter(({ by }) => Math.hypot(...by) > 0.01)).toEqual([]);
    });
  }
});

test.describe("on a tablet, just added to a drawing", () => {
  test.use({ viewport: { width: 768, height: 1024 }, hasTouch: true, isMobile: true });

  for (const name of ["Mind map", "Flowchart in lanes", "Screen for a tablet"]) {
    test(`a word of "${name}" opens at two taps`, async ({ page }) => {
      const { board, added } = await addTo(page, name);
      const word = largest(added.filter(isFree));
      const at = await middleOf(board, word);
      await page.touchscreen.tap(...at);
      await page.touchscreen.tap(...at);
      await expect(editor(board)).toHaveValue(word.originalText ?? word.text!);
    });
  }

  /**
   * Two fingers are the camera's (`mobile.md` › "The touch"), as in the oracle, which counts taps
   * of one finger alone (`App.tsx@1118751f:4504-4562`). The fingers are the page's own events:
   * only Chromium has a way to hold two down.
   */
  test("with a second finger at rest, two taps are the two fingers': nothing opens or moves", async ({
    page,
  }) => {
    const { board, added } = await addTo(page, "Mind map");
    const word = added.find((one) => one.fontSize === 36)!;
    const at = await middleOf(board, word);
    const before = await sceneElements(page);
    const camera = await page.evaluate(() => ({ ...window.__drawEngine!.camera }));
    const finger = (type: "pointerdown" | "pointerup", id: number, [x, y]: readonly number[]) =>
      board.canvas.evaluate(
        (canvas, { type, id, x, y }) => {
          // Made here and not by the device, so there is nothing for the browser to capture.
          canvas.setPointerCapture = () => {};
          const held = type === "pointerdown";
          canvas.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: "touch", isPrimary: id === 1, bubbles: true, cancelable: true, button: 0, buttons: held ? 1 : 0, pressure: held ? 0.5 : 0, clientX: x!, clientY: y! })); // prettier-ignore
        },
        { type, id, x, y },
      );
    const rest = [board.box.x + 384, board.box.y + 760] as const;
    await finger("pointerdown", 1, rest);
    for (let tap = 0; tap < 2; tap += 1) {
      await finger("pointerdown", 2, at);
      await finger("pointerup", 2, at);
    }
    await finger("pointerup", 1, rest);
    await page.waitForTimeout(600);
    await expect(editor(board)).toHaveCount(0);
    await expect(page.getByRole("menu")).toHaveCount(0);
    expect(await sceneElements(page)).toEqual(before);
    expect(await page.evaluate(() => ({ ...window.__drawEngine!.camera }))).toEqual(camera);

    await page.touchscreen.tap(...at);
    await page.touchscreen.tap(...at);
    await expect(editor(board), "and with the hand lifted, they are a double press").toHaveValue(word.text!); // prettier-ignore
  });
});
