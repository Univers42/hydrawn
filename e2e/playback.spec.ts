import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  clickElement,
  focusBoard,
  openBoard,
  rectangleElement,
  regionInk,
  sceneElements,
  type SceneElement,
} from "./board.ts";

/**
 * Playback: a board played as a video, scene by scene, each element coming in in the
 * order it was drawn (`docs/reference/playback.md`). The engine decides what a scene looks
 * like at a moment; the panel sets how an element enters and how long a scene stays; the
 * presentation plays it.
 */

const inspector = (page: Page) => page.getByRole("complementary", { name: "Style inspector" });
const bar = (page: Page) => page.getByRole("group", { name: "Presentation controls" });

const FRAME = {
  ...rectangleElement("scene", 420, 200),
  type: "frame",
  width: 640,
  height: 320,
  name: "One",
} as SceneElement;

/** A filled box inside the scene: there is ink in its middle only once it is drawn. */
const filled = (id: string, x: number, more: Partial<SceneElement> = {}): SceneElement =>
  ({
    ...rectangleElement(id, x, 300),
    width: 160,
    height: 120,
    backgroundColor: "#a5d8ff",
    frameId: "scene",
    ...more,
  }) as SceneElement;

/** The middle of an element, on the canvas, wherever the camera has put it. */
function middleOf(page: Page, id: string) {
  return page.evaluate((which) => {
    const engine = window.__drawEngine!;
    const element = JSON.parse(engine.exportJson()).elements.find(
      (each: { id: string }) => each.id === which,
    );
    const { x, y, scale } = engine.camera;
    const cx = (element.x + element.width / 2) * scale + x;
    const cy = (element.y + element.height / 2) * scale + y;
    const half = (Math.min(element.width, element.height) * scale) / 4;
    return { left: cx - half, top: cy - half, right: cx + half, bottom: cy + half };
  }, id);
}

const byId = async (page: Page, id: string) =>
  (await sceneElements(page)).find((element) => element.id === id)!;

test("the Animate rows set how an element enters, one step each, and read it back", async ({
  page,
}) => {
  const board = await openBoard(page, "play", { scene: [FRAME, filled("a", 460)] });
  await clickElement(board, 1);

  const enter = inspector(page).getByRole("group", { name: "How it enters" });
  await expect(
    enter.getByRole("button", { name: "Draw" }),
    "what nothing set means",
  ).toHaveAttribute("aria-pressed", "true");
  expect((await byId(page, "a")).enter, "and nothing is stored for it").toBeUndefined();

  await enter.getByRole("button", { name: "Fade" }).click();
  await expect(enter.getByRole("button", { name: "Fade" })).toHaveAttribute("aria-pressed", "true");
  expect((await byId(page, "a")).enter).toEqual({ kind: "fade" });

  await inspector(page)
    .getByRole("group", { name: "When it starts" })
    .getByRole("button", { name: "With" })
    .click();
  await inspector(page)
    .getByRole("group", { name: "How fast it enters" })
    .getByRole("button", { name: "Slow" })
    .click();
  expect((await byId(page, "a")).enter).toEqual({ kind: "fade", speed: "slow", with: true });

  await focusBoard(board);
  await page.keyboard.press("Control+z");
  await expect
    .poll(async () => (await byId(page, "a")).enter)
    .toEqual({ kind: "fade", with: true });
});

test("a frame is a scene: how long it stays and how it gives way are its own", async ({ page }) => {
  const board = await openBoard(page, "play", { scene: [FRAME, filled("a", 460)] });
  await clickElement(board, 0);

  const hold = inspector(page).getByLabel("How long the finished scene stays, in seconds");
  await expect(hold, "the default it is played with").toHaveValue("1.2");
  await expect(
    inspector(page).getByRole("group", { name: "How it enters" }),
    "a scene does not enter; its children do",
  ).toHaveCount(0);

  await hold.fill("3");
  await hold.blur();
  await expect.poll(async () => (await byId(page, "scene")).scene).toEqual({ hold: 3000 });

  await inspector(page)
    .getByRole("group", { name: "How it gives way to the next scene" })
    .getByRole("button", { name: "Cut" })
    .click();
  expect((await byId(page, "scene")).scene).toEqual({ hold: 3000, transition: "cut" });
});

test("playing draws a scene in: what has not begun is not there, and at the end all of it is", async ({
  page,
}) => {
  // No flight: what is under test is the drawing, and the camera is where it lands.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openBoard(page, "play", {
    // The first is slow, so the second has not begun for well over a second.
    scene: [FRAME, filled("a", 460, { enter: { speed: "slow" } }), filled("b", 760)],
  });
  const untouched = JSON.stringify(await sceneElements(page));

  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  await inspector(page).getByRole("button", { name: "▶ Play" }).click();
  await expect(bar(page)).toBeVisible();

  // Held still, so there is time to look: the second box has not begun.
  await bar(page).getByRole("button", { name: "Pause the video" }).click();
  await expect(bar(page).getByRole("button", { name: "Play the video" })).toBeVisible();
  expect(await regionInk(page, await middleOf(page, "b")), "not begun: not drawn").toBe(0);

  await bar(page).getByRole("button", { name: "Play the video" }).click();
  await expect
    .poll(async () => regionInk(page, await middleOf(page, "b")), {
      message: "the second box never came in",
      timeout: 10_000,
    })
    .toBeGreaterThan(0.5);
  await expect.poll(async () => regionInk(page, await middleOf(page, "a"))).toBeGreaterThan(0.5);

  // Playing is a way of looking: the drawing is what it was.
  expect(JSON.stringify(await sceneElements(page))).toBe(untouched);

  // A step by hand takes the show back, and the scene is whole at once.
  await bar(page).getByRole("button", { name: "Exit presentation" }).click();
  // Polled: the camera goes back where it was, and the board repaints on its next frame.
  await expect.poll(async () => regionInk(page, await middleOf(page, "a"))).toBeGreaterThan(0.5);
});

test("Record the video plays every scene and stops by itself, with the take kept", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openBoard(page, "play", { scene: [FRAME, filled("a", 460)] });

  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  await inspector(page).getByRole("button", { name: "Record the video" }).click();
  await expect(bar(page), "it presents while it records").toBeVisible();
  await expect(page.getByRole("status", { name: /^Recording, / })).toBeVisible();

  // One box (0.45 s) and the scene's hold (1.2 s): then the recording and the show end.
  await expect(bar(page)).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByRole("status", { name: /^Recording, / })).toHaveCount(0);
  const takes = inspector(page).getByRole("list", { name: "Recordings" });
  await expect(takes.getByRole("listitem")).toHaveCount(1);
  await expect(takes.getByRole("listitem"), "as long as the scene, not longer").toContainText(
    /0:0[1-4] · /,
  );
});
