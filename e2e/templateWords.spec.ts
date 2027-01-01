import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  boardServer,
  openBoard,
  patchedElements,
  sceneElements,
  waitForCameraStable,
  type Board,
  type SceneElement,
} from "./board.ts";
import { asLongAs, brokenBy, type Scene } from "./stories/boardRules.ts";
import type { Board as Script } from "./stories/boards/kit.ts";
import mindMap from "./stories/boards/mindmap-trip.ts";
import tablet from "./stories/boards/wireframe-tablet.ts";
import { editor } from "./textBoard.ts";
import { sceneOf } from "./templatesWindow.ts";

/**
 * A template is there to be written over: its words replaced as a person replaces them, a double
 * press, select all, type, Escape. What may then go wrong is `boardRules.ts` › `brokenBy`, which
 * `stories/boards.spec.ts` asks of every board through the engine alone; here it is asked of two
 * of them through the page, and of the mind map at each length its names are to hold.
 */

const open = async (page: Page, script: Script) => {
  const server = boardServer();
  const scene = await sceneOf(script.id);
  server.merge(scene);
  const board = await openBoard(page, "e2e", { server });
  await page.evaluate(() => window.__drawEngine!.zoomToFit());
  await waitForCameraStable(page);
  return { board, scene, server };
};

const file = (elements: SceneElement[]): Scene => ({ type: "osidraw", version: 1, elements });

/** How far from the left the style panel reaches, and a little more. */
const PANEL = 320;

/** Two presses on a word, where a person would put them. */
async function pressWord({ page, box }: Board, id: string): Promise<void> {
  const word = (await sceneElements(page)).find((one) => one.id === id)!;
  // A box may be wider than what is written in it: then on its first or its last word.
  const near = { left: 40, right: word.width - 40 } as Record<string, number>;
  const across = (word.width > 200 ? near[word.textAlign ?? "left"] : undefined) ?? word.width / 2;
  const place = async () => {
    const { x, y, scale } = await page.evaluate(() => window.__drawEngine!.camera);
    return [
      box.x + x + (word.x + across) * scale,
      box.y + y + (word.y + word.height / 2) * scale,
    ] as const;
  };
  // The first press chooses the word and its panel opens at the left: the second is not to land on it.
  const [left] = await place();
  if (left < PANEL) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(left - PANEL, 0);
    await expect.poll(async () => (await place())[0]).toBeGreaterThan(PANEL - 2);
    await waitForCameraStable(page);
  }
  await page.mouse.dblclick(...(await place()));
}

async function writeOver(board: Board, id: string, text: string): Promise<void> {
  const { page } = board;
  await pressWord(board, id);
  await expect(editor(board), "the first double press opens the word").toBeVisible();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(text);
  await page.keyboard.press("Escape");
  await expect(editor(board)).toHaveCount(0);
  // Nothing chosen, so that the panel is not over the next one.
  await page.evaluate(() => window.__drawEngine!.clearSelection());
  await expect(page.getByRole("complementary", { name: "Style inspector" })).toHaveCount(0);
  const now = (await sceneElements(page)).find((one) => one.id === id);
  expect(now?.originalText ?? now?.text).toBe(text);
}

test.describe("the mind map's names", () => {
  test.describe.configure({ timeout: 60_000 });
  /** For each of the six, in the order they are in the file: words of 3, of 12 and of 24 letters. */
  const NAMES = [
    ["Sea", "Where to go?", "Where we all go together"],
    ["Who", "Small groups", "Teachers and our helpers"],
    ["Pay", "Pocket money", "Money for entrance, food"],
    ["Eat", "Food, drinks", "Food and drinks for them"],
    ["Sky", "Rain or snow", "The weather at the beach"],
    ["Oh!", "Small wounds", "If something goes wrong!"],
  ] as const;

  for (const [at, length] of [3, 12, 24].entries()) {
    test(`written over with ${length} letters, keep their lines whole and clear of every word`, async ({
      page,
    }) => {
      const { board, scene, server } = await open(page, mindMap);
      const names = scene.filter((one) => one.type === "text" && one.fontSize === 36);
      expect(names).toHaveLength(6);
      const broken = (after: SceneElement[], text: string) =>
        names.flatMap(({ id }) => brokenBy({ id, text }, file(scene), file(after), mindMap.draw()));

      for (const [index, { id }] of names.entries()) {
        const text = NAMES[index]![at]!;
        expect(text).toHaveLength(length);
        await writeOver(board, id, text);
        const after = await sceneElements(page);
        expect(after.find((one) => one.id === id)!.height, "one line").toBeCloseTo(45, 0);
        expect.soft(broken(after, text)).toEqual([]);
      }

      // What was saved is what whoever opens it next is served: in a page of its own, because
      // WebKit calls the small picture a reload cuts short an error.
      const last = NAMES.at(-1)![at]!;
      await expect
        .poll(async () => (await patchedElements(page)).some(({ text }) => text === last))
        .toBe(true);
      const written = await sceneElements(page);
      const next = await page.context().newPage();
      await openBoard(next, "e2e", { server });
      await expect.poll(async () => (await sceneElements(next)).length).toBe(written.length);
      const reopened = await sceneElements(next);
      for (const [index, { id }] of names.entries()) {
        expect(reopened.find((one) => one.id === id)!.text).toBe(NAMES[index]![at]);
      }
      expect(broken(reopened, "opened again")).toEqual([]);
    });
  }

  test("and the seventeen things on them, with 40 letters", async ({ page }) => {
    const { board, scene } = await open(page, mindMap);
    const things = scene.filter((one) => one.type === "text" && one.fontSize === 20 && !one.containerId); // prettier-ignore
    expect(things).toHaveLength(17);
    for (const { id, text } of things) {
      const words = asLongAs(text!.toLowerCase(), 40).padEnd(40, "s");
      await writeOver(board, id, words);
      const after = await sceneElements(page);
      expect
        .soft(brokenBy({ id, text: words }, file(scene), file(after), mindMap.draw()))
        .toEqual([]);
    }
  });
});

test("the tablet's words open at the first double press, and keep their place written over", async ({
  page,
}) => {
  const { board, scene } = await open(page, tablet);
  const drawn = tablet.draw();
  for (const [was, text] of [
    ["4", "14"],
    ["minutes", "little minutes"],
    ["at 10:46", "at 10:46 or 10:47"],
    ["to the\nHarbour", "to the old Harbour"],
    ["11:01", "11:01"],
    ["in 19 min", "in 19 minutes"],
  ] as const) {
    await test.step(was, async () => {
      const { id } = scene.find((one) => one.type === "text" && (one.originalText ?? one.text) === was)!; // prettier-ignore
      await writeOver(board, id, text);
      const after = await sceneElements(page);
      expect.soft(brokenBy({ id, text }, file(scene), file(after), drawn)).toEqual([]);
    });
  }
});
