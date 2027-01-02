import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { focusBoard, openBoard, rectangleElement, sceneElements, type Board } from "./board.ts";

/**
 * Draw with your AI (`DrawAiModal.svelte`, `ai/reply.ts`): the app has no AI of its own.
 * It hands a person the prompt to give the AI of their choice, and places the answer they
 * paste back — a Mermaid diagram or a sketch — through the engine's own `insertJson`.
 */

const dialog = (page: Page) => page.getByRole("dialog", { name: "Draw with your AI" });
const answer = (page: Page) => dialog(page).getByLabel("The AI's answer");
const insert = (page: Page) => dialog(page).getByRole("button", { name: /^Insert/ });

async function openAi(board: Board): Promise<void> {
  await focusBoard(board);
  await board.page.keyboard.press("Control+/");
  await board.page.keyboard.type("draw with your ai");
  await board.page.keyboard.press("Enter");
  await expect(dialog(board.page)).toBeVisible();
}

/** What an assistant answers with: prose around one fenced block. */
const STORY = `Here is your storyboard!

\`\`\`json
{
  "type": "hydrawn-sketch",
  "elements": [
    { "type": "frame", "name": "1. Problem", "children": ["stuck"] },
    { "type": "frame", "name": "2. Idea", "children": ["board"] },
    { "type": "frame", "name": "3. Result", "children": ["done"] },
    { "type": "ellipse", "id": "stuck", "x": 0, "y": 0, "width": 200, "height": 140,
      "label": { "text": "Stuck" }, "backgroundColor": "#ffc9c9" },
    { "type": "rectangle", "id": "board", "x": 1600, "y": 0, "width": 240, "height": 120,
      "label": { "text": "One board" }, "backgroundColor": "#a5d8ff" },
    { "type": "ellipse", "id": "done", "x": 3200, "y": 0, "width": 200, "height": 140,
      "label": { "text": "Done" }, "backgroundColor": "#b2f2bb" },
    { "type": "arrow", "start": { "id": "stuck" }, "end": { "id": "board" } }
  ]
}
\`\`\`

Let me know if you want changes.`;

test("the prompt is copied, and it carries the format and where the guide is", async ({
  page,
  baseURL,
}) => {
  // The copy is caught in the page and never reaches the real clipboard: that one is the
  // browser's, shared by every spec in the run, and a prompt left on it is what the next
  // spec's Ctrl+V would paste.
  await page.addInitScript(() => {
    const kept = window as unknown as { __copied?: string };
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          kept.__copied = text;
        },
      },
    });
  });
  const board = await openBoard(page, "ai");
  await openAi(board);

  await dialog(page).getByRole("button", { name: "Copy the prompt" }).click();
  await expect(dialog(page).getByRole("button", { name: "Copied ✓" })).toBeVisible();
  const prompt = await page.evaluate(
    () => (window as unknown as { __copied?: string }).__copied ?? "",
  );
  expect(prompt).toContain('"type":"hydrawn-sketch"');
  expect(prompt).toContain(`${new URL(baseURL ?? "http://unset").origin}/ai-guide.md`);

  // The guide is the app's own file, served beside it: the link in the prompt is real.
  const guide = await page.request.get("/ai-guide.md");
  expect(guide.status()).toBe(200);
  expect(await guide.text()).toContain('"type": "hydrawn-sketch"');
});

test("a browser that keeps the clipboard closed shows the prompt to copy by hand", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async () => {
          throw new DOMException("denied", "NotAllowedError");
        },
      },
    });
  });
  const board = await openBoard(page, "ai");
  await openAi(board);

  await dialog(page).getByRole("button", { name: "Copy the prompt" }).click();
  const shown = dialog(page).getByLabel("The prompt to copy");
  await expect(shown).toBeVisible();
  await expect(shown).toHaveValue(/"type":"hydrawn-sketch"/);
  await expect(dialog(page).getByRole("status")).toContainText(/copy the text below by hand/i);
});

test("a pasted sketch lands as editable shapes, its scenes in the order it tells them", async ({
  page,
}) => {
  const board = await openBoard(page, "ai");
  await openAi(board);
  await expect(insert(page), "nothing to place yet").toBeDisabled();

  await answer(page).fill(STORY);
  await expect(insert(page)).toBeEnabled();
  await insert(page).click();
  await expect(dialog(page)).toHaveCount(0);

  const elements = await sceneElements(page);
  const frames = elements.filter((element) => element.type === "frame");
  expect(frames.map((frame) => frame.name)).toEqual(["1. Problem", "2. Idea", "3. Result"]);

  // A label is laid out by the engine, in the board's font: it has a size nobody sent.
  const stuck = elements.find((element) => element.type === "ellipse")!;
  const label = elements.find((element) => element.containerId === stuck.id)!;
  expect(label.text).toBe("Stuck");
  expect(label.width).toBeGreaterThan(0);
  expect(label.height).toBeGreaterThan(0);
  expect(stuck.frameId).toBe(frames[0]!.id);

  // An arrow that only named its two shapes is routed between them by the engine.
  const arrow = elements.find((element) => element.type === "arrow")!;
  const box = elements.find((element) => element.type === "rectangle")!;
  expect(arrow.startBinding).toBe(stuck.id);
  expect(arrow.endBinding).toBe(box.id);
  expect(arrow.width, "it spans the gap between the two scenes").toBeGreaterThan(1000);

  // And the scenes are the board's scenes: the panel lists them, in order.
  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  const names = await page
    .getByRole("dialog", { name: "Board" })
    .locator(".stop .name")
    .allTextContents();
  expect(names.map((name) => name.trim())).toEqual(["1. Problem", "2. Idea", "3. Result"]);

  // One step of undo takes the whole drawing back.
  await focusBoard(board);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await sceneElements(page)).length).toBe(0);
});

test("the scenes of a pasted document play where they say, and one undo takes them back", async ({
  page,
}) => {
  const frame = (name: string, pathStep: number, x: number) => ({
    ...rectangleElement(name, x, 0),
    type: "frame",
    name,
    pathStep,
  });
  const board = await openBoard(page, "ai", {
    scene: [frame("One", 1, 0), frame("Three", 3, 600), frame("Four", 4, 1200)],
  });
  const names = async (): Promise<string[]> =>
    (
      await page.getByRole("dialog", { name: "Board" }).locator(".stop .name").allTextContents()
    ).map((name) => name.trim());
  await openAi(board);
  // The second scene, which the board is missing, and a new third, whose place is taken.
  const document = { type: "osidraw", version: 1, elements: [] as unknown[] };
  document.elements = [frame("New third", 3, 600), frame("Two", 2, 0)];
  await answer(page).fill(`\`\`\`json\n${JSON.stringify(document)}\n\`\`\``);
  await expect(insert(page)).toBeEnabled();
  await insert(page).click();
  await expect(dialog(page)).toHaveCount(0);

  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  await expect.poll(names).toEqual(["One", "Two", "New third", "Three", "Four"]);
  await focusBoard(board);
  await page.keyboard.press("Control+z");
  await expect.poll(names).toEqual(["One", "Three", "Four"]);
});

test("an answer that is not a drawing is refused in words, and nothing is placed", async ({
  page,
}) => {
  const board = await openBoard(page, "ai");
  await openAi(board);

  await answer(page).fill("I'm sorry, I can't draw pictures.");
  await expect(dialog(page).getByRole("alert")).toContainText(/neither a Mermaid diagram nor/i);
  await expect(insert(page)).toBeDisabled();

  await answer(page).fill('{"type":"hydrawn-sketch","elements":[{"type":"rectangle","id":"a"');
  await expect(dialog(page).getByRole("alert")).toContainText(/not valid JSON/i);
  await expect(insert(page)).toBeDisabled();

  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  expect(await sceneElements(page)).toEqual([]);
});

test("a Mermaid answer is placed as its diagram", async ({ page }) => {
  const board = await openBoard(page, "ai");
  await openAi(board);

  await answer(page).fill("```mermaid\nflowchart LR\n A[Start] --> B[End]\n```");
  await expect(insert(page)).toBeEnabled({ timeout: 15_000 });
  await insert(page).click();

  const elements = await sceneElements(page);
  expect(elements.filter((element) => element.type === "rectangle")).toHaveLength(2);
  expect(elements.filter((element) => element.type === "arrow")).toHaveLength(1);
});
