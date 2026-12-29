import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures.ts";
import { camera, waitForCameraStable, type Board, type SceneElement } from "../board.ts";
import { drawElementSchema } from "../../packages/contract/src/element.ts";
import { openBoard, sceneElements } from "./helpers.ts";
import type { StoryElement } from "./worldTour/pen.ts";
import {
  POINTS_AT_THE_TOP,
  TOWER_TOP,
  onTheBoard,
  travellers,
  worldTour,
} from "./worldTour/story.ts";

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
 *
 * And of the rig (`docs/reference/rig.md`), in the second test: the script writes a joint,
 * a pin and a number of degrees, and only the canvas says whether a hand then goes where
 * its arm goes, whether an arm raised once is still up a minute later and from the next
 * scene, whether a mouth opens when its bubble starts and not at some other time, and
 * whether the arm that points does point — which is asked of the engine, since an angle
 * is the engine's to work out.
 */

const STORY = fileURLToPath(
  new URL("../../apps/web/src/lib/stories/worldTour.osidraw.json", import.meta.url),
);
const PREVIEW = fileURLToPath(
  new URL("../../apps/web/static/stories/worldTour.png", import.meta.url),
);

const SCENES = ["The world", "Home", "France", "Egypt", "Japan", "Brazil", "The end"];

const panel = (page: Page) => page.getByRole("dialog", { name: "Board" });

/** A place on the board: a frame, an element, or the room round a few of them. */
type Box = { x: number; y: number; width: number; height: number };

/** The box round `boxes`, `pad` wider on every side. */
function around(boxes: readonly Box[], pad = 0): Box {
  const left = Math.min(...boxes.map((box) => box.x)) - pad;
  const top = Math.min(...boxes.map((box) => box.y)) - pad;
  return {
    x: left,
    y: top,
    width: Math.max(...boxes.map((box) => box.x + box.width)) + pad - left,
    height: Math.max(...boxes.map((box) => box.y + box.height)) + pad - top,
  };
}

/** Puts the camera on a frame, as presenting does: the frame fitted to the canvas. */
async function lookAt(page: Page, frame: Box): Promise<void> {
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

/** Two frames, so the picture asked for is the one read. */
const painted = (page: Page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );

/**
 * Puts a moment of a scene on the board, as the player does once a frame, and waits for
 * it. `show` is the show's own clock — the time since Play, which the loops run from
 * (`docs/reference/playback.md`); not said, it is the scene's.
 */
async function showMoment(
  page: Page,
  frame: SceneElement,
  at: number,
  show?: number,
): Promise<void> {
  await page.evaluate(
    ([id, t, clock]) =>
      (
        window.__drawEngine as unknown as {
          setPlayback(frame: string, t: number, show?: number): void;
        }
      ).setPlayback(id as string, t as number, clock ?? undefined),
    [frame.id, at, show ?? null] as const,
  );
  await painted(page);
}

/** The board as it is drawn, with no scene played. */
async function atRest(page: Page): Promise<void> {
  await page.evaluate(() =>
    (window.__drawEngine as unknown as { clearPlayback(): void }).clearPlayback(),
  );
  await painted(page);
}

/** What `inside` counts in a place on the board: one colour, or the dark of a line. */
type Looked = { colour: string } | { dark: true };

/**
 * How many pixels of a place on the board are `what`: a marker's colour, give or take what
 * the edge of a line does to it, or ink. Counted, so that it is the same number wherever
 * in the place the thing has got to.
 */
async function inside(board: Board, place: Box, what: Looked): Promise<number> {
  const view = await camera(board.page);
  return board.page.evaluate(
    ({ left, top, width, height, what }) => {
      const canvas = document.querySelector("canvas")!;
      const ratio = canvas.width / canvas.getBoundingClientRect().width;
      const image = canvas
        .getContext("2d")!
        .getImageData(left * ratio, top * ratio, width * ratio, height * ratio);
      const want =
        "colour" in what
          ? [1, 3, 5].map((at) => Number.parseInt(what.colour.slice(at, at + 2), 16))
          : null;
      let found = 0;
      for (let at = 0; at < image.data.length; at += 4) {
        const [r, g, b] = [image.data[at]!, image.data[at + 1]!, image.data[at + 2]!];
        const is = want
          ? Math.abs(r - want[0]!) <= 10 &&
            Math.abs(g - want[1]!) <= 10 &&
            Math.abs(b - want[2]!) <= 10
          : image.data[at + 3]! > 128 && r < 90 && g < 90 && b < 90;
        if (is) found += 1;
      }
      return found;
    },
    {
      left: place.x * view.scale + view.x,
      top: place.y * view.scale + view.y,
      width: place.width * view.scale,
      height: place.height * view.scale,
      what,
    },
  );
}

/** One number for the picture in a frame's place on screen: the same picture, the same number. */
async function pictureOf(board: Board, frame: Box): Promise<number> {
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

/**
 * A small picture of one scene, for the story's card: the canvas, scaled down. The scene
 * **as it is played**, a little into its hold — at rest nobody has raised an arm yet, and
 * the card is of the story, not of the drawing it starts from.
 */
async function writePreview(page: Page, frame: SceneElement): Promise<void> {
  await lookAt(page, frame);
  await page.waitForTimeout(600);
  const plan = await page.evaluate(() => window.__drawEngine!.scenePlan());
  await showMoment(page, frame, plan.find((scene) => scene.frameId === frame.id)!.drawMs + 1200);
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
  await atRest(page);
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
  // on the cover as bobbing, and nothing would ever move them. The same for a joint and
  // for an act.
  expect(
    loaded
      .filter(
        (element) =>
          element.type !== "frame" &&
          !element.frameId &&
          (element.motion || element.joint || element.acts),
      )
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

/**
 * Every scene of the gallery's story as the engine planned it before a scene's length
 * could come from anything but a typed hold — engine `46031c6`, read off the story's own
 * file: how long it takes to draw and how long it then stays, in milliseconds, to the last
 * digit of a double. 46,052.4476268371 ms in all.
 *
 * It is here so that a board made before the length rule
 * (`docs/reference/playback.md` › "How long a scene lasts") **cannot change by a
 * millisecond without this failing**. If the story itself is redrawn, these are read off
 * the new file and written here again; a change to the engine never moves them.
 */
const PLAN_BEFORE_THE_LENGTH_RULE = [
  { frameId: "world", drawMs: 1979.9999999999998, holdMs: 1200, transition: "fly" },
  { frameId: "home", drawMs: 3930.0000000000036, holdMs: 2400, transition: "fly" },
  { frameId: "france", drawMs: 4374.061845537547, holdMs: 2400, transition: "fly" },
  { frameId: "egypt", drawMs: 6220.000000000003, holdMs: 2400, transition: "fly" },
  { frameId: "japan", drawMs: 5230, holdMs: 2400, transition: "fly" },
  { frameId: "brazil", drawMs: 6098.385781299544, holdMs: 2400, transition: "fly" },
  { frameId: "end", drawMs: 1020, holdMs: 4000, transition: "fly" },
];

test("the gallery's story lasts to the millisecond what it lasted before a scene's length could come from its words, and is written as it was", async ({
  page,
}) => {
  test.setTimeout(120_000);
  // The file the gallery opens, not what the script would write today: this is about a
  // board that was already made.
  const text = await readFile(STORY, "utf8");
  const file = JSON.parse(text) as { elements: SceneElement[] };
  for (const element of file.elements) {
    expect(element.scene?.note, `${element.id} was made before a scene had a sentence`).toBe(
      undefined,
    );
    expect(element.scene?.target, `${element.id} was made before a scene had a target`).toBe(
      undefined,
    );
  }
  await openBoard(page, "world-tour", { scene: file.elements });

  // Exactly: `toEqual` on a number is `Object.is`, so the last bit of each double counts.
  const plan = await page.evaluate(() => window.__drawEngine!.scenePlan());
  expect(plan).toEqual(PLAN_BEFORE_THE_LENGTH_RULE);
  expect(
    plan.reduce((sum, scene) => sum + scene.drawMs + scene.holdMs, 0),
    "the whole of it",
  ).toBe(46052.4476268371);

  // And the engine writes it back character for character: not one new word on a frame
  // that says none, nothing reordered, nothing rounded.
  const written = await page.evaluate(
    () => (JSON.parse(window.__drawEngine!.exportJson()) as { elements: unknown[] }).elements,
  );
  expect(written).toHaveLength(file.elements.length);
  expect(JSON.stringify(written)).toBe(JSON.stringify(file.elements));
});

test("the two of them are rigged: a hand goes with its arm, a raised arm stays up, a mouth talks while its bubble is written", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const story = worldTour();
  const board = await openBoard(page, "world-tour", {
    scene: story.elements as unknown as SceneElement[],
  });
  const loaded = await sceneElements(page);
  const frame = (name: string) =>
    loaded.find((candidate) => candidate.type === "frame" && candidate.name === name)!;
  const plan = await page.evaluate(() => window.__drawEngine!.scenePlan());
  const timing = (scene: SceneElement) => plan.find((one) => one.frameId === scene.id)!;
  const who = travellers();
  // An element of the script, as the board has it: the same id, where the engine put it.
  const onBoard = (element: StoryElement) => loaded.find((one) => one.id === element.id)!;
  const padded = (element: StoryElement, pad: number) => around([onBoard(element)], pad);

  // The file has all of it, and nothing the contract would strip: a field the schema does
  // not know is dropped without a word where a board is saved, and a figure whose pins
  // were dropped is thirty loose strokes.
  const kept = JSON.parse(await readFile(STORY, "utf8")) as { elements: SceneElement[] };
  for (const element of kept.elements) {
    expect(drawElementSchema.parse(element), `${element.id}, through the contract`).toEqual(
      element,
    );
  }
  const motions = kept.elements.flatMap((element) => element.motion ?? []);
  const said = {
    joints: kept.elements.filter((element) => element.joint).length,
    pinned: kept.elements.filter((element) => element.joint?.to).length,
    trailing: kept.elements.filter((element) => element.joint?.loose).length,
    acting: kept.elements.filter((element) => element.acts).length,
    bouncing: kept.elements.filter((element) => element.acts?.some((act) => act.ease)).length,
    hiding: kept.elements.filter((element) => element.acts?.some((act) => act.seen === false))
      .length,
    talking: motions.filter((motion) => motion.kind === "talk").length,
    blinking: motions.filter((motion) => motion.kind === "blink").length,
    offBeat: motions.filter((motion) => motion.offset !== undefined).length,
    scratched: kept.elements.filter((element) => element.enter?.kind === "scratch").length,
  };
  // Five of each of them: a figure's every part but the one that carries the rest.
  expect(said.joints, "joints").toBe(5 * (20 + 13));
  expect(said.pinned, "pinned to something").toBe(said.joints);
  expect(said.trailing, "bunches, tails and tufts that trail").toBe(5 * (2 + 4));
  expect(said.acting, "things that do something once").toBeGreaterThan(30);
  expect(said.bouncing, "arms thrown up past where they end, and a head").toBe(5);
  expect(said.hiding, "mouths, shut and open, each hidden in its turn").toBe(5 * 4);
  expect(said.talking, "mouths and beaks that talk").toBe(10);
  expect(said.blinking, "eyes").toBe(5 * (2 + 2));
  expect(said.offBeat, "the other leg, and a bird's eyes").toBeGreaterThanOrEqual(2 + 10);
  expect(said.scratched, "one thing is scratched out").toBe(1);
  // Rigged with what the panel's rows write and nothing else: "On the other beat" is half
  // a cycle, and "Trails behind" is a little (120 ms) or a lot (260 ms). The same is held
  // against the rows' own constants in `apps/web/src/lib/stories/index.test.ts`.
  expect(
    [...new Set(motions.flatMap((motion) => (motion.offset === undefined ? [] : [motion.offset])))],
    "every motion off the first beat is on the other one",
  ).toEqual([0.5]);
  expect(
    [...new Set(kept.elements.flatMap((element) => element.joint?.loose ?? []))],
    "everything that trails, trails a little",
  ).toEqual([120]);

  // --- Home: she raises her arm to wave, and it stays up. ---------------------------------
  const home = frame("Home");
  const her = who.home.her;
  const arm = her.arms.near;
  const SKIN = { colour: "#ffd8a8" };
  // Where her hand is as it is drawn, and where a raised one is: beside her head, on the
  // side she faces. Nothing else there is the colour of her skin.
  const down = padded(arm.fore, 2);
  const head = onBoard(her.head);
  const up: Box = {
    x: head.x + head.width + 6,
    y: head.y - 4,
    width: 46,
    height: head.height + 8,
  };
  await lookAt(page, around([onBoard(her.skirt), head, onBoard(who.home.said.her)], 70));
  await waitForCameraStable(page);
  await atRest(page);
  expect(await inside(board, down, SKIN), "at rest: her hand, by her side").toBeGreaterThan(40);
  expect(await inside(board, up, SKIN), "at rest: no hand beside her head").toBe(0);

  // A pinned part follows. The act is the upper arm's and the forearm's own; nothing tells
  // the hand where the elbow has gone but the pin.
  const held = timing(home).drawMs + timing(home).holdMs;
  await showMoment(page, home, held);
  expect(await inside(board, up, SKIN), "played: her hand is up beside her head").toBeGreaterThan(
    40,
  );
  expect(await inside(board, down, SKIN), "played: and not by her side").toBe(0);

  // An act is held: a minute on it is still up, and from the next scene too.
  await showMoment(page, home, 60_000);
  expect(await inside(board, up, SKIN), "a minute later: still up").toBeGreaterThan(40);
  await showMoment(page, frame("France"), 500);
  expect(await inside(board, up, SKIN), "from the next scene: still up").toBeGreaterThan(40);
  expect(await inside(board, down, SKIN), "from the next scene: not down").toBe(0);

  // Her mouth: shut until her bubble starts, talking while it is written, shut by the end.
  // A bubble's tail is drawn before the round the words go in, and the round is what is
  // looked for here — so "before" is a quarter of a second before the round begins, which
  // is before the tail does.
  const mouth = padded(her.mouth.open[0]!, 3);
  const MOUTH = { colour: "#c92a2a" };
  const bubble = padded(who.home.said.her, -6);
  let begun = -1;
  for (let at = 0; at <= timing(home).drawMs && begun < 0; at += 50) {
    await showMoment(page, home, at);
    if ((await inside(board, bubble, { dark: true })) > 20) begun = at;
  }
  expect(begun, "her bubble starts to be drawn").toBeGreaterThan(0);
  await showMoment(page, home, begun - 250);
  expect(await inside(board, mouth, MOUTH), "before her bubble: her mouth is shut").toBe(0);
  const open: number[] = [];
  for (let at = begun + 50; at <= begun + 400; at += 50) {
    await showMoment(page, home, at);
    open.push(await inside(board, mouth, MOUTH));
  }
  expect(
    open.filter((red) => red > 30).length,
    `while it is written, her mouth is open more often than not: ${open.join(" ")}`,
  ).toBeGreaterThanOrEqual(4);
  expect(Math.min(...open), `and it is talking, not held open: ${open.join(" ")}`).toBeLessThan(
    Math.max(...open) * 0.6,
  );
  await showMoment(page, home, held);
  expect(await inside(board, mouth, MOUTH), "by the end of the scene it is shut again").toBe(0);

  // Her eyes: shut for a moment of the show's clock, and open the rest of it. The engine's
  // `BLINK_MS` is 3,600, and the last 160 of each are the blink.
  const eyes = around(her.eyes.map(onBoard), 1);
  await showMoment(page, home, held, 36_000 - 1000);
  const wide = await inside(board, eyes, { dark: true });
  await showMoment(page, home, held, 36_000 - 80);
  expect(await inside(board, eyes, { dark: true }), `eyes shut, of ${wide} open`).toBeLessThan(
    wide * 0.5,
  );

  // --- France: she points at the top of the tower. ----------------------------------------
  // The two turns are in the script as numbers. They are the engine's: "Reach for…" at
  // the top of the tower gives them again.
  const france = frame("France");
  await atRest(page);
  await lookAt(page, france);
  await waitForCameraStable(page);
  const view = await camera(page);
  const [topX, topY] = onTheBoard("france", TOWER_TOP);
  const pointing = who.france.her.arms.near;
  const reached = await page.evaluate(
    ({ fore, upper, sx, sy }) => {
      const engine = window.__drawEngine as unknown as {
        select(ids: string[]): void;
        reachActAt(index: number, sx: number, sy: number): boolean;
        exportJson(): string;
        undo(): void;
      };
      engine.select([fore]);
      const did = engine.reachActAt(0, sx, sy);
      const { elements } = JSON.parse(engine.exportJson()) as {
        elements: { id: string; acts?: { turn?: number }[] }[];
      };
      const turn = (id: string) => elements.find((one) => one.id === id)?.acts?.[0]?.turn;
      const answer = { did, upper: turn(upper), fore: turn(fore) };
      engine.undo();
      engine.select([]);
      return answer;
    },
    {
      fore: pointing.fore.id,
      upper: pointing.upper.id,
      sx: topX * view.scale + view.x,
      sy: topY * view.scale + view.y,
    },
  );
  expect(reached.did, "the engine can reach for the top of the tower with her arm").toBe(true);
  expect(
    Math.abs(reached.upper! - POINTS_AT_THE_TOP[0]),
    `her upper arm: the engine says ${reached.upper}`,
  ).toBeLessThan(0.5);
  expect(
    Math.abs(reached.fore! - POINTS_AT_THE_TOP[1]),
    `her forearm: the engine says ${reached.fore}`,
  ).toBeLessThan(0.5);

  // Those two numbers are the engine's; that they are on HER arm, begin while the scene is
  // still held and are not hidden behind her bunch is the canvas's to say. The acts the
  // story has are those turns, and played, her hand is on the line from her shoulder to
  // the top of the tower — and not where it lies as drawn.
  const [upperArm, foreArm] = [onBoard(pointing.upper), onBoard(pointing.fore)];
  expect(
    [upperArm.acts?.[0]?.turn, foreArm.acts?.[0]?.turn],
    "the story's own acts are those two turns",
  ).toEqual([...POINTS_AT_THE_TOP]);
  const jointOn = (part: SceneElement) => ({
    x: part.x + part.joint!.x,
    y: part.y + part.joint!.y,
  });
  const [shoulder, elbow] = [jointOn(upperArm), jointOn(foreArm)];
  const upperLong = Math.hypot(elbow.x - shoulder.x, elbow.y - shoulder.y);
  const foreLong = Math.max(
    ...foreArm.points!.map(([px, py]) =>
      Math.hypot(foreArm.x + px! - elbow.x, foreArm.y + py! - elbow.y),
    ),
  );
  // The tower's top is out of her reach, so the arm is straight towards it: the hand is
  // most of the arm's length along that line.
  const towards = Math.atan2(topY - shoulder.y, topX - shoulder.x);
  const along = (far: number) => ({
    x: shoulder.x + far * Math.cos(towards),
    y: shoulder.y + far * Math.sin(towards),
  });
  const hand = along(upperLong + foreLong * 0.6);
  const pointed: Box = { x: hand.x - 9, y: hand.y - 9, width: 18, height: 18 };
  const lies = padded(pointing.fore, 2);
  await lookAt(
    page,
    around([onBoard(who.france.her.skirt), onBoard(who.france.her.head), pointed, lies], 50),
  );
  await waitForCameraStable(page);
  await atRest(page);
  const skin = { colour: "#ffd8a8" };
  expect(await inside(board, lies, skin), "at rest: her hand, by her side").toBeGreaterThan(40);
  expect(await inside(board, pointed, skin), "at rest: nothing on the line to the tower").toBe(0);
  const shown = timing(france).drawMs + timing(france).holdMs;
  await showMoment(page, france, shown);
  expect(
    await inside(board, pointed, skin),
    "played: her hand is on the line from her shoulder to the top of the tower",
  ).toBeGreaterThan(40);
  expect(await inside(board, lies, skin), "played: and not by her side").toBe(0);
  await atRest(page);

  // --- Egypt: Pip speaks when its bubble comes, long after it arrived. --------------------
  // Its beak is one colour shut and open, so it is counted: an open beak is twice the
  // beak a shut one is, and a talking one goes between the two.
  const egypt = frame("Egypt");
  const bird = who.egypt.bird;
  const BEAK = { colour: "#ff922b" };
  const birdHead = onBoard(bird.head);
  // Its head and what is in front of it: it faces left here, and its head goes up and down.
  const beak: Box = {
    x: birdHead.x - 30,
    y: birdHead.y - 14,
    width: 30 + birdHead.width / 2,
    height: birdHead.height + 28,
  };
  await lookAt(page, around([birdHead, onBoard(bird.body), onBoard(who.egypt.said.bird)], 40));
  await waitForCameraStable(page);
  const chirp = padded(who.egypt.said.bird, -6);
  let chirped = -1;
  for (let at = 3600; at <= timing(egypt).drawMs && chirped < 0; at += 50) {
    await showMoment(page, egypt, at);
    if ((await inside(board, chirp, { dark: true })) > 20) chirped = at;
  }
  expect(chirped, "its bubble starts to be drawn").toBeGreaterThan(0);
  await showMoment(page, egypt, chirped - 700);
  const shut = await inside(board, beak, BEAK);
  expect(shut, "its beak, shut").toBeGreaterThan(60);
  await showMoment(page, egypt, chirped - 250);
  expect(
    Math.abs((await inside(board, beak, BEAK)) - shut),
    "just before its bubble: still shut",
  ).toBeLessThan(shut * 0.25);
  const chirping: number[] = [];
  for (let at = chirped + 50; at <= chirped + 400; at += 50) {
    await showMoment(page, egypt, at);
    chirping.push(await inside(board, beak, BEAK));
  }
  expect(
    Math.max(...chirping),
    `while it is written its beak opens (shut, it is ${shut}): ${chirping.join(" ")}`,
  ).toBeGreaterThan(shut * 1.4);

  // --- The end: the clouds of France are still drifting, on the show's clock. -------------
  const end = frame("The end");
  await atRest(page);
  await lookAt(page, france);
  await waitForCameraStable(page);
  // Its sky, and nothing in it but the two clouds: where they are drawn, and room to drift.
  const [skyLeft, skyTop] = onTheBoard("france", [760, 40]);
  const [skyRight, skyBottom] = onTheBoard("france", [1200, 210]);
  const above: Box = {
    x: skyLeft,
    y: skyTop,
    width: skyRight - skyLeft,
    height: skyBottom - skyTop,
  };
  await showMoment(page, end, 500, 44_000);
  expect(await inside(board, above, { dark: true }), "the clouds' line").toBeGreaterThan(200);
  const sky = await pictureOf(board, above);
  await showMoment(page, end, 500, 44_000 + 2250);
  expect(await pictureOf(board, above), "France's sky, later in the end").not.toBe(sky);
  await showMoment(page, end, 500, 44_000);
  expect(await pictureOf(board, above), "France's sky, at the same two clocks again").toBe(sky);
  await atRest(page);
});
