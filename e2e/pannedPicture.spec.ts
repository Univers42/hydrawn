import type { Page } from "@playwright/test";
import { buildScene } from "../perf/scene.ts";
import {
  focusBoard,
  openBoard,
  pickTool,
  pixelColor,
  rectangleElement,
  sceneElements,
  waitForCameraLanded,
  type Board,
  type Camera,
  type SceneElement,
} from "./board.ts";
import { expect, test } from "./fixtures.ts";
import { forceFullRedraw, pixels, settle } from "./redraw.ts";

/**
 * The kept picture follows a pan (`render/scroll.rs` › `plan_carry`): once it is too far from
 * the camera it is moved by whole pixels and only the strips that came into view are painted,
 * where the whole board used to be. And an eased move counts as one in motion
 * (`tick_camera_anim`). Three things are held: how often the board is painted whole, that
 * there is no gap where the old picture meets a strip, and that the board at rest is a full
 * redraw's to the pixel, whatever came before.
 *
 * The wheel is turned from inside the page, one event a frame, and each frame is read in the
 * task that painted it: an `await` back to the test between the two lets the motion run out.
 */

/** 65 across and 46 down: as wide for its height as the window, and all of it in sight at once. */
const COUNT = 3000;
const ACROSS = 65;
const CELL = { width: 160, height: 140 };
const GRID = (buildScene(COUNT, "small") as unknown as SceneElement[]).map((element, index) => ({
  ...element,
  x: (index % ACROSS) * CELL.width,
  y: Math.floor(index / ACROSS) * CELL.height,
}));

/** How long a camera is in motion after a step (`MOTION_MS`). */
const MOTION_MS = 140;

/** One step of a gesture: screen pixels the board moves, or a wheel step of zoom. */
type Step = { x: number; y: number; zoom?: number };

const times = (count: number, step: Step): Step[] => Array.from({ length: count }, () => step);

/** There and back, so that the board stays in sight: 14 screens' width for 2 rounds of (40, 0). */
const sweeps = (rounds: number, { x, y }: Step): Step[] =>
  Array.from({ length: rounds }, () => [
    ...times(9, { x, y }),
    ...times(18, { x: -x, y: -y }),
    ...times(9, { x, y }),
  ]).flat();

interface Engine {
  camera: Camera;
  cameraTarget: Camera;
  setPeers(peers: object[]): void;
  setTheme(theme: object): void;
  resetDebugCounters(): void;
  debugSnapshot(): {
    rendering: {
      frames: number;
      wholeRepaints: number;
      scrolls: number;
      keptLayers: number;
      dirty: boolean;
    };
  };
}

interface Pan {
  /** Whole repaints in the first frame, and in all of them: the picture at rest is not in it. */
  first: number;
  whole: number;
  /** Frames that came after the motion had run out, by no fault of the engine. */
  late: number;
  /** Frames that showed the picture moved. */
  scrolls: number;
  keptLayers: number;
}

/** Turns the wheel once a frame, and returns in the task of the last frame, before any rest. */
function pan(page: Page, steps: Step[]): Promise<Pan> {
  return page.evaluate(
    async ([steps, motionMs]) => {
      const engine = window.__drawEngine as unknown as Engine;
      const canvas = document.querySelector("canvas")!;
      const { left, top } = canvas.getBoundingClientRect();
      const counts = () => engine.debugSnapshot().rendering;
      engine.resetDebugCounters();
      const before = counts().scrolls;
      const seen = { first: 0, whole: 0, late: 0, scrolls: 0, keptLayers: 0 };
      for (const [index, { x, y, zoom }] of steps.entries()) {
        const turned = performance.now();
        canvas.dispatchEvent(
          new WheelEvent("wheel", {
            deltaX: -x,
            deltaY: zoom ?? -y,
            ctrlKey: zoom !== undefined,
            clientX: left + 700,
            clientY: top + 400,
            bubbles: true,
            cancelable: true,
          }),
        );
        await new Promise((done) => requestAnimationFrame(done));
        if (performance.now() - turned >= motionMs) seen.late += 1;
        const now = counts();
        seen.keptLayers = Math.max(seen.keptLayers, now.keptLayers);
        if (index === 0) seen.first = now.wholeRepaints;
      }
      const { wholeRepaints, scrolls } = counts();
      return { ...seen, whole: wholeRepaints, scrolls: scrolls - before };
    },
    [steps, MOTION_MS] as const,
  );
}

const rendering = (page: Page) =>
  page.evaluate(() => (window.__drawEngine as unknown as Engine).debugSnapshot().rendering);

/** Puts a place of the world in the middle of the board at a zoom, and lets it come to rest. */
async function look(board: Board, at: { x: number; y: number }, scale: number): Promise<void> {
  await board.page.evaluate(
    ([at, scale, { width, height }]) => {
      const engine = window.__drawEngine!;
      engine.zoomAt(0, 0, scale / engine.camera.scale);
      const { x, y } = engine.camera;
      engine.panBy(width / 2 - at.x * scale - x, height / 2 - at.y * scale - y);
    },
    [at, scale, board.box] as const,
  );
  // At rest for a second, so that a clock left at the last frame would be seen.
  await board.page.waitForTimeout(1_000);
  await expect.poll(async () => (await rendering(board.page)).dirty).toBe(false);
}

const MIDDLE = { x: (ACROSS * CELL.width) / 2, y: (COUNT / ACROSS / 2) * CELL.height };
/** All of `GRID` in a window of 1280 by 800, and four times nearer: seven cells in a hundred. */
const ALL = 0.11;
const NEARER = 0.44;

async function open(page: Page, more: SceneElement[] = []): Promise<Board> {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    // The gallery's small picture is put off: it is painted whenever the page is idle.
    window.requestIdleCallback = () => 0;
  });
  const board = await openBoard(page, "panned", { scene: [...GRID, ...more] });
  await focusBoard(board);
  return board;
}

/** The board as it is now at rest is the board painted whole. */
async function isExact(board: Board, what = "what is shown differs from drawing it all again") {
  await settle(board);
  const shown = await pixels(board);
  await forceFullRedraw(board);
  expect(shown === (await pixels(board)), what).toBe(true);
}

for (const dpr of [1, 2]) {
  test.describe(`at ${dpr} device pixels a pixel`, () => {
    test.use({ deviceScaleFactor: dpr });
    /** Above one, the board is painted at a lower resolution as the camera starts to move. */
    const asItStarts = dpr - 1;

    for (const [way, step] of [
      ["straight", { x: 40, y: 0 }],
      ["diagonal", { x: 36, y: -24 }],
    ] as const) {
      for (const [view, scale] of [
        ["with everything in sight", ALL],
        ["nearer, over a grid", NEARER],
      ] as const) {
        // With everything in sight the picture the pan began with holds the whole board, and
        // a board of 3,000 keeps it however far it is moved (`Reach::HEAVY`): it is never
        // carried, and where the pan ends, which is where it began, it is the exact one.
        // Above one device pixel a pixel the board at rest is another size, and is painted.
        const kept = scale === ALL;
        const atRest = kept && dpr === 1 ? 0 : 1;
        test(`a long ${way} pan ${view} paints the board whole ${asItStarts} times and ${atRest} at rest, and ends exact`, async ({
          page,
        }) => {
          const board = await open(page);
          await page.evaluate((on) => window.__drawEngine!.setGrid({ enabled: on }), scale > ALL);
          await look(board, MIDDLE, scale);

          // 144 frames over four and a half screens. At a whole repaint for each 15% of a
          // screen it was some thirty.
          const moved = await pan(page, sweeps(4, step));
          await settle(board);
          const rest = await rendering(page);
          console.log(`  ${way}, ${view}, dpr ${dpr}:`, moved, `${rest.wholeRepaints} in all`);
          // A frame the machine brought after the motion had run out is painted as one at rest
          // is, and the next starts again.
          const late = moved.late * dpr;
          expect(moved.first, "as it starts").toBe(asItStarts);
          expect(moved.whole, "on the way").toBeLessThanOrEqual(asItStarts + late);
          expect(rest.wholeRepaints - moved.whole, "the picture at rest").toBe(atRest);
          expect(moved.scrolls, "frames that moved the picture").toBeGreaterThan(100);
          expect(moved.keptLayers, "canvases while it moves").toBe(kept ? 1 : 2);
          expect(rest.keptLayers, "canvases at rest").toBe(1);
          await isExact(board);
        });
      }
    }

    test("a pan that turns back, and one with a zoom in the middle, end exact", async ({
      page,
    }) => {
      const board = await open(page);
      await look(board, MIDDLE, NEARER);
      const there = times(15, { x: 31.3, y: 17.7 });
      const back = times(9, { x: -43.1, y: -12.9 });
      await pan(page, [...there, ...back]);
      await isExact(board, "after a pan that turned back");
      for (const zoom of [-60, 60]) {
        await pan(page, [...there, { x: 0, y: 0, zoom }, ...back]);
        await isExact(board, `after a pan with a zoom ${zoom < 0 ? "in" : "out"} in it`);
      }
    });

    for (const along of ["across", "down"] as const) {
      test(`a thin line ${along} the board has no gap while the board moves along it`, async ({
        page,
      }) => {
        // Between two rows of shapes, or two columns, and in the middle of a pixel.
        const level = along === "across";
        const at = level
          ? { x: MIDDLE.x, y: 20 * CELL.height + 115.5 }
          : { x: 30 * CELL.width + 140.5, y: MIDDLE.y };
        const length = level ? ACROSS * CELL.width : 46 * CELL.height;
        const line = {
          ...rectangleElement("line", level ? 0 : at.x, level ? at.y : 0),
          type: "line",
          width: level ? length : 0,
          height: level ? 0 : length,
          strokeColor: "#ff0000",
          strokeWidth: 1,
          points: [
            [0, 0],
            [level ? length : 0, level ? 0 : length],
          ],
        } as SceneElement;
        const board = await open(page, [line]);
        await look(board, { x: at.x, y: at.y }, 1);

        // Not whole pixels, so the picture is never where a pixel is when it is shown.
        const step = level ? { x: 37.3, y: 0 } : { x: 0, y: 37.3 };
        const moved = await page.evaluate(
          async ([step, at, level]) => {
            const engine = window.__drawEngine as unknown as Engine;
            const canvas = document.querySelector("canvas")!;
            const ctx = canvas.getContext("2d")!;
            const box = canvas.getBoundingClientRect();
            const thinnest: number[] = [];
            let typical = 0;
            engine.resetDebugCounters();
            for (let frame = 0; frame < 60; frame += 1) {
              canvas.dispatchEvent(
                new WheelEvent("wheel", {
                  deltaX: -step.x,
                  deltaY: -step.y,
                  clientX: box.left + 700,
                  clientY: box.top + 400,
                  bubbles: true,
                  cancelable: true,
                }),
              );
              await new Promise((done) => requestAnimationFrame(done));
              // The ink across the line at each pixel along it: what the paper has lost of its
              // green over the seven pixels round where the line is.
              const px = canvas.width / box.width;
              const { x, y, scale } = engine.camera;
              const on = Math.round((level ? at.y * scale + y : at.x * scale + x) * px);
              const reach = 3;
              const band = [on - reach, 0, 2 * reach + 1, canvas.height] as const;
              const { data } = level
                ? ctx.getImageData(0, on - reach, canvas.width, 2 * reach + 1)
                : ctx.getImageData(...band);
              const long = level ? canvas.width : canvas.height;
              const ink = Array.from({ length: long }, (_, along) => {
                let sum = 0;
                for (let over = 0; over <= 2 * reach; over += 1) {
                  const pixel = level ? over * long + along : along * (2 * reach + 1) + over;
                  sum += 255 - data[pixel * 4 + 1]!;
                }
                return sum;
              });
              typical = [...ink].sort((a, b) => a - b)[long >> 1]!;
              thinnest.push(Math.min(...ink) / typical);
            }
            const { wholeRepaints } = engine.debugSnapshot().rendering;
            return { thinnest: Math.min(...thinnest), typical, whole: wholeRepaints };
          },
          [step, at, level] as const,
        );
        console.log(`  ${along}, dpr ${dpr}:`, moved);
        expect(moved.typical, "setup: the line is there").toBeGreaterThan(100);
        expect(moved.whole, "setup: the picture was carried").toBe(asItStarts);
        expect(moved.thinnest, "the least ink on the line, of what it has").toBeGreaterThan(0.9);
      });
    }

    test(`a stroke begun before the board has come to rest paints it whole ${dpr === 1 ? "once" : "twice"}, and ends exact`, async ({
      page,
    }) => {
      const board = await open(page);
      await look(board, MIDDLE, NEARER);
      await pickTool(page, "Draw");
      const { x, y } = board.box;
      await page.mouse.move(x + 600, y + 300);
      await settle(board);
      await page.evaluate(() => {
        window.addEventListener(
          "pointerdown",
          () => {
            const { wholeRepaints, keptLayers } = (
              window.__drawEngine as unknown as Engine
            ).debugSnapshot().rendering;
            Object.assign(window, { __pressed: { whole: wholeRepaints, keptLayers } });
          },
          { capture: true },
        );
      });
      // The press has 140 ms to come in. Tried again when the machine was slower than that.
      let begun = false;
      for (let attempt = 0; attempt < 8 && !begun; attempt += 1) {
        const way = attempt % 2 === 0 ? 1 : -1;
        const moved = await pan(page, times(14, { x: 30 * way, y: 20 * way }));
        await page.mouse.down();
        const pressed = await page.evaluate(
          () =>
            (window as unknown as { __pressed: { whole: number; keptLayers: number } }).__pressed,
        );
        // Still the carried picture, with the spare canvas of the move held beside it.
        begun = pressed.whole === moved.whole && pressed.keptLayers === 2;
        if (begun) {
          await page.mouse.move(x + 760, y + 380, { steps: 8 });
          await page.mouse.move(x + 620, y + 460, { steps: 8 });
        }
        await page.mouse.up();
        await settle(board);
        if (begun) {
          const painted = (await rendering(page)).wholeRepaints - pressed.whole;
          console.log(`  a stroke, dpr ${dpr}: ${painted} whole repaints from the press on`);
          // The picture carried here is not one to paint on top of, so the board is painted
          // for the stroke. Above one pixel a pixel it was painted at a lower resolution while
          // it moved, and is painted again at its own when the motion runs out.
          expect(painted, "whole repaints from the press on").toBe(dpr);
        }
      }
      expect(begun, "setup: a press came in before the rest").toBe(true);
      const strokes = (await sceneElements(page)).filter(({ type }) => type === "freedraw");
      expect(strokes.length, "setup: a stroke was drawn").toBeGreaterThan(0);
      await isExact(board);
    });
  });
}

/** A solid red box in the middle of the board, over all else. */
const BOX = {
  ...rectangleElement("mark", MIDDLE.x - 400, MIDDLE.y - 300),
  width: 800,
  height: 600,
  strokeColor: "transparent",
  backgroundColor: "#ff0000",
} as SceneElement;
const BLUE = { ...BOX, backgroundColor: "#0000ff", version: 2, versionNonce: 5 };

for (const dpr of [1, 2]) {
  test.describe(`something else changes on the way, at ${dpr} device pixels a pixel`, () => {
    test.use({ deviceScaleFactor: dpr });
    for (const { what, change, box, paper } of [
      {
        what: "a peer's edit",
        change: (json: string) => window.__drawEngine!.applyRemotePatch(json),
        box: [0, 0, 255],
        paper: [255, 255, 255],
      },
      {
        what: "a peer's gesture",
        change: (json: string) => {
          const { elements } = JSON.parse(json) as { elements: SceneElement[] };
          const peer = { id: "p", name: "Ada", color: "#00aa00", holds: ["mark"] };
          (window.__drawEngine as unknown as Engine).setPeers([{ ...peer, preview: elements }]);
        },
        box: [0, 0, 255],
        paper: [255, 255, 255],
      },
      {
        what: "the theme",
        change: () =>
          (window.__drawEngine as unknown as Engine).setTheme({
            background: "#ffeedd",
            grid: "#eeeeee",
            accent: "#6965db",
          }),
        box: [255, 0, 0],
        paper: [255, 238, 221],
      },
      {
        what: "the size of the window",
        change: () => {
          document.querySelector("canvas")!.parentElement!.style.width = "1000px";
        },
        box: [255, 0, 0],
        paper: [255, 255, 255],
      },
    ]) {
      test(`${what} is shown at once, and the board ends exact`, async ({ page }) => {
        const board = await open(page, [BOX]);
        await look(board, MIDDLE, NEARER);
        const width = await page.evaluate(() => document.querySelector("canvas")!.clientWidth);
        await pan(page, times(12, { x: 30, y: 20 }));
        await page.evaluate(
          change,
          JSON.stringify({ type: "osidraw", version: 1, elements: [BLUE] }),
        );
        // The last frame is read where it is painted, in the middle of the box and off the
        // shapes: left of the box, where the board still is when the window is narrower.
        await pan(page, times(2, { x: -6, y: -4 }));
        const at = await page.evaluate((middle) => {
          const { x, y, scale } = window.__drawEngine!.camera;
          return { x: middle.x * scale + x, y: middle.y * scale + y };
        }, MIDDLE);
        expect(await pixelColor(page, at.x, at.y), "the box").toEqual(box);
        const off = { x: at.x - 410 * NEARER - 70, y: at.y };
        const gap = await page.evaluate(
          ([{ x, y }, [r, g, b]]) => {
            // Somewhere in a cell's worth round `off` there is bare paper.
            const canvas = document.querySelector("canvas")!;
            const px = canvas.width / canvas.clientWidth;
            const { data } = canvas
              .getContext("2d")!
              .getImageData(Math.round(x * px), Math.round(y * px), 70, 70);
            let bare = 0;
            for (let at = 0; at < data.length; at += 4)
              if (data[at] === r && data[at + 1] === g && data[at + 2] === b) bare += 1;
            return bare;
          },
          [off, paper as [number, number, number]] as const,
        );
        expect(gap, "paper of its colour beside the box").toBeGreaterThan(200);
        if (what === "the size of the window") {
          const now = await page.evaluate(() => document.querySelector("canvas")!.clientWidth);
          expect(now, "setup: the board is narrower").toBeLessThan(width);
        }
        await pan(page, times(12, { x: -30, y: 20 }));
        await isExact(board);
      });
    }
  });
}

/** 380 shapes and two scenes with names: light, so that an ease has all its frames anywhere. */
const SCENES: SceneElement[] = [
  ...GRID.filter((_, index) => index % ACROSS < 20 && index < 19 * ACROSS),
  ...["Hall", "Attic"].map(
    (name, index) =>
      ({
        ...rectangleElement(name, index * 1600 - 20, -20),
        type: "frame",
        width: 1560,
        height: 2600,
        name,
      }) as SceneElement,
  ),
];

/**
 * Zoom to fit, asked for in the task in which the engine last heard the time, as with a hand
 * that has just moved. An ease starts at the clock the engine last heard, and asked for after
 * a rest it is over at its first frame: it jumps, and there is nothing to count.
 */
async function fitOnTheMove(page: Page): Promise<void> {
  await page.evaluate(() => {
    const engine = window.__drawEngine as unknown as Engine & {
      panBy(dx: number, dy: number): void;
      zoomToFit(): void;
    };
    engine.panBy(0, 0);
    engine.zoomToFit();
  });
}

for (const dpr of [1, 2]) {
  test.describe(`an eased move, at ${dpr} device pixels a pixel`, () => {
    test.use({ deviceScaleFactor: dpr });

    test("zoom to fit paints the board whole a few times, not at each frame, and lands exact", async ({
      page,
    }) => {
      const board = await openBoard(page, "eased", { scene: SCENES });
      await focusBoard(board);
      await look(board, { x: 1600, y: 1300 }, 1);
      await page.evaluate(() => (window.__drawEngine as unknown as Engine).resetDebugCounters());
      const before = await rendering(page);
      await fitOnTheMove(page);
      const { scale } = await waitForCameraLanded(page);
      await settle(board);
      const after = await rendering(page);
      const frames = after.frames - before.frames;
      console.log(
        `  fit, dpr ${dpr}: to ${scale.toFixed(3)}, ${after.wholeRepaints} of ${frames} frames whole`,
      );
      expect(scale, "setup: a long way out").toBeLessThan(0.4);
      // A step past a quarter in scale is painted, and where it lands; before, all were.
      expect(after.wholeRepaints).toBeLessThanOrEqual(7);
      expect(after.wholeRepaints).toBeLessThan(frames);
      await isExact(board);
    });

    test("a wheel turned on the way moves the board from where it was last seen", async ({
      page,
    }) => {
      const board = await openBoard(page, "eased", { scene: SCENES });
      await focusBoard(board);
      await look(board, { x: 1600, y: 1300 }, 1);
      await page.evaluate(() => {
        // From the third frame that the camera moves in, in the task that painted it.
        const engine = window.__drawEngine as unknown as Engine;
        const canvas = document.querySelector("canvas")!;
        let last = engine.camera.scale;
        let moves = 0;
        const turn = new Promise<object>((done) => {
          const watch = () => {
            const { x: atX, y: atY, scale: atScale } = engine.camera;
            const seen = { x: atX, y: atY, scale: atScale };
            if (seen.scale !== last) moves += 1;
            last = seen.scale;
            if (moves < 3) return void requestAnimationFrame(watch);
            const { x, y, scale } = engine.cameraTarget;
            canvas.dispatchEvent(
              new WheelEvent("wheel", {
                deltaX: -40,
                deltaY: 30,
                clientX: 700,
                clientY: 400,
                bubbles: true,
                cancelable: true,
              }),
            );
            done({ seen, target: { x, y, scale } });
          };
          requestAnimationFrame(watch);
        });
        Object.assign(window, { __turned: turn });
      });
      await fitOnTheMove(page);
      const { seen, target } = await page.evaluate(
        () =>
          (window as unknown as { __turned: Promise<{ seen: Camera; target: Camera }> }).__turned,
      );
      expect(target.scale, "setup: still on its way").not.toBe(seen.scale);
      await settle(board);
      const now = await page.evaluate(() => {
        const { x, y, scale } = window.__drawEngine!.camera;
        return { x, y, scale };
      });
      expect(now).toEqual({ x: seen.x + 40, y: seen.y - 30, scale: seen.scale });
      await isExact(board);
    });
  });
}
