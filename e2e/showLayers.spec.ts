import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { openBoard, rectangleElement, waitForCameraStable, type SceneElement } from "./board.ts";
import { openBoard as openStory, sceneElements } from "./stories/helpers.ts";
import { worldTour } from "./stories/worldTour/story.ts";

/**
 * What a show is painted from, checked in pixels (`docs/reference/rendering.md` › "While a
 * show is on").
 *
 * While a scene is played — and while an act is looked at — the painter keeps a picture of
 * everything under the first thing that moves and another of everything over the last, and
 * paints the span between them at every moment. It is what makes one thing bobbing cost
 * one thing (`motionBudget.spec.ts`), and it is exactly the kind of speed-up that goes
 * wrong silently: a still thing painted under the mover it is over, a kept picture of a
 * scene that has since been drawn, a second canvas never let go.
 *
 * So the pictures are compared with the ones a **full repaint** gives. The full repaint is
 * the same board with one invisible mover under everything and one over everything: the
 * span is then the whole stack, and every element is painted in order onto the board at
 * every moment, which is the definition. `liveLayers.spec.ts` does the same for a gesture.
 *
 * The comparison has a tolerance, and it is small: no pixel may differ by more than
 * `TOLERANCE` levels of 255 in any channel, and no more than one in a hundred may differ
 * at all. Not none, because the layer over what moves is painted on nothing and laid over
 * the board, where a full repaint paints each thing onto what is under it — and a canvas
 * stores colour multiplied by its alpha in eight bits, so a translucent thing or the soft
 * edge of a line comes out a level or two away. Measured on this board, in the Playwright
 * image on an arm64 machine: about 600 pixels of 345,600 differ, by 1, and one or two of
 * them by 2. The bound is 8 and not 2 because that figure is the rasteriser's, which is
 * another one on another processor; a thing stacked wrong is nowhere near either — the
 * colours here are 30 levels apart at the least, over thousands of pixels (painted with a
 * gesture's two layers instead, 5,472 pixels of one moment of this board are past the
 * bound, the worst by 225 levels).
 *
 * That board is shapes. The last test holds the same bound on what is shipped: the world
 * tour, four hundred thin freehand strokes crossing each other, at three moments of every
 * scene. Measured there, same image and machine: no pixel of 1,024,000 more than 2 levels
 * from a full repaint at any of 83 moments (twelve a scene), and none differing at all at
 * 70 of them.
 */

type Box = { x: number; y: number; width: number; height: number };

/** The most any channel of any pixel may differ from a full repaint, of 255. */
const TOLERANCE = 8;
/** The most pixels that may differ at all, as a share of the picture. */
const MAY_DIFFER = 0.01;

const SCENE: Box = { x: 450, y: 180, width: 700, height: 460 };
/** What is compared: the scene and a margin round it. */
const REGION: Box = { x: 440, y: 170, width: 720, height: 480 };
const PALETTE = ["#a5d8ff", "#ffc9c9", "#b2f2bb", "#ffec99", "#d0bfff", "#99e9f2"];
/** One motion a mover, so the eight of them are in eight different places at a moment. */
const MOTIONS = ["bob", "sway", "swing", "pulse", "spin", "dance", "flap", "drift"];
/** Still, mover, still, mover … still: nine still things with eight movers between them. */
const STACK = 17;
/** The span the kept board paints at a moment: from the first mover to the last. */
const SPAN = STACK - 2;
/** Where the box drawn in last is, and its colour: an orange nothing else on the board has. */
const LATE: Box = { x: 900, y: 470, width: 200, height: 110 };
const LATE_COLOUR = [255, 216, 168] as const;

interface Engine {
  setPlayback(frame: string, t: number): void;
  clearPlayback(): void;
  loadScene(json: string): boolean;
  panBy(dx: number, dy: number): void;
  select(ids: string[]): void;
  previewAct(index: number | null, draft?: Record<string, unknown>): void;
}

const frame = (): SceneElement =>
  ({
    ...rectangleElement("scene", SCENE.x, SCENE.y),
    ...SCENE,
    type: "frame",
    name: "scene",
    pathStep: 0,
  }) as SceneElement;

/**
 * Thing `index` of the stack, bottom first: every other one moves. They lie across each
 * other — each over the two or three before it — in three shapes, some sketched and
 * hatched, some see-through, so that an order painted wrong is a picture painted wrong.
 */
function thing(index: number): SceneElement {
  const mover = index % 2 === 1;
  return {
    ...rectangleElement(
      mover ? `mover-${index}` : `still-${index}`,
      470 + index * 32,
      230 + [0, 72, 144, 72][index % 4]!,
    ),
    type: ["rectangle", "ellipse", "diamond"][index % 3]!,
    width: 150,
    height: 120,
    backgroundColor: PALETTE[index % PALETTE.length]!,
    fillStyle: index % 5 === 2 ? "hachure" : "solid",
    roughness: index % 5 === 2 || index % 5 === 3 ? 1 : 0,
    opacity: index % 6 === 4 ? 60 : 100,
    seed: 100 + index,
    frameId: "scene",
    enter: { kind: "none" },
    ...(mover ? { motion: [{ kind: MOTIONS[(index - 1) / 2]!, amount: "big" }] } : {}),
  } as unknown as SceneElement;
}

/** Over everything, and the one thing that is drawn in: it has not begun at the start. */
const late = (): SceneElement =>
  ({
    ...rectangleElement("late", LATE.x, LATE.y),
    width: LATE.width,
    height: LATE.height,
    backgroundColor: "#ffd8a8",
    fillStyle: "solid",
    frameId: "scene",
  }) as SceneElement;

/** A mover nobody can see: what makes the span reach as far as it is put. */
const unseen = (id: string): SceneElement =>
  ({
    ...rectangleElement(id, 460, 190),
    width: 2,
    height: 2,
    opacity: 0,
    frameId: "scene",
    enter: { kind: "none" },
    motion: [{ kind: "bob" }],
  }) as SceneElement;

const stack = () => Array.from({ length: STACK }, (_, index) => thing(index));
/** The board as it is: two kept layers and the span between them. */
const keptBoard = () => [frame(), ...stack(), late()];
/** The same picture painted whole at every moment: the span is all of it. */
const wholeBoard = () => [frame(), unseen("under"), ...stack(), late(), unseen("over")];

/** Two frames, so the picture asked for is the one read. */
const painted = (page: Page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );

const engine = <Method extends keyof Engine>(
  page: Page,
  method: Method,
  ...args: Parameters<Engine[Method]>
) =>
  page.evaluate(
    ([name, rest]) =>
      (window.__drawEngine as unknown as Record<string, (...all: unknown[]) => unknown>)[name]!(
        ...rest,
      ),
    [method, args] as [string, unknown[]],
  );

async function load(page: Page, scene: SceneElement[]) {
  await engine(page, "clearPlayback");
  await engine(
    page,
    "loadScene",
    JSON.stringify({ type: "osidraw", version: 1, source: "e2e", elements: scene }),
  );
  await painted(page);
}

interface Counts {
  frames: number;
  /** Elements the last frame painted. */
  painted: number;
  /** Board-sized canvases the painter holds: one, or two with a layer over what is live. */
  layers: number;
  /** Frames that painted a kept layer, and frames that kept what they had. */
  redraws: number;
  reuses: number;
  /** How much of the last box's place is its colour, 0 to 1. */
  late: number;
}

/** Keeps the picture on the page under `name`, and says what painting it took. */
async function capture(page: Page, name: string): Promise<Counts> {
  await painted(page);
  return page.evaluate(
    ({ name, region, late, colour }) => {
      const canvas = document.querySelector("canvas")!;
      const ratio = canvas.width / canvas.getBoundingClientRect().width;
      const context = canvas.getContext("2d")!;
      const grab = (box: typeof region) =>
        context.getImageData(box.x * ratio, box.y * ratio, box.width * ratio, box.height * ratio);
      const store = ((
        window as unknown as { __pictures?: Record<string, ImageData> }
      ).__pictures ??= {});
      store[name] = grab(region);
      // Well inside the box, clear of its line.
      const inside = grab({
        x: late.x + 10,
        y: late.y + 10,
        width: late.width - 20,
        height: late.height - 20,
      }).data;
      let found = 0;
      for (let at = 0; at < inside.length; at += 4) {
        if (colour.every((want, channel) => Math.abs(inside[at + channel]! - want) <= 6))
          found += 1;
      }
      const rendering = window.__drawEngine!.debugSnapshot().rendering as unknown as Record<
        string,
        number
      >;
      return {
        frames: rendering.frames!,
        painted: rendering.elementsPainted!,
        layers: rendering.keptLayers!,
        redraws: rendering.redraws!,
        reuses: rendering.reuses!,
        late: found / (inside.length / 4),
      };
    },
    { name, region: REGION, late: LATE, colour: [...LATE_COLOUR] },
  );
}

/** Two kept pictures against each other: how many pixels differ, and by how much at most. */
const compare = (page: Page, one: string, other: string) =>
  page.evaluate(
    ([a, b, tolerance]) => {
      const store = (window as unknown as { __pictures: Record<string, ImageData> }).__pictures;
      const [p, q] = [store[a]!.data, store[b]!.data];
      let differing = 0;
      let over = 0;
      let worst = 0;
      for (let at = 0; at < p.length; at += 4) {
        const d = Math.max(
          Math.abs(p[at]! - q[at]!),
          Math.abs(p[at + 1]! - q[at + 1]!),
          Math.abs(p[at + 2]! - q[at + 2]!),
          Math.abs(p[at + 3]! - q[at + 3]!),
        );
        if (d > 0) differing += 1;
        if (d > tolerance) over += 1;
        worst = Math.max(worst, d);
      }
      return { pixels: p.length / 4, differing, over, worst };
    },
    [one, other, TOLERANCE] as const,
  );

test("movers and still things alternating eight times through the stack are painted from two kept layers exactly as a full repaint stacks them: at each moment, held, sought back and on, under a moved camera, in a resized window, and when the show is over", async ({
  page,
}) => {
  test.setTimeout(120_000);
  // The camera lands at once: a pan below is one step, then the 140 ms it counts as moving.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openBoard(page, "show-layers", { scene: keptBoard() });
  const drawMs = await page.evaluate(() => window.__drawEngine!.scenePlan()[0]!.drawMs);
  expect(drawMs, "the last box takes time to draw").toBeGreaterThan(100);
  // Long after it has arrived, with every mover well into its motion.
  const there = drawMs + 3000;
  const show = (t: number) => engine(page, "setPlayback", "scene", t);
  /** Longer than the camera counts as moving after a step. */
  const landed = () => page.waitForTimeout(500);

  const steps: [string, () => Promise<unknown>][] = [
    ["at rest", async () => {}],
    ["all there", () => show(there)],
    ["a moment on", () => show(there + 400)],
    ["the same moment, held", () => show(there + 400)],
    ["sought back to the start", () => show(0)],
    ["sought on to the end", () => show(there + 800)],
    ["the last box half drawn", () => show(drawMs / 2)],
    ["all there again", () => show(there + 1200)],
    [
      "the camera moving",
      async () => {
        await engine(page, "panBy", -60, -40);
        await show(there + 1600);
      },
    ],
    [
      "the camera landed",
      async () => {
        await landed();
        await show(there + 2000);
      },
    ],
    [
      "the camera back",
      async () => {
        await engine(page, "panBy", 60, 40);
        await landed();
        await show(there + 2400);
      },
    ],
    [
      "a smaller window",
      async () => {
        await page.setViewportSize({ width: 1180, height: 760 });
        await landed();
        await show(there + 2800);
      },
    ],
    [
      "the window back",
      async () => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await landed();
        await show(there + 3200);
      },
    ],
    ["the show over", () => engine(page, "clearPlayback")],
  ];

  const counts: Record<string, Record<string, Counts>> = { kept: {}, whole: {} };
  for (const [board, scene] of [
    ["kept", keptBoard()],
    ["whole", wholeBoard()],
  ] as const) {
    await load(page, scene);
    await landed();
    for (const [step, act] of steps) {
      await act();
      counts[board]![step] = await capture(page, `${board}: ${step}`);
    }
  }
  const { kept, whole } = counts as { kept: Record<string, Counts>; whole: Record<string, Counts> };

  // The proof. Every picture of the kept board is the full repaint's, within the tolerance.
  for (const [step] of steps) {
    const { pixels, differing, over, worst } = await compare(
      page,
      `kept: ${step}`,
      `whole: ${step}`,
    );
    expect(
      over,
      `${step}: pixels more than ${TOLERANCE} levels from a full repaint (the worst is ${worst})`,
    ).toBe(0);
    expect(
      differing / pixels,
      `${step}: the share of pixels that differ at all`,
    ).toBeLessThanOrEqual(MAY_DIFFER);
  }
  // Not because nothing moves: a moment on is another picture, of things all over the board.
  const moved = await compare(page, "kept: all there", "kept: a moment on");
  expect(moved.over, "the movers are somewhere else a moment on").toBeGreaterThan(2000);

  // And it is two kept layers that were compared with a full repaint, not two full repaints.
  // The whole board paints everything at a moment — the stack, the last box and the two
  // nobody sees — onto the one canvas it has.
  expect(whole["a moment on"]!.painted, "the full repaint paints all of it").toBe(STACK + 3);
  expect(whole["a moment on"]!.layers).toBe(1);
  // The kept board paints the span, between the two layers it holds.
  expect(kept["all there"]!.layers, "a layer under the first mover, one over the last").toBe(2);
  expect(kept["a moment on"]!.painted, "a moment paints from the first mover to the last").toBe(
    SPAN,
  );
  expect(kept["a moment on"]!.redraws - kept["all there"]!.redraws, "and neither kept layer").toBe(
    0,
  );
  expect(kept["a moment on"]!.reuses - kept["all there"]!.reuses).toBe(1);

  // Held: the same moment asked for again is not painted again.
  expect(kept["the same moment, held"]!.frames).toBe(kept["a moment on"]!.frames);

  // A seek. The last box is over everything, in the layer over the movers, and stands
  // still once it is there — so going back to before it began, and on to after it arrived,
  // moves nothing that is live. The kept layer has to go all the same.
  expect(kept["all there"]!.late, "there: the last box").toBeGreaterThan(0.99);
  expect(kept["sought back to the start"]!.late, "before it began: paper").toBe(0);
  expect(kept["sought on to the end"]!.late, "after it arrived: there again").toBeGreaterThan(0.99);
  const half = kept["the last box half drawn"]!.late;
  expect(half, "half drawn: its line, and no colour yet or some").toBeLessThan(0.99);

  // The camera. While it moves the board is painted whole, as a pan paints it, with nothing
  // kept in the second canvas: it is held for a pan to carry the picture through. Once the
  // camera has landed there are two kept layers again.
  expect(kept["the camera moving"]!.painted, "moving: all of it").toBe(STACK + 1);
  expect(kept["the camera moving"]!.layers, "moving: the second canvas is held").toBe(2);
  expect(kept["the camera landed"]!.layers, "landed: two again").toBe(2);
  expect(kept["the camera landed"]!.painted).toBe(SPAN);
  expect(kept["the window back"]!.layers).toBe(2);
  expect(kept["the window back"]!.painted).toBe(SPAN);

  // The end. Nothing is live: the board is one picture, exactly the one it was before the
  // show, and the canvas over the movers has been let go.
  expect(kept["the show over"]!.layers, "the second canvas is let go").toBe(1);
  const back = await compare(page, "kept: at rest", "kept: the show over");
  expect(back.differing, "at rest again, pixel for pixel").toBe(0);
});

test("an act looked at is its pose painted over kept layers, under what is over it, and put back exactly", async ({
  page,
}) => {
  // An arm lying to the right of its shoulder at (600, 420), raised a quarter turn by its
  // act: it then stands across a box that is under it in the stack and one that is over it.
  const yellow = [255, 236, 153] as const;
  const green = [178, 242, 187] as const;
  const box = (id: string, at: Box, colour: string, more: Record<string, unknown> = {}) =>
    ({
      ...rectangleElement(id, at.x, at.y),
      width: at.width,
      height: at.height,
      backgroundColor: colour,
      fillStyle: "solid",
      frameId: "scene",
      enter: { kind: "none" },
      ...more,
    }) as unknown as SceneElement;
  await openBoard(page, "show-layers-pose", {
    scene: [
      frame(),
      box("under", { x: 560, y: 320, width: 80, height: 50 }, "#a5d8ff"),
      box("arm", { x: 600, y: 400, width: 200, height: 40 }, "#ffec99", {
        joint: { x: 0, y: 20 },
        acts: [{ at: 0, over: 0, turn: -90 }],
      }),
      box("over", { x: 560, y: 250, width: 80, height: 50 }, "#b2f2bb"),
    ],
  });
  // Where the raised arm crosses each box, well inside both.
  const acrossUnder: Box = { x: 588, y: 328, width: 24, height: 34 };
  const acrossOver: Box = { x: 588, y: 258, width: 24, height: 34 };

  const seen = async (region: Box, colour: readonly [number, number, number]) => {
    await painted(page);
    return page.evaluate(
      ({ region, colour }) => {
        const canvas = document.querySelector("canvas")!;
        const ratio = canvas.width / canvas.getBoundingClientRect().width;
        const { data } = canvas
          .getContext("2d")!
          .getImageData(
            region.x * ratio,
            region.y * ratio,
            region.width * ratio,
            region.height * ratio,
          );
        let found = 0;
        for (let at = 0; at < data.length; at += 4) {
          if (colour.every((want, channel) => Math.abs(data[at + channel]! - want) <= 6))
            found += 1;
        }
        return found / (data.length / 4);
      },
      { region, colour: [...colour] as [number, number, number] },
    );
  };

  await engine(page, "select", ["arm"]);
  const atRest = await capture(page, "at rest");
  expect(await seen(acrossUnder, yellow), "at rest the arm is not up").toBe(0);
  expect(atRest.layers).toBe(1);

  await engine(page, "previewAct", 0);
  const posed = await capture(page, "posed");
  expect(await seen(acrossUnder, yellow), "raised: the arm is over the box under it").toBe(1);
  expect(await seen(acrossOver, green), "and under the box over it").toBe(1);
  expect(posed.layers, "a layer under the arm and one over it").toBe(2);

  // A value of the act tried, as a slider does at every step: the arm and nothing else.
  await engine(page, "previewAct", 0, { turn: -60 });
  const tried = await capture(page, "tried");
  expect(tried.frames - posed.frames, "one frame").toBe(1);
  expect(tried.painted, "the arm is painted, and neither box").toBe(1);
  expect(tried.redraws - posed.redraws, "nor either kept layer").toBe(0);
  expect((await compare(page, "posed", "tried")).over, "and it is another pose").toBeGreaterThan(
    500,
  );

  await engine(page, "previewAct", null);
  const after = await capture(page, "put back");
  expect((await compare(page, "at rest", "put back")).differing, "put back exactly").toBe(0);
  expect(after.layers, "and the second canvas is let go").toBe(1);
});

test("the story's thin freehand lines are painted from kept layers as a full repaint paints them, part drawn and held, in every scene", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openStory(page, "show-layers-story", {
    scene: worldTour().elements as unknown as SceneElement[],
  });
  const loaded = await sceneElements(page);
  const scenes = loaded.filter((element) => element.type === "frame");
  expect(scenes.length, "the story's seven scenes").toBe(7);
  const plan = await page.evaluate(() => window.__drawEngine!.scenePlan());
  /** The camera on a scene, as presenting puts it: the frame fitted to the canvas. */
  const lookAt = (scene: SceneElement) =>
    page.evaluate(({ x, y, width, height }) => {
      const engine = window.__drawEngine as unknown as {
        camera: { x: number; y: number; scale: number };
        panBy(dx: number, dy: number): void;
        zoomAt(sx: number, sy: number, factor: number): void;
      };
      const canvas = document.querySelector("canvas")!.getBoundingClientRect();
      const scale = Math.min(canvas.width / width, canvas.height / height) * 0.96;
      engine.panBy(
        canvas.width / 2 - (x + width / 2) * scale - engine.camera.x,
        canvas.height / 2 - (y + height / 2) * scale - engine.camera.y,
      );
      engine.zoomAt(engine.camera.x, engine.camera.y, scale / engine.camera.scale);
    }, scene);
  /** The whole canvas, kept on the page under `name`, and what painting it took. */
  const grab = (name: string) =>
    page.evaluate((name) => {
      const canvas = document.querySelector("canvas")!;
      const store = ((
        window as unknown as { __pictures?: Record<string, ImageData> }
      ).__pictures ??= {});
      store[name] = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
      const rendering = window.__drawEngine!.debugSnapshot().rendering as unknown as Record<
        string,
        number
      >;
      return { painted: rendering.elementsPainted!, layers: rendering.keptLayers! };
    }, name);
  /** A mover nobody can see, in `scene`: under everything, or over it. */
  const hidden = (id: string, scene: SceneElement): SceneElement =>
    ({
      ...rectangleElement(id, scene.x + 4, scene.y + 4),
      width: 2,
      height: 2,
      opacity: 0,
      frameId: scene.id,
      enter: { kind: "none" },
      motion: [{ kind: "bob" }],
    }) as SceneElement;

  let twoLayers = 0;
  let worstOfAll = 0;
  for (const scene of scenes) {
    const timing = plan.find((one) => one.frameId === scene.id)!;
    // A third and two thirds drawn, and held to the end of its hold.
    const moments = [
      Math.round(timing.drawMs * 0.3),
      Math.round(timing.drawMs * 0.7),
      timing.drawMs + timing.holdMs,
    ];
    const boards = [
      ["kept", loaded],
      ["whole", [hidden("zz-under", scene), ...loaded, hidden("zz-over", scene)]],
    ] as const;
    const took: Record<string, { painted: number; layers: number }> = {};
    for (const [board, elements] of boards) {
      await load(page, elements as SceneElement[]);
      await lookAt(scene);
      await waitForCameraStable(page);
      await page.waitForTimeout(400);
      for (const moment of moments) {
        // The show's clock is said, and the same for both boards: every loop is where
        // it is in the other.
        await page.evaluate(
          ([id, t]) =>
            (
              window.__drawEngine as unknown as {
                setPlayback(frame: string, t: number, show: number): void;
              }
            ).setPlayback(id as string, t as number, 20_000 + (t as number)),
          [scene.id, moment] as const,
        );
        await painted(page);
        await painted(page);
        took[`${board}: ${moment}`] = await grab(`${board}: ${moment}`);
      }
    }
    for (const moment of moments) {
      const { pixels, differing, over, worst } = await compare(
        page,
        `kept: ${moment}`,
        `whole: ${moment}`,
      );
      expect(
        over,
        `${scene.name} at ${moment} ms: pixels more than ${TOLERANCE} levels from a full repaint (the worst is ${worst})`,
      ).toBe(0);
      expect(
        differing / pixels,
        `${scene.name} at ${moment} ms: the share that differ`,
      ).toBeLessThan(MAY_DIFFER);
      worstOfAll = Math.max(worstOfAll, worst);
      // The full repaint is one: everything of the moment onto the one canvas.
      expect(took[`whole: ${moment}`]!.layers, `${scene.name}: whole is one canvas`).toBe(1);
      if (took[`kept: ${moment}`]!.layers === 2) twoLayers += 1;
    }
    await page.evaluate(() => {
      (window as unknown as { __pictures: Record<string, ImageData> }).__pictures = {};
    });
  }
  // And it was kept layers that were compared with it: most moments of a story hold a
  // layer over what moves as well as one under it.
  expect(twoLayers, "moments painted from two kept layers").toBeGreaterThanOrEqual(6);
  // What this run measured, for whoever reads the log: the bound above is the spec's own.
  test.info().annotations.push({ type: "worst level of 255", description: String(worstOfAll) });
  expect(worstOfAll, "the worst pixel of all 21 moments").toBeLessThanOrEqual(TOLERANCE);
});
