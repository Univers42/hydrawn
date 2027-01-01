import { expect, test } from "./fixtures.ts";
import {
  chromaInk,
  clickElement,
  focusBoard,
  openBoard,
  pickTool,
  pixelColor,
  rectangleElement,
  regionInk,
  sceneElements,
  wheelAt,
  type Board,
  type SceneElement,
} from "./board.ts";

/**
 * The static layer, checked in pixels.
 *
 * The painter keeps the static scene in an offscreen canvas and, when only the camera has
 * moved by a whole number of device pixels, blits it shifted and redraws just the strip
 * that came into view. That is worth roughly an order of magnitude on a pan — and it is
 * the kind of optimisation that goes wrong *silently*, leaving pixels on the board from a
 * frame that is no longer true.
 *
 * `ci_scroll.rs` proves the decision is right in the abstract: what invalidates a layer,
 * which strips a shift exposes, which elements touch them. What it cannot check is the
 * thing that matters here — that a scrolled frame and a freshly drawn one are the same
 * picture. That needs a real canvas, so it is checked here, exactly:
 *
 *   pan (scroll path) -> read the canvas -> force a full redraw -> read it again
 *
 * The two must be identical. Not similar, identical: a scroll by whole device pixels is
 * an exact copy, so anything else is a bug rather than a rounding difference.
 *
 * While the camera is still moving the painter shows the last picture moved, with only
 * the edges it uncovers painted — an approximation by design, replaced by a full redraw
 * on the first frame after the motion stops. So the exact comparison is made once the
 * camera has settled, which is the picture that stays on screen; what a frame in motion
 * must get right is checked on its own below.
 */

/** The canvas as a data URL — an exact readout of every pixel. */
function pixels(board: Board): Promise<string> {
  return board.page.evaluate(() => {
    const canvas = document.querySelector("canvas");
    if (!canvas) throw new Error("no canvas");
    return canvas.toDataURL();
  });
}

/**
 * Makes the next frame a full redraw without changing the picture.
 *
 * Toggling the grid twice lands back where it started, and each toggle changes the layer
 * key — so the frame that follows is drawn from scratch with exactly the content the
 * scrolled one should have had.
 */
async function forceFullRedraw(board: Board): Promise<void> {
  await board.page.evaluate(async () => {
    const engine = window.__drawEngine!;
    const was = engine.getGrid().enabled;
    engine.setGrid({ enabled: !was });
    await new Promise((done) => requestAnimationFrame(done));
    engine.setGrid({ enabled: was });
    await new Promise((done) => requestAnimationFrame(done));
  });
  await board.page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
}

/** The 140ms motion tail in `MOTION_MS`, plus room for the frame that follows it. */
const PAST_THE_MOTION_TAIL = 400;

/** Waits until the camera has stopped and the frame after it has been painted. */
async function settle(board: Board): Promise<void> {
  await board.page.waitForTimeout(PAST_THE_MOTION_TAIL);
  await board.page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
}

/** Some shapes with pattern fills, which is where the redraw cost and the risk both are. */
async function drawBoard(board: Board): Promise<void> {
  const { page } = board;
  for (const [i, kind] of ["Rectangle", "Ellipse", "Diamond"].entries()) {
    await pickTool(page, kind);
    await page.mouse.move(board.box.x + 470 + i * 200, board.box.y + 200 + i * 60);
    await page.mouse.down();
    await page.mouse.move(board.box.x + 640 + i * 200, board.box.y + 380 + i * 60, { steps: 5 });
    await page.mouse.up();
  }
}

test.describe("the static layer", () => {
  for (const [name, dx, dy] of [
    ["right and down", 20, 30],
    ["left and up", -24, -18],
    ["straight down", 0, 40],
    ["straight across", 35, 0],
  ] as const) {
    test(`a pan ${name} looks the same as a full redraw`, async ({ page }) => {
      const board = await openBoard(page);
      await drawBoard(board);
      await focusBoard(board);

      await page.mouse.move(board.box.x + 700, board.box.y + 400);
      // Negated, because a wheel delta moves the content the other way — so this pans the
      // camera by exactly (dx, dy).
      await page.mouse.wheel(-dx, -dy);
      await settle(board);
      const scrolled = await pixels(board);

      await forceFullRedraw(board);
      const redrawn = await pixels(board);

      expect(scrolled, "a scrolled frame differs from a freshly drawn one").toBe(redrawn);
    });
  }

  test("a long run of pans does not drift", async ({ page }) => {
    // Each scroll builds on the last, so an error of one pixel per frame would be
    // invisible once and obvious after thirty. This is the assertion that catches a
    // rounding mistake that only compounds.
    const board = await openBoard(page);
    await drawBoard(board);
    await focusBoard(board);

    await page.mouse.move(board.box.x + 700, board.box.y + 400);
    for (let i = 0; i < 30; i += 1) {
      await page.mouse.wheel(-13, -7);
    }
    await settle(board);
    const scrolled = await pixels(board);

    await forceFullRedraw(board);
    expect(scrolled).toBe(await pixels(board));
  });

  test("zooming and panning together still matches", async ({ page }) => {
    // A zoom invalidates the layer outright, so this checks the handover: the frame after
    // a zoom must be drawn fresh, and the pans after it must scroll from *that*.
    const board = await openBoard(page);
    await drawBoard(board);
    await focusBoard(board);

    await page.mouse.move(board.box.x + 700, board.box.y + 400);
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, -100);
    await page.keyboard.up("Control");
    for (let i = 0; i < 5; i += 1) {
      await page.mouse.wheel(-11, -9);
    }
    await settle(board);
    const scrolled = await pixels(board);

    await forceFullRedraw(board);
    expect(scrolled).toBe(await pixels(board));
  });

  test("the edge a pan uncovers is drawn while it is still moving", async ({ page }) => {
    // The moved picture does not reach the edge the board is coming in from. Left bare,
    // that edge showed empty paper until the camera stopped — the edge someone is looking
    // at, because it is where they are going.
    const board = await openBoard(page);
    await drawBoard(board);
    await focusBoard(board);
    await page.mouse.move(board.box.x + 700, board.box.y + 400);

    // The rectangle half off the left edge, then settled, so the next pan starts from a
    // picture drawn for where the camera is.
    await page.mouse.wheel(500, 0);
    await settle(board);
    const strip = { left: 0, top: 0, right: 36, bottom: board.box.height };

    // Forty pixels back, so the rectangle's left side comes into view across the strip —
    // and the strip read in the very frame that painted it. A frame is only "in motion"
    // within 140ms of the pan, and a frame here can come later than that, so the pan is
    // dispatched and the frame caught from inside the page, in one task: an `await` back
    // to the test between the two would let the motion expire before anything was read.
    // Tried a few times, because the first frame can still come late.
    const seen = await page.evaluate(async (strip) => {
      const engine = window.__drawEngine!;
      const canvas = document.querySelector("canvas")!;
      const ctx = canvas.getContext("2d")!;
      const box = canvas.getBoundingClientRect();
      const ink = (): number => {
        const w = Math.round(strip.right * (canvas.width / box.width));
        const h = Math.round(strip.bottom * (canvas.height / box.height));
        const { data } = ctx.getImageData(0, 0, w, h);
        const paper = ctx.getImageData(canvas.width - 1, 0, 1, 1).data;
        let count = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (
            Math.abs(data[i]! - paper[0]!) > 12 ||
            Math.abs(data[i + 1]! - paper[1]!) > 12 ||
            Math.abs(data[i + 2]! - paper[2]!) > 12
          ) {
            count += 1;
          }
        }
        return count / (w * h);
      };
      const frame = () => new Promise((done) => requestAnimationFrame(done));
      const still = async () => {
        while (engine.debugSnapshot().rendering.dirty) await frame();
        await frame();
      };
      const wheel = (deltaX: number) =>
        canvas.dispatchEvent(
          new WheelEvent("wheel", {
            deltaX,
            clientX: box.x + 700,
            clientY: box.y + 400,
            bubbles: true,
            cancelable: true,
          }),
        );

      for (let attempt = 0; attempt < 8; attempt += 1) {
        const before = engine.debugSnapshot().rendering.scrolls;
        wheel(-40);
        // Registered after the engine's own frame callback, so it runs straight after
        // that frame is painted.
        await frame();
        const moved = engine.debugSnapshot().rendering.scrolls > before;
        const moving = ink();
        await still();
        const settled = ink();
        if (moved) return { moving, settled };
        wheel(40);
        await still();
      }
      return null;
    }, strip);

    expect(seen, "no frame was ever painted while the camera moved").not.toBeNull();
    expect(seen!.settled, "nothing came into view, so this proves nothing").toBeGreaterThan(0);
    expect(seen!.moving, "the uncovered edge was left blank while moving").toBeGreaterThan(
      seen!.settled * 0.8,
    );
  });

  test("editing while panned redraws rather than reusing", async ({ page }) => {
    // The failure the digest exists to prevent: change the picture, and the layer must
    // not survive it.
    const board = await openBoard(page);
    await drawBoard(board);
    await focusBoard(board);
    await page.mouse.move(board.box.x + 700, board.box.y + 400);
    await page.mouse.wheel(-20, -30);

    const before = await pixels(board);
    await pickTool(page, "Rectangle");
    await page.mouse.move(board.box.x + 500, board.box.y + 500);
    await page.mouse.down();
    await page.mouse.move(board.box.x + 620, board.box.y + 590, { steps: 4 });
    await page.mouse.up();
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );

    expect(await pixels(board), "a new shape did not reach the canvas").not.toBe(before);
  });
});

/** How many times the engine has drawn its picture of the board from scratch. */
function redraws(board: Board): Promise<number> {
  return board.page.evaluate(() => window.__drawEngine!.debugSnapshot().rendering.redraws);
}

const twoFrames = (board: Board) =>
  board.page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );

/** How often the board is drawn again at each step of a gesture: `step` closes one. */
async function countSteps(board: Board) {
  const counts: number[] = [];
  let last = await redraws(board);
  const step = async () => {
    await twoFrames(board);
    const now = await redraws(board);
    counts.push(now - last);
    last = now;
  };
  return { counts, step };
}

test.describe("adding to the board paints on top of the picture", () => {
  // Most changes to a big board are an element added on top: a shape drawn, a paste,
  // every Ctrl+D of a stack of copies. The picture of the board is then the old picture
  // with the new element painted over it — so it is painted over it, instead of the
  // whole board being drawn again. On 9,000 shapes that was ten milliseconds of
  // rasterising per duplicate, for one new shape.
  //
  // Each case checks both halves: that the board was not drawn again, and that what is
  // on the canvas is exactly what drawing it again produces.

  test("a duplicate is painted over the picture, exactly", async ({ page }) => {
    const board = await openBoard(page);
    await drawBoard(board);
    await clickElement(board, 2);
    await twoFrames(board);

    const before = await redraws(board);
    await page.keyboard.press("Control+d");
    await twoFrames(board);
    const shown = await pixels(board);

    expect(await redraws(board), "the whole board was drawn again for one copy").toBe(before);
    await forceFullRedraw(board);
    expect(shown, "painting on top differs from drawing it all again").toBe(await pixels(board));
  });

  test("a shape being drawn never draws the board again, and ends exact", async ({ page }) => {
    // While it is drawn, the rest of the board is the picture already on screen; when it
    // ends, the shape is painted onto that picture. At no point is the board redrawn.
    const board = await openBoard(page);
    await drawBoard(board);
    await pickTool(page, "Rectangle");
    await twoFrames(board);

    const before = await redraws(board);
    await page.mouse.move(board.box.x + 520, board.box.y + 470);
    await page.mouse.down();
    await page.mouse.move(board.box.x + 700, board.box.y + 600, { steps: 6 });
    await twoFrames(board);
    expect(await redraws(board), "starting the shape drew the whole board again").toBe(before);
    await page.mouse.up();
    await twoFrames(board);
    const shown = await pixels(board);

    expect(await redraws(board), "finishing the shape drew the whole board again").toBe(before);
    await forceFullRedraw(board);
    expect(shown, "painting on top differs from drawing it all again").toBe(await pixels(board));
  });

  test("an Alt-drag copy never draws the board again, and ends exact", async ({ page }) => {
    const board = await openBoard(page);
    await drawBoard(board);
    await pickTool(page, "Select");
    const top = await page.evaluate(() => {
      const engine = window.__drawEngine!;
      const elements = JSON.parse(engine.exportJson()).elements;
      const last = elements[elements.length - 1];
      const { x, y, scale } = engine.camera;
      // Its top edge: a shape with no background is held by its outline.
      return { x: (last.x + last.width / 2) * scale + x, y: last.y * scale + y };
    });
    await twoFrames(board);

    const before = await redraws(board);
    await page.mouse.move(board.box.x + top.x, board.box.y + top.y);
    await page.keyboard.down("Alt");
    await page.mouse.down();
    await page.mouse.move(board.box.x + top.x + 60, board.box.y + top.y + 40, { steps: 6 });
    await page.mouse.up();
    await page.keyboard.up("Alt");
    await twoFrames(board);
    const shown = await pixels(board);

    expect(
      JSON.parse(await page.evaluate(() => window.__drawEngine!.exportJson())).elements,
    ).toHaveLength(4);
    expect(await redraws(board), "the copy drew the whole board again").toBe(before);
    await forceFullRedraw(board);
    expect(shown, "painting on top differs from drawing it all again").toBe(await pixels(board));
  });

  test("a change to something already drawn draws it all again", async ({ page }) => {
    // The other direction: an element that is part of the picture cannot be painted
    // over it, because its old self is in there.
    const board = await openBoard(page);
    await drawBoard(board);
    await clickElement(board, 0);
    await twoFrames(board);

    const before = await redraws(board);
    await page.keyboard.press("ArrowRight");
    await twoFrames(board);

    expect(await redraws(board)).toBeGreaterThan(before);
  });
});

test.describe("a press on something inside the selection's box", () => {
  // `held1` and `held2` are selected and `third` lies between them. How often each step has
  // the board drawn again: the press, the drag, the release. A press and a click leave the
  // board as it is, so they never do. A drag takes what it carries out of the picture once,
  // and puts it back over the picture when nothing lies over it: otherwise the board is drawn
  // a second time. What a drag from `third` carries is the selection
  // (`App.tsx@1118751f:9581-9590`, `:10872-10925`), so that is asked of `held1` and `held2`.

  const shape = (id: string, x: number, y: number) =>
    ({ ...rectangleElement(id, x, y), backgroundColor: "#ffc9c9" }) as SceneElement;
  const under = shape("under", 560, 200);
  const held = [shape("held1", 480, 240), shape("held2", 840, 480)];
  const third = shape("third", 660, 360);
  const thirdOnTop = [under, ...held, third];
  const heldOnTop = [under, third, ...held];

  interface Gesture {
    what: string;
    scene: SceneElement[];
    key?: "Shift" | "Alt" | "Control";
    /** Whether `held1` and `held2` are selected before it. */
    selected?: false;
    drag: boolean;
    redraws: [press: number, drag: number, release: number];
    after: string[];
  }
  const both = ["held1", "held2"];
  const gestures: Gesture[] = [
    { what: "a drag", scene: heldOnTop, drag: true, redraws: [0, 1, 0], after: both },
    { what: "a drag from over it", scene: thirdOnTop, drag: true, redraws: [0, 1, 1], after: both },
    {
      what: "a Shift-drag",
      scene: heldOnTop,
      key: "Shift",
      drag: true,
      redraws: [0, 1, 0],
      after: both,
    },
    {
      what: "a Shift-drag from over it",
      scene: thirdOnTop,
      key: "Shift",
      drag: true,
      redraws: [0, 1, 1],
      after: both,
    },
    // Each copy is put just over its original, so `held1`'s is under the rest
    // (`duplicate.ts@1118751f:430-436`).
    {
      what: "an Alt-drag",
      scene: thirdOnTop,
      key: "Alt",
      drag: true,
      redraws: [0, 1, 1],
      after: ["a copy", "a copy"],
    },
    { what: "a click", scene: heldOnTop, drag: false, redraws: [0, 0, 0], after: ["third"] },
    {
      what: "a click on what is over it",
      scene: thirdOnTop,
      drag: false,
      redraws: [0, 0, 0],
      after: ["third"],
    },
    {
      what: "an Alt-click",
      scene: thirdOnTop,
      key: "Alt",
      drag: false,
      redraws: [0, 0, 0],
      after: ["third"],
    },
    {
      what: "a band drawn with Ctrl",
      scene: thirdOnTop,
      key: "Control",
      drag: true,
      redraws: [0, 0, 0],
      after: ["third"],
    },
    {
      what: "a drag with nothing selected",
      scene: thirdOnTop,
      selected: false,
      drag: true,
      redraws: [0, 1, 0],
      after: ["third"],
    },
  ];

  for (const { what, scene, key, selected, drag, redraws: expected, after } of gestures) {
    test(`${what} draws the board ${expected.join(", ")} times, and ends exact`, async ({
      page,
    }) => {
      const board = await openBoard(page, "in-the-box", { scene });
      const ids = selected === false ? [] : both;
      const at = await page.evaluate((ids) => {
        const engine = window.__drawEngine!;
        engine.select(ids);
        const { x, y, scale } = engine.camera;
        return { x: 720 * scale + x, y: 400 * scale + y };
      }, ids);
      await page.mouse.move(board.box.x + at.x, board.box.y + at.y);
      await settle(board);

      const { counts, step } = await countSteps(board);
      if (key) await page.keyboard.down(key);
      await page.mouse.down();
      await step();
      if (drag) {
        await page.mouse.move(board.box.x + at.x + 50, board.box.y + at.y + 30, { steps: 5 });
      }
      await step();
      await page.mouse.up();
      await step();
      if (key) await page.keyboard.up(key);
      const shown = await pixels(board);

      const known = new Set(scene.map(({ id }) => id));
      const now = await page.evaluate(() => window.__drawEngine!.getSelection());
      expect(now.map((id) => (known.has(id) ? id : "a copy")).sort()).toEqual(after);
      expect(counts, "the press, the drag and the release").toEqual(expected);
      await forceFullRedraw(board);
      expect(shown, "what is shown differs from drawing it all again").toBe(await pixels(board));
    });
  }
});

/** A frame with a name, and a box in it. A frame lies over what is in it. */
const framed = (name: string, x: number, y: number) =>
  [
    { ...rectangleElement(`${name} child`, x + 20, y + 20), frameId: name },
    { ...rectangleElement(name, x, y), type: "frame", width: 300, height: 200, name },
  ] as SceneElement[];

/** Two named frames side by side, and over both, a filled box half out of the first. */
const FRAMES: SceneElement[] = [
  ...framed("Hall", 480, 260),
  ...framed("Attic", 840, 260),
  { ...rectangleElement("over", 700, 360), backgroundColor: "#ffc9c9" },
];

/** A board of `FRAMES`, and where a place of the world is on its canvas. */
async function openFrames(page: Board["page"]) {
  const board = await openBoard(page, "frames", { scene: FRAMES });
  await settle(board);
  const { x, y, scale } = await page.evaluate(() => window.__drawEngine!.camera);
  const on = (wx: number, wy: number) => ({ x: wx * scale + x, y: wy * scale + y });
  return { board, on };
}

for (const dpr of [1, 2]) {
  test.describe(`something new among named frames, at ${dpr} device pixels a pixel`, () => {
    // Here and not in `layerDpr.spec.ts`: these are the counts and the comparison above.
    test.use({ deviceScaleFactor: dpr });

    // What is new goes on top of the stack, but for what is drawn in a frame: that goes under
    // the frame, and so under all that is over it. Only there can something lie over it.
    const additions: {
      what: string;
      tool: "Draw" | "Rectangle";
      through: [number, number][];
      redraws: [press: number, drag: number, release: number];
      frame: string | null;
      crossesName?: true;
      under?: [number, number];
    }[] = [
      {
        what: "a stroke outside every frame",
        tool: "Draw",
        through: [
          [500, 500],
          [620, 560],
          [760, 510],
        ],
        redraws: [0, 0, 0],
        frame: null,
      },
      {
        what: "a stroke across a frame's name",
        tool: "Draw",
        through: [
          [470, 250],
          [500, 253],
          [560, 249],
        ],
        redraws: [0, 0, 0],
        frame: null,
        crossesName: true,
      },
      {
        what: "a rectangle outside every frame",
        tool: "Rectangle",
        through: [
          [500, 490],
          [600, 540],
          [740, 590],
        ],
        redraws: [0, 0, 0],
        frame: null,
      },
      {
        what: "a stroke in a frame, near nothing over it",
        tool: "Draw",
        through: [
          [520, 400],
          [580, 420],
          [640, 390],
        ],
        redraws: [0, 0, 0],
        frame: "Hall",
      },
      {
        what: "a stroke in a frame, under a box over it",
        tool: "Draw",
        through: [
          [640, 400],
          [700, 400],
          [750, 400],
        ],
        redraws: [0, 0, 1],
        frame: "Hall",
        under: [730, 400],
      },
    ];

    for (const { what, tool, through, redraws: expected, frame, crossesName, under } of additions) {
      test(`${what} draws the board ${expected.join(", ")} times, and ends exact`, async ({
        page,
      }) => {
        const { board, on } = await openFrames(page);
        await pickTool(page, tool);
        const places = through.map(([x, y]) => on(x, y));
        const [first, ...rest] = places;
        await page.mouse.move(board.box.x + first!.x, board.box.y + first!.y);
        await settle(board);
        if (crossesName) {
          const [from, to] = [on(480, 249), on(510, 254)];
          const band = { left: from.x, top: from.y, right: to.x, bottom: to.y };
          expect(await regionInk(page, band), "setup: the name is there").toBeGreaterThan(0.1);
        }

        const { counts, step } = await countSteps(board);
        await page.mouse.down();
        await step();
        for (const { x, y } of rest) {
          await page.mouse.move(board.box.x + x, board.box.y + y, { steps: 5 });
        }
        await step();
        await page.mouse.up();
        await step();
        const shown = await pixels(board);

        const known = new Set(FRAMES.map(({ id }) => id));
        const made = (await sceneElements(page)).filter(({ id }) => !known.has(id));
        expect(made.map(({ frameId }) => frameId ?? null)).toEqual([frame]);
        if (under) {
          const at = on(...under);
          expect(await pixelColor(page, at.x, at.y), "the box covers it").toEqual([255, 201, 201]);
        }
        expect(counts, "the press, the drag and the release").toEqual(expected);
        await forceFullRedraw(board);
        expect(shown, "what is shown differs from drawing it all again").toBe(await pixels(board));
      });
    }
  });
}

test.describe("the names of frames", () => {
  // They are painted on the screen after the kept picture, at every frame.

  test("a pan, then a zoom, each end as a full redraw", async ({ page }) => {
    const { board } = await openFrames(page);
    const steps = {
      pan: () => wheelAt(board, { x: 700, y: 400 }, { x: 24, y: -18 }),
      zoom: () => wheelAt(board, { x: 700, y: 400 }, { y: -100 }, { ctrl: true }),
    };
    for (const [what, move] of Object.entries(steps)) {
      const before = await pixels(board);
      await move();
      await settle(board);
      const shown = await pixels(board);
      expect(shown, `setup: the ${what} moved the board`).not.toBe(before);
      await forceFullRedraw(board);
      expect(shown, `after the ${what}`).toBe(await pixels(board));
    }
  });

  for (const [what, wheel] of [
    ["pan", { deltaX: 24, deltaY: -18 }],
    ["zoom", { deltaY: -60, ctrlKey: true }],
  ] as const) {
    test(`while a ${what} moves the board, a name is as it is at rest`, async ({ page }) => {
      // The picture is moved or scaled, and a name is neither: in the frame of the motion it
      // is where it will be, at its own size. Read in the page as in "the edge a pan uncovers"
      // above, for the same reason, and tried again when the frame came too late.
      await openFrames(page);
      const seen = await page.evaluate(async (wheel) => {
        const engine = window.__drawEngine!;
        const canvas = document.querySelector("canvas")!;
        const box = canvas.getBoundingClientRect();
        const frame = () => new Promise((done) => requestAnimationFrame(done));
        // The paper the name "Hall" is on, down to short of the frame's own line.
        const name = () => {
          const { x, y, scale } = engine.camera;
          const [left, line] = [480 * scale + x, 257 * scale + y];
          const { data } = canvas
            .getContext("2d")!
            .getImageData(Math.floor(left) - 4, Math.floor(line) - 14, 60, 15);
          return [...data];
        };
        for (let attempt = 0; attempt < 8; attempt += 1) {
          const { scrolls, redraws } = engine.debugSnapshot().rendering;
          canvas.dispatchEvent(
            new WheelEvent("wheel", {
              ...wheel,
              clientX: box.x + 700,
              clientY: box.y + 400,
              bubbles: true,
              cancelable: true,
            }),
          );
          await frame();
          const now = engine.debugSnapshot().rendering;
          const moved = now.scrolls > scrolls && now.redraws === redraws;
          const moving = name();
          while (engine.debugSnapshot().rendering.dirty) await frame();
          await frame();
          const rest = name();
          if (moved) {
            const off = moving.filter((value, at) => value !== rest[at]).length;
            const ink = rest.filter((value, at) => value !== rest[at % 4]).length;
            return { off, ink };
          }
        }
        return null;
      }, wheel);
      expect(seen, "no frame was ever painted while the camera moved").not.toBeNull();
      expect(seen!.ink, "setup: the name is there").toBeGreaterThan(100);
      expect(seen!.off, "values of the name that differ from the one at rest").toBe(0);
    });
  }

  test("the theme switched ends as a full redraw", async ({ page }) => {
    const { board } = await openFrames(page);
    const light = await pixels(board);
    const menu = page.getByRole("button", { name: "Open main menu" });
    await menu.click();
    const themes = page.getByRole("radiogroup", { name: "Theme" });
    await themes.getByRole("radio", { name: "Dark" }).click();
    await menu.click();
    await settle(board);
    const shown = await pixels(board);
    expect(shown, "setup: the board went dark").not.toBe(light);
    await forceFullRedraw(board);
    expect(shown, "what is shown differs from drawing it all again").toBe(await pixels(board));
  });

  test("a theme that changes nothing but their colour reaches them at once", async ({ page }) => {
    // The app gives one when a presentation begins (`theme.ts` › `paintedTheme`), and its light
    // and its dark one write a name alike, so the switch above cannot tell.
    const { board } = await openFrames(page);
    const name = { left: 478, top: 244, right: 510, bottom: 258 };
    expect(await chromaInk(page, name), "setup: the name is grey").toBe(0);
    // The first also changes the grid's colour; from it to the second, only the names'.
    for (const frameName of ["#ff0000", "#0000ff"]) {
      await page.evaluate((frameName) => {
        const engine = window.__drawEngine as unknown as { setTheme(theme: object): void };
        const theme = { background: "#ffffff", grid: "#eeeeee", accent: "#6965db" };
        engine.setTheme({ ...theme, frameName });
      }, frameName);
      await settle(board);
      const shown = await pixels(board);
      await forceFullRedraw(board);
      expect(await chromaInk(page, name), "setup: the theme was taken").toBeGreaterThan(0.1);
      expect(shown, `in ${frameName}, shown differs from drawing it all again`).toBe(
        await pixels(board),
      );
    }
  });
});
