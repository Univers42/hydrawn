import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures.ts";
import { camera, waitForCameraStable, type Board, type SceneElement } from "../board.ts";
import { openBoard, sceneElements } from "./helpers.ts";
import { worldTour } from "./worldTour/story.ts";

/**
 * "Mia & Pip go around the world": the story the gallery's Stories collection opens
 * (`docs/reference/stories.md`).
 *
 * The templates are what a hand builds through the toolbar. This is three hundred
 * freehand strokes, and no spec draws those with a mouse: `worldTour/` is a pen and a
 * script, and what it writes is loaded through the app's own load path, laid out by the
 * engine, and exported by it — so the story's file is still nothing but what the engine
 * itself gives back for a board it has open. What a script cannot be trusted with is
 * checked here: that every scene is there in order, that a played scene draws itself, and
 * that the file in the repository is the one this script makes today.
 */

const STORY = fileURLToPath(
  new URL("../../apps/web/src/lib/stories/worldTour.osidraw.json", import.meta.url),
);
const PREVIEW = fileURLToPath(
  new URL("../../apps/web/static/stories/worldTour.png", import.meta.url),
);

const SCENES = ["The world", "Home", "France", "Egypt", "Japan", "Brazil", "The end"];

const panel = (page: Page) => page.getByRole("dialog", { name: "Board" });

/** Puts the camera on a frame, as presenting does: the frame fitted to the canvas. */
async function lookAt(page: Page, frame: SceneElement): Promise<void> {
  await page.evaluate(({ x, y, width, height }) => {
    const engine = window.__drawEngine as unknown as {
      camera: { x: number; y: number; scale: number };
      panBy(dx: number, dy: number): void;
      zoomAt(sx: number, sy: number, factor: number): void;
    };
    const canvas = document.querySelector("canvas")!.getBoundingClientRect();
    const scale = Math.min(canvas.width / width, canvas.height / height) * 0.96;
    const target = {
      x: canvas.width / 2 - (x + width / 2) * scale,
      y: canvas.height / 2 - (y + height / 2) * scale,
    };
    engine.panBy(target.x - engine.camera.x, target.y - engine.camera.y);
    engine.zoomAt(engine.camera.x, engine.camera.y, scale / engine.camera.scale);
  }, frame);
}

/** How much of a frame's place on screen is not blank paper, 0 to 1. */
async function inkIn(board: Board, frame: SceneElement): Promise<number> {
  const view = await camera(board.page);
  return board.page.evaluate(
    ({ left, top, width, height }) => {
      const canvas = document.querySelector("canvas")!;
      const ratio = canvas.width / canvas.getBoundingClientRect().width;
      const image = canvas
        .getContext("2d")!
        .getImageData(left * ratio, top * ratio, width * ratio, height * ratio);
      let ink = 0;
      for (let at = 0; at < image.data.length; at += 4) {
        const paper =
          image.data[at + 3]! < 16 ||
          (image.data[at]! > 244 && image.data[at + 1]! > 244 && image.data[at + 2]! > 244);
        if (!paper) ink += 1;
      }
      return ink / (image.data.length / 4);
    },
    {
      left: frame.x * view.scale + view.x,
      top: frame.y * view.scale + view.y,
      width: frame.width * view.scale,
      height: frame.height * view.scale,
    },
  );
}

/** A small picture of one scene, for the story's card: the canvas, scaled down. */
async function writePreview(page: Page, frame: SceneElement): Promise<void> {
  await lookAt(page, frame);
  await page.waitForTimeout(600);
  const view = await camera(page);
  const data = await page.evaluate(
    ({ left, top, width, height }) => {
      const canvas = document.querySelector("canvas")!;
      const ratio = canvas.width / canvas.getBoundingClientRect().width;
      const small = Object.assign(document.createElement("canvas"), { width: 480, height: 270 });
      const context = small.getContext("2d")!;
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, 480, 270);
      context.drawImage(
        canvas,
        left * ratio,
        top * ratio,
        width * ratio,
        height * ratio,
        0,
        0,
        480,
        270,
      );
      return small.toDataURL("image/png");
    },
    {
      left: frame.x * view.scale + view.x,
      top: frame.y * view.scale + view.y,
      width: frame.width * view.scale,
      height: frame.height * view.scale,
    },
  );
  await writeFile(PREVIEW, Buffer.from(data.slice(data.indexOf(",") + 1), "base64"));
}

/**
 * An element without the box its text was measured into.
 *
 * A text's `width` and `height` are not the script's: the engine lays the text out when
 * the board loads, with whatever font the browser has in hand at that moment, and writes
 * what it measured. The file was written on one machine and is read on another — four of
 * its names measured 120 wide where the file was made and 108 on the CI runner — so
 * comparing those two numbers compared two browsers' fonts, and failed the build for a
 * file that was not stale (`docs/reference/browser-tests.md`: never assert on font-metric
 * pixels). Everything the script decides — the words, where they start, their size, their
 * colour, their order — is still held to the file exactly.
 */
function withoutTextBox(element: SceneElement): SceneElement {
  if (element.type !== "text") return element;
  const unmeasured: Partial<SceneElement> = { ...element };
  delete unmeasured.width;
  delete unmeasured.height;
  return unmeasured as SceneElement;
}

test("the story is seven scenes in order, drawn by the script, and plays itself in", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const story = worldTour();
  const board = await openBoard(page, "world-tour", {
    scene: story.elements as unknown as SceneElement[],
  });

  // Everything the script wrote is on the board, and nothing else.
  const loaded = await sceneElements(page);
  expect(loaded.map((element) => element.id)).toEqual(story.elements.map((element) => element.id));
  const frames = loaded.filter((element) => element.type === "frame");
  const frame = (name: string) => frames.find((candidate) => candidate.name === name)!;

  // Hand-drawn throughout: strokes, and colours laid into closed ones.
  const strokes = loaded.filter((element) => element.type === "freedraw");
  expect(strokes.length).toBeGreaterThan(200);
  const coloured = strokes.filter((element) => element.backgroundColor !== "transparent");
  expect(coloured.length).toBeGreaterThan(80);
  for (const stroke of coloured) {
    const points = (stroke as SceneElement & { points: [number, number][] }).points;
    expect(points.at(-1), `${stroke.id} is a closed loop, or its colour is never laid in`).toEqual(
      points[0],
    );
  }

  // The scenes, as the panel lists them: the order the story is told in.
  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  const names = await panel(page).locator(".stop .name").allTextContents();
  expect(names.map((name) => name.trim())).toEqual(SCENES);

  // Kept as the story's file, when asked: what the engine exports for the board it has
  // open, on one line — it is fetched when somebody opens the story, and twelve thousand
  // points pretty-printed are three times the bytes.
  if (process.env.GENERATE_TEMPLATES) {
    const json = await page.evaluate(() => window.__drawEngine!.exportJson());
    await writeFile(STORY, `${JSON.stringify(JSON.parse(json))}\n`, "utf8");
    await writePreview(page, frame("France"));
  }
  // And the file in the repository is the one this script makes today.
  const kept = JSON.parse(await readFile(STORY, "utf8")) as { elements: SceneElement[] };
  const exported = JSON.parse(await page.evaluate(() => window.__drawEngine!.exportJson())) as {
    elements: SceneElement[];
  };
  expect(
    kept.elements.map(withoutTextBox),
    "worldTour.osidraw.json is stale: regenerate it (docs/reference/stories.md)",
  ).toEqual(exported.elements.map(withoutTextBox));

  // At rest a scene is its drawing. France has a tower in it.
  await lookAt(page, frame("France"));
  await expect.poll(() => inkIn(board, frame("France"))).toBeGreaterThan(0.1);

  // Played, the story opens on the whole sheet, and no stop has been drawn on it yet.
  await panel(page).getByRole("button", { name: "▶ Play" }).click();
  await expect(page.getByText("1 / 7")).toBeVisible();
  await waitForCameraStable(page);
  await page.getByRole("button", { name: "Pause the video" }).click();
  for (const stop of ["Home", "France", "Egypt", "Japan", "Brazil"]) {
    expect(await inkIn(board, frame(stop)), `${stop} before the story gets there`).toBeLessThan(
      0.005,
    );
  }

  // Out of the show, everything is back.
  await page.keyboard.press("Escape");
  await expect(page.getByRole("group", { name: "Presentation controls" })).toBeHidden();
  await lookAt(page, frame("France"));
  await expect.poll(() => inkIn(board, frame("France"))).toBeGreaterThan(0.1);
});
