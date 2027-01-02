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
  STROLL,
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
 *
 * And of the walk (`docs/reference/motion.md` › "Only while it is going somewhere"), in
 * the third: the script writes one act on her skirt and a word on each leg. That her feet
 * then step apart and together while she crosses the scene, stop when she does, and leave
 * her standing exactly as a figure drawn on her mark stands, is the canvas's to say.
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

  // The five names over the stops are told off, one at a beat in the order of the way
  // round: every count from none to five is seen, each name whole from its first moment,
  // and never the fourth before the third.
  const world = frame("The world");
  const stops = loaded.filter((element) => /^\d\. /.test(element.text ?? ""));
  expect(stops.map((stop) => stop.text)).toEqual(
    ["Home", "France", "Egypt", "Japan", "Brazil"].map((stop, index) => `${index + 1}. ${stop}`),
  );
  await lookAt(page, world);
  await waitForCameraStable(page);
  const { drawMs } = (await page.evaluate(() => window.__drawEngine!.scenePlan())).find(
    (scene) => scene.frameId === world.id,
  )!;
  const inkOf = async (at: number) => {
    await showMoment(page, world, at);
    return Promise.all(stops.map((stop) => inkIn(board, stop)));
  };
  // From when the way round is drawn, which runs under two of them, to when they are there.
  const [before, whole] = [await inkOf(drawMs - 720), await inkOf(drawMs)];
  const counted: number[] = [];
  for (let at = drawMs - 720; at <= drawMs; at += 40) {
    const ink = await inkOf(at);
    counted.push(ink.filter((share, index) => share !== before[index]).length);
    expect(ink, `at ${at} ms the first ${counted.at(-1)} are whole and the rest not there`).toEqual(
      stops.map((_, index) => (index < counted.at(-1)! ? whole : before)[index]),
    );
  }
  expect([...new Set(counted)], "one more at each beat").toEqual([0, 1, 2, 3, 4, 5]);
  await atRest(page);

  // Played, the story opens on the whole sheet, and no stop has been drawn on it yet.
  await panel(page).getByRole("button", { name: "▶ Play" }).click();
  await expect(page.getByText("1 / 7")).toBeVisible();
  await waitForCameraStable(page);
  // The bar may have left the picture meanwhile, and is back when the pointer moves.
  await page.mouse.move(600, 300);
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
 * could come from anything but a typed hold — engine `46031c6`, given the story's own file
 * as it was once she walked in Japan: how long it takes to draw and how long it then stays,
 * in milliseconds, to the last digit of a double. The first scene's was read again when its
 * five names were cut in on a beat (it was 1979.9999999999998); the other six are as they
 * were. 46,420.44762683709 ms in all.
 *
 * It is here so that a board made before the length rule
 * (`docs/reference/playback.md` › "How long a scene lasts") **cannot change by a
 * millisecond without this failing**. If the story itself is redrawn, these are read off
 * the new file and written here again; a change to the engine never moves them.
 */
const PLAN_BEFORE_THE_LENGTH_RULE = [
  { frameId: "world", drawMs: 2348, holdMs: 1200, transition: "fly" },
  { frameId: "home", drawMs: 3930.0000000000036, holdMs: 2400, transition: "fly" },
  { frameId: "france", drawMs: 4374.061845537547, holdMs: 2400, transition: "fly" },
  { frameId: "egypt", drawMs: 6220.000000000003, holdMs: 2400, transition: "fly" },
  { frameId: "japan", drawMs: 5229.999999999998, holdMs: 2400, transition: "fly" },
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
  ).toBe(46420.44762683709);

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
    stiff: motions.filter((motion) => motion.stiff !== undefined).length,
    going: motions.filter((motion) => motion.going !== undefined).length,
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
  expect(said.stiff, "legs that do not bend: two dancers' in Brazil, and hers in Japan").toBe(6);
  expect(said.going, "her two legs and the bounce of her walk, in Japan").toBe(3);
  // A box is ticked or it is not: the engine never stores a "no", and neither does a row.
  expect(
    motions.flatMap((motion) => [motion.stiff, motion.going]).filter((said) => said === false),
    "nothing is told not to be stiff, or not to be going",
  ).toEqual([]);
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

/**
 * Where a colour is in a place on the board, from left to right, in the board's units.
 * Closely that colour, and three pixels of it or more in a column: the edge of a black
 * line on white paper goes through every grey there is, one pixel at a time.
 */
async function across(
  board: Board,
  place: Box,
  colour: string,
): Promise<{ from: number; to: number } | null> {
  const view = await camera(board.page);
  const found = await board.page.evaluate(
    ({ left, top, width, height, colour }) => {
      const canvas = document.querySelector("canvas")!;
      const ratio = canvas.width / canvas.getBoundingClientRect().width;
      const image = canvas
        .getContext("2d")!
        .getImageData(left * ratio, top * ratio, width * ratio, height * ratio);
      const want = [1, 3, 5].map((at) => Number.parseInt(colour.slice(at, at + 2), 16));
      const columns = new Uint16Array(image.width);
      for (let at = 0; at < image.data.length; at += 4) {
        if (want.every((channel, index) => Math.abs(image.data[at + index]! - channel) <= 6)) {
          columns[(at / 4) % image.width]! += 1;
        }
      }
      let [least, most] = [Infinity, -Infinity];
      columns.forEach((count, column) => {
        if (count >= 3) [least, most] = [Math.min(least, column), Math.max(most, column)];
      });
      return most < least ? null : { least: least / ratio, most: (most + 1) / ratio };
    },
    {
      left: place.x * view.scale + view.x,
      top: place.y * view.scale + view.y,
      width: place.width * view.scale,
      height: place.height * view.scale,
      colour,
    },
  );
  if (!found) return null;
  return {
    from: place.x + found.least / view.scale,
    to: place.x + found.most / view.scale,
  };
}

/** The pixels of a place on the board, as the canvas has them. */
async function pixelsOf(board: Board, place: Box): Promise<Buffer> {
  const view = await camera(board.page);
  const data = await board.page.evaluate(
    ({ left, top, width, height }) => {
      const canvas = document.querySelector("canvas")!;
      const ratio = canvas.width / canvas.getBoundingClientRect().width;
      const image = canvas
        .getContext("2d")!
        .getImageData(
          Math.round(left * ratio),
          Math.round(top * ratio),
          Math.round(width * ratio),
          Math.round(height * ratio),
        );
      let text = "";
      for (let at = 0; at < image.data.length; at += 0x8000) {
        text += String.fromCharCode(...image.data.subarray(at, at + 0x8000));
      }
      return btoa(text);
    },
    {
      left: place.x * view.scale + view.x,
      top: place.y * view.scale + view.y,
      width: place.width * view.scale,
      height: place.height * view.scale,
    },
  );
  return Buffer.from(data, "base64");
}

/** How many pixels of two pictures of one place are not the same colour, give or take an edge. */
function differing(one: Buffer, other: Buffer): number {
  if (one.length !== other.length) return Infinity;
  let count = 0;
  for (let at = 0; at < one.length; at += 4) {
    const apart = Math.max(
      Math.abs(one[at]! - other[at]!),
      Math.abs(one[at + 1]! - other[at + 1]!),
      Math.abs(one[at + 2]! - other[at + 2]!),
    );
    if (apart > 48) count += 1;
  }
  return count;
}

test("in Japan Mia walks to her mark before she speaks: her feet step while she travels, and she stands there as one drawn there does", async ({
  page,
  context,
}) => {
  test.setTimeout(180_000);
  const story = worldTour();
  const board = await openBoard(page, "world-tour", {
    scene: story.elements as unknown as SceneElement[],
  });
  const loaded = await sceneElements(page);
  const japan = loaded.find((one) => one.type === "frame" && one.name === "Japan")!;
  const plan = await page.evaluate(() => window.__drawEngine!.scenePlan());
  const timing = plan.find((one) => one.frameId === japan.id)!;
  const who = travellers().japan;
  const onBoard = (element: StoryElement) => loaded.find((one) => one.id === element.id)!;
  const [skirt, legs] = [onBoard(who.her.skirt), who.her.legs.map(onBoard)];

  // What the script wrote is what the panel writes: Walks and Walks, other leg on her legs
  // with Amount at Big, "Only while it is going somewhere" on a small bob of her skirt,
  // and one act on the skirt that moves it — the rest of her is pinned.
  const step = { kind: "swing", amount: "big", stiff: true, going: true };
  expect(
    legs.map((leg) => leg.motion),
    "her legs walk, on opposite beats",
  ).toEqual([[step], [{ ...step, offset: 0.5 }]]);
  expect(skirt.motion, "and she bounces as she goes").toEqual([
    { kind: "bob", amount: "small", going: true },
  ]);
  // How far across the board her mark is from where she is drawn.
  const walked = onTheBoard("japan", [STROLL.to, 0])[0] - onTheBoard("japan", [STROLL.from, 0])[0];
  expect(skirt.acts?.length, "one act: she goes there, and stays").toBe(1);
  const act = skirt.acts![0]!;
  expect([act.at, act.over, act.dy ?? 0]).toEqual([STROLL.at, STROLL.over, 0]);
  expect(Math.abs(act.dx! - walked), `it moves her ${act.dx} for ${walked}`).toBeLessThan(0.001);
  expect(walked, "to her left: she faces that way").toBeLessThan(-100);

  // All of her, as she is drawn; where that is once she has walked; and the strip of
  // ground her shoes cross. Nothing else in the scene is the colour of a shoe.
  const SHOE = "#343a40";
  const members = loaded.filter((one) => one.groupIds?.at(-1) === skirt.groupIds!.at(-1));
  const shoes = members.filter((one) => one.backgroundColor === SHOE);
  expect(shoes.length, "two shoes").toBe(2);
  const drawn = around(members);
  const there = { ...drawn, x: drawn.x + walked };
  const feet = around(shoes, 6);
  const strip: Box = {
    x: feet.x + walked - 40,
    y: feet.y,
    width: feet.width - walked + 80,
    height: feet.height,
  };
  await lookAt(page, around([drawn, there], 30));
  await waitForCameraStable(page);

  // "Move it to…" and a click on her mark write that act: the engine is asked again, with
  // a click where the middle of her skirt is to be — her mark across, as high as it is.
  const view = await camera(page);
  const mark = {
    x: onTheBoard("japan", [STROLL.to, 0])[0],
    y: skirt.y + skirt.height / 2,
  };
  await atRest(page);
  const moved = await page.evaluate(
    ({ id, sx, sy }) => {
      const engine = window.__drawEngine as unknown as {
        select(ids: string[]): void;
        moveActTo(index: number, sx: number, sy: number): boolean;
        exportJson(): string;
        undo(): void;
      };
      engine.select([id]);
      const did = engine.moveActTo(0, sx, sy);
      const { elements } = JSON.parse(engine.exportJson()) as {
        elements: { id: string; acts?: { dx?: number; dy?: number }[] }[];
      };
      const written = elements.find((one) => one.id === id)?.acts?.[0];
      engine.undo();
      engine.select([]);
      return { did, dx: written?.dx ?? 0, dy: written?.dy ?? 0 };
    },
    { id: skirt.id, sx: mark.x * view.scale + view.x, sy: mark.y * view.scale + view.y },
  );
  expect(moved.did, "the engine can move her skirt's act to her mark").toBe(true);
  // A skirt drawn by hand is not quite as far to one side of her as to the other.
  expect(Math.abs(moved.dx - act.dx!), `across: the engine says ${moved.dx}`).toBeLessThan(2);
  expect(Math.abs(moved.dy), `and no way down: the engine says ${moved.dy}`).toBeLessThan(0.5);
  expect((await sceneElements(page)).find((one) => one.id === skirt.id)!.acts).toEqual(skirt.acts);

  // Her feet as they are drawn: together, under her, where she sets off from.
  await atRest(page);
  const standing = (await across(board, strip, SHOE))!;
  const wide = standing.to - standing.from;
  const near = (one: number, other: number) => Math.abs(one - other) <= 1.5;
  const stands = (span: { from: number; to: number } | null, shifted: number) =>
    span !== null &&
    near(span.from, standing.from + shifted) &&
    near(span.to, standing.to + shifted);

  // The scene, 40 ms at a time, until it is drawn and for its hold.
  const spans: { t: number; span: { from: number; to: number } | null }[] = [];
  for (let t = 0; t <= timing.drawMs + timing.holdMs; t += 40) {
    await showMoment(page, japan, t);
    spans.push({ t, span: await across(board, strip, SHOE) });
  }
  // She is drawn where she sets off from, and stands there for a moment, whole.
  const setOff = [...spans].reverse().find(({ span }) => stands(span, 0));
  expect(setOff, "she is drawn standing where she sets off from").toBeDefined();
  // She is on her mark from some moment on, and never leaves it: feet together again.
  const before = spans.map(({ span }) => !stands(span, walked)).lastIndexOf(true);
  const arrived = spans[before + 1];
  const last = spans.at(-1)!.span;
  expect(
    arrived,
    `she comes to stand on her mark, feet together: at the end her shoes are from ${last?.from} to ${last?.to}, and ${standing.from + walked} to ${standing.to + walked} is her mark`,
  ).toBeDefined();
  expect(arrived!.t, "after she set off").toBeGreaterThan(setOff!.t);
  expect(
    arrived!.t - setOff!.t,
    `the walk takes about as long as its act: ${setOff!.t} to ${arrived!.t} ms`,
  ).toBeLessThanOrEqual(STROLL.over + 80);
  expect(arrived!.t - setOff!.t).toBeGreaterThan(STROLL.over * 0.6);
  expect(
    timing.drawMs + timing.holdMs - arrived!.t,
    "and she stands there for the rest of the scene",
  ).toBeGreaterThan(3000);

  // In between she travels, and her feet step: apart, together, apart — a stride each
  // time they are well apart after having been together.
  const walking = spans.filter(({ t }) => t > setOff!.t && t < arrived!.t);
  const widths = walking.map(({ span }) => (span ? span.to - span.from : 0));
  let [strides, together] = [0, true];
  for (const width of widths) {
    if (together && width > wide + 20) [strides, together] = [strides + 1, false];
    else if (!together && width < wide + 8) together = true;
  }
  expect(
    strides,
    `her feet go apart and together as she goes (${widths.map(Math.round).join(" ")}, of ${Math.round(wide)} standing)`,
  ).toBeGreaterThanOrEqual(2);
  const places = walking.map(({ span }) => (span ? (span.from + span.to) / 2 : NaN));
  expect(
    places.every((place, index) => index === 0 || place <= places[index - 1]! + 14),
    `and she goes one way, to her mark (${places.map(Math.round).join(" ")})`,
  ).toBe(true);

  // Before she speaks: her bubble's round has no line yet when she comes to stand.
  const bubble = around([onBoard(who.said.her)], -6);
  await lookAt(page, around([there, onBoard(who.said.her)], 30));
  await waitForCameraStable(page);
  // And her mouth, which is told when to open in milliseconds after she arrived
  // (`STROLL.says`), opens as the bubble's round begins and not while she is walking.
  const MOUTH = { colour: "#c92a2a" };
  const lips = around([onBoard(who.her.mouth.open[0]!)], 3);
  const mouth = { ...lips, x: lips.x + walked };
  await showMoment(page, japan, arrived!.t);
  expect(await inside(board, bubble, { dark: true }), "no bubble yet as she arrives").toBe(0);
  expect(await inside(board, mouth, MOUTH), "and her mouth is shut as she arrives").toBe(0);
  let begun = -1;
  for (let t = arrived!.t; t <= arrived!.t + 800 && begun < 0; t += 40) {
    await showMoment(page, japan, t);
    if ((await inside(board, bubble, { dark: true })) > 20) begun = t;
  }
  expect(begun, "and then her bubble is drawn").toBeGreaterThan(arrived!.t);
  const open: number[] = [];
  for (let t = begun - 120; t <= begun + 160; t += 40) {
    await showMoment(page, japan, t);
    open.push(await inside(board, mouth, MOUTH));
  }
  expect(
    Math.max(...open),
    `she speaks as it begins, before she bows: ${open.join(" ")}`,
  ).toBeGreaterThan(30);

  // And she stands as one drawn there does. The same story with her drawn on her mark and
  // no act to take her there, at the same moments: a second after she arrived, and a
  // quarter of a bob's cycle on — the same picture, bow, blossom and all. A leg that had
  // not come to rest, a bounce that went on, or a mark an act missed would each be
  // another picture.
  //
  // Looked at closely, so that where she was drawn is off the screen: what is on screen
  // is asked of where a thing is shown (`render/bounds.rs` › `intersects_viewport_shown`),
  // and by her box at rest she stood here with no legs, one arm and half a face. And
  // once the camera has landed: a picture painted while it moves is a quicker, coarser one.
  const looked = around([there], 8);
  const landed = (on: Page) => on.waitForTimeout(500);
  await lookAt(page, looked);
  await waitForCameraStable(page);
  await landed(page);
  const moments = [arrived!.t + 1000, arrived!.t + 1350, timing.drawMs + timing.holdMs];
  const walkedThere: Buffer[] = [];
  for (const t of moments) {
    await showMoment(page, japan, t);
    walkedThere.push(await pixelsOf(board, looked));
  }
  // And the same moment with the camera only just moved — a pixel over and back, so it
  // is where it was: while it moves the painter asks what is on screen for itself
  // (`wasm/paint.rs` › `paint_layer`), and is to ask it of where she is shown too.
  await page.evaluate(
    ([id, t]) => {
      const engine = window.__drawEngine as unknown as {
        panBy(dx: number, dy: number): void;
        setPlayback(frame: string, t: number): void;
      };
      engine.panBy(1, 0);
      engine.panBy(-1, 0);
      engine.setPlayback(id, t);
    },
    [japan.id, moments[0]!] as const,
  );
  await painted(page);
  const walkedMoving = await pixelsOf(board, looked);
  const group = skirt.groupIds!.at(-1);
  const drawnThere = story.elements.map((element) => {
    if ((element["groupIds"] as string[]).at(-1) !== group) return element;
    const { acts, ...rest } = element;
    return { ...(element.id === skirt.id ? rest : { ...rest, acts }), x: element.x + walked };
  });
  const other = await context.newPage();
  const reference = await openBoard(other, "world-tour-drawn-there", {
    scene: JSON.parse(JSON.stringify(drawnThere)) as SceneElement[],
  });
  await lookAt(other, looked);
  await waitForCameraStable(other);
  await landed(other);
  for (const [index, t] of moments.entries()) {
    await showMoment(other, japan, t);
    const apart = differing(walkedThere[index]!, await pixelsOf(reference, looked));
    expect(
      apart,
      `at ${t} ms she is as one drawn on her mark is: ${apart} pixels of ${walkedThere[index]!.length / 4} differ`,
    ).toBeLessThan(40);
    if (index === 0) {
      const moving = differing(walkedMoving, await pixelsOf(reference, looked));
      expect(
        moving,
        `and under a camera that has just moved, all of her is there: ${moving} pixels differ`,
      ).toBeLessThan(40);
    }
  }
  await other.close();
  await atRest(page);
});
