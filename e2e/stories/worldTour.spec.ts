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
 * checked here: that every scene is there in order, that a played scene draws itself, that
 * a held one is alive and the pyramid goes up from the ground (`docs/reference/motion.md`),
 * and that the file in the repository is the one this script makes today.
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

/** Puts a moment of a scene on the board, as the player does once a frame, and waits for it. */
async function showMoment(page: Page, frame: SceneElement, at: number): Promise<void> {
  await page.evaluate(
    ([id, t]) =>
      (
        window.__drawEngine as unknown as { setPlayback(frame: string, t: number): void }
      ).setPlayback(id as string, t as number),
    [frame.id, at] as const,
  );
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
}

/** One number for the picture in a frame's place on screen: the same picture, the same number. */
async function pictureOf(board: Board, frame: SceneElement): Promise<number> {
  const view = await camera(board.page);
  return board.page.evaluate(
    ({ left, top, width, height }) => {
      const canvas = document.querySelector("canvas")!;
      const ratio = canvas.width / canvas.getBoundingClientRect().width;
      const image = canvas
        .getContext("2d")!
        .getImageData(left * ratio, top * ratio, width * ratio, height * ratio);
      // FNV-1a over the pixels.
      let hash = 0x811c9dc5;
      for (const pixel of new Uint32Array(image.data.buffer)) {
        hash = Math.imul(hash ^ pixel, 0x01000193) >>> 0;
      }
      return hash;
    },
    {
      left: frame.x * view.scale + view.x,
      top: frame.y * view.scale + view.y,
      width: frame.width * view.scale,
      height: frame.height * view.scale,
    },
  );
}

/** How much of the very middle of an element's box is its own colour on screen, 0 to 1. */
async function colourAtMiddle(board: Board, element: SceneElement): Promise<number> {
  const colour = element.backgroundColor;
  if (colour === undefined) throw new Error(`${element.id} has no colour to look for`);
  const view = await camera(board.page);
  return board.page.evaluate(
    ({ x, y, colour }) => {
      const canvas = document.querySelector("canvas")!;
      const ratio = canvas.width / canvas.getBoundingClientRect().width;
      const image = canvas.getContext("2d")!.getImageData(x * ratio - 1, y * ratio - 1, 3, 3);
      const want = [1, 3, 5].map((at) => Number.parseInt(colour.slice(at, at + 2), 16));
      let found = 0;
      for (let at = 0; at < image.data.length; at += 4) {
        if (want.every((channel, index) => Math.abs(image.data[at + index]! - channel) <= 8)) {
          found += 1;
        }
      }
      return found / (image.data.length / 4);
    },
    {
      x: (element.x + element.width / 2) * view.scale + view.x,
      y: (element.y + element.height / 2) * view.scale + view.y,
      colour,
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

  // Only what is in a scene can move (`docs/reference/motion.md` › "What moves, and when"),
  // so a motion on anything else is a word that never plays: the panel would show the two
  // on the cover as bobbing, and nothing would ever move them.
  expect(
    loaded
      .filter((element) => element.type !== "frame" && !element.frameId && element.motion)
      .map((element) => element.id),
    "in no scene, and told to move all the same",
  ).toEqual([]);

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
  // And the file in the repository is the one this script makes today. Compared without a
  // text's box: its width and height are the engine's measure of the words in the fonts
  // this machine has, not something the script wrote, and they differ by a pixel or two
  // from one machine to the next.
  const unmeasured = (elements: SceneElement[]) =>
    elements.map((element) => {
      if (element.type !== "text") return element;
      return { ...element, width: 0, height: 0 };
    });
  const kept = JSON.parse(await readFile(STORY, "utf8")) as { elements: SceneElement[] };
  const exported = JSON.parse(await page.evaluate(() => window.__drawEngine!.exportJson())) as {
    elements: SceneElement[];
  };
  expect(
    unmeasured(kept.elements),
    "worldTour.osidraw.json is stale: regenerate it (docs/reference/stories.md)",
  ).toEqual(unmeasured(exported.elements));

  // At rest a scene is its drawing. France has a tower in it.
  await lookAt(page, frame("France"));
  await expect.poll(() => inkIn(board, frame("France"))).toBeGreaterThan(0.1);

  // A group that moves as one says so on every member of it, the same on each: whichever
  // of them is picked up and looked at in the panel says what the whole of it does.
  const asOne = (element: SceneElement) =>
    (element.motion ?? []).filter((motion) => motion.together === true);
  const leaders = new Map<string, SceneElement>();
  for (const element of loaded) {
    const group = element.groupIds?.at(-1);
    if (group === undefined) continue;
    const leader = leaders.get(group) ?? element;
    leaders.set(group, leader);
    expect(asOne(element), `${element.id} moves as its group does`).toEqual(asOne(leader));
  }
  expect(
    [...leaders.values()].filter((leader) => asOne(leader).length > 0).length,
    "the bird, the sun, the palm: groups that move as one",
  ).toBeGreaterThan(10);

  // A held scene is alive. Brazil, long after it is drawn: a quarter of a second on is
  // another picture, and the same moment again is the same one.
  const brazil = frame("Brazil");
  await lookAt(page, brazil);
  await waitForCameraStable(page);
  await showMoment(page, brazil, 20_000);
  const held = await pictureOf(board, brazil);
  await showMoment(page, brazil, 20_250);
  expect(await pictureOf(board, brazil), "Brazil, a moment later").not.toBe(held);
  await showMoment(page, brazil, 20_000);
  expect(await pictureOf(board, brazil), "Brazil, at the same moment again").toBe(held);

  // The great pyramid is built from the ground up: there is a moment its first stone is
  // laid and its cap is not, never one the other way round, and at the end both are.
  const egypt = frame("Egypt");
  const stones = loaded.filter(
    (element) =>
      element.groupIds?.at(-1) ===
      loaded.find((leader) => leader.enter?.kind === "build")?.groupIds?.at(-1),
  );
  expect(stones.length, "six courses, a lit block and one in shadow each").toBe(12);
  // The cap's lit face: the last but one, before the face of it in shadow.
  const [first, cap] = [stones[0]!, stones.at(-2)!];
  await lookAt(page, egypt);
  await waitForCameraStable(page);
  const plan = await page.evaluate(() => window.__drawEngine!.scenePlan());
  const built = plan.find((scene) => scene.frameId === egypt.id)!.drawMs;
  let groundOnly = 0;
  for (let at = 0; at <= built; at += 150) {
    await showMoment(page, egypt, at);
    const [low, high] = [await colourAtMiddle(board, first), await colourAtMiddle(board, cap)];
    if (high > 0) expect(low, `the cap at ${at} ms, on a pyramid with no foot`).toBe(1);
    if (low === 1 && high === 0) groundOnly += 1;
  }
  expect(groundOnly, "moments with the first stone laid and no cap yet").toBeGreaterThan(3);
  await showMoment(page, egypt, built);
  expect(await colourAtMiddle(board, cap), "and at the end it has its cap").toBe(1);
  await page.evaluate(() =>
    (window.__drawEngine as unknown as { clearPlayback(): void }).clearPlayback(),
  );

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
