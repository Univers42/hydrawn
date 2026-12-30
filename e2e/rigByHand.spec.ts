import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  openBoard,
  pickTool,
  sceneElements,
  selection,
  type Board,
  type SceneElement,
  pickWay,
} from "./board.ts";

/**
 * The proof a person can do it (`docs/reference/rig.md` › "By hand"): a figure rigged
 * with the mouse and the panel and nothing else.
 *
 * No scene is handed to the board and no engine call sets anything: a frame is dragged,
 * every stroke is drawn with the pen, and every joint, act and motion is a press in the
 * panel or a click on the canvas — with every entrance left as it comes, so the figure is
 * drawn stroke by stroke when it is played, as a beginner's is. Only then is the engine
 * asked: for the document, for how long the scene takes to draw (`scenePlan`), and for
 * the scene at a moment (`setPlayback`, the call the player makes once a frame) — so that
 * what is checked is a picture and not a race against a clock.
 *
 * The first test is the arm of the design's §6. The second is the ten steps of the guide
 * in `rig.md`, done exactly as they are written there: change the one and the other is
 * wrong. The third is the guide's walk, the same way: a body and two legs, a click for
 * each hip, two presets, and one act moved to a click.
 */

type Box = { x: number; y: number; width: number; height: number };
type Point = { x: number; y: number };

const inspector = (page: Page) => page.getByRole("complementary", { name: "Style inspector" });
const rows = (page: Page, name: string) => inspector(page).getByRole("group", { name });
const pick = (group: Locator, name: string) => group.getByRole("button", { name, exact: true });
const button = (page: Page, name: string) =>
  inspector(page).getByRole("button", { name, exact: true });
const preset = (page: Page, name: string) => pick(rows(page, "Ready-made"), name);
/** The bar over the board while the next click is the panel's. */
const hint = (page: Page) => page.locator(".pick-hint");

/** A drag of the mouse through `points`. The camera is never moved: units are pixels. */
async function drag(board: Board, points: Point[]): Promise<void> {
  const { page, box } = board;
  const [first, ...rest] = points;
  await page.mouse.move(box.x + first!.x, box.y + first!.y);
  await page.mouse.down();
  for (const point of rest) await page.mouse.move(box.x + point.x, box.y + point.y);
  await page.mouse.up();
}

const click = (board: Board, at: Point) =>
  board.page.mouse.click(board.box.x + at.x, board.box.y + at.y);

/** A loop a hand would draw: round a middle, back to where it began. */
const loop = (cx: number, cy: number, rx: number, ry: number, steps = 48): Point[] =>
  Array.from({ length: steps + 1 }, (_, step) => {
    const turn = (step / steps) * Math.PI * 2;
    return { x: cx + rx * Math.cos(turn), y: cy + ry * Math.sin(turn) };
  });

/** A stroke from one place to another, not quite straight. */
const line = (from: Point, to: Point, steps = 48): Point[] =>
  Array.from({ length: steps + 1 }, (_, step) => ({
    x: from.x + ((to.x - from.x) * step) / steps,
    y: from.y + ((to.y - from.y) * step) / steps + Math.round(Math.sin(step / 7) * 3),
  }));

/**
 * The Draw tool, for a line two pixels wide on the glass. A width inside a scene is counted
 * in pixels of the video (`docs/reference/dynamic-size.md` › Inside a scene), and these
 * scenes are under half as high as its picture: the tool's own 2 is a line too faint for
 * the ink read below.
 */
async function takePen(page: Page): Promise<void> {
  await pickTool(page, "Draw");
  const width = page.getByLabel("Width, as a number");
  await width.fill("5");
  await width.press("Enter");
}

const strokes = async (page: Page): Promise<SceneElement[]> =>
  (await sceneElements(page)).filter((element) => element.type === "freedraw");

/** Where a stroke's joint is on the board. None of these is turned, so it is a sum. */
const jointOf = (stroke: SceneElement): Point => ({
  x: stroke.x + stroke.joint!.x,
  y: stroke.y + stroke.joint!.y,
});

const painted = (page: Page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );

/** Shows moment `t` of the scene, as the player does once a frame. */
async function show(page: Page, frame: string, t: number): Promise<void> {
  await page.evaluate(([id, at]) => window.__drawEngine!.setPlayback(id as string, at as number), [
    frame,
    t,
  ] as const);
  await painted(page);
}

const rest = (page: Page) =>
  page.evaluate(() =>
    (window.__drawEngine as unknown as { clearPlayback(): void }).clearPlayback(),
  );

interface Ink {
  /** Dark pixels in each of the boxes asked about. */
  within: number[];
  /** Dark pixels of `zone`. */
  zone: number;
  /** Those of them that are not one piece of ink with what is at `seed`. */
  loose: number;
  /** How far the farthest of them is from `seed`: how far a limb drawn from there reaches. */
  far: number;
}

/**
 * The dark ink of `region` as the canvas has it now: how much lies in each of `boxes`,
 * and how much of `zone` has **come off** the thing at `seed`. Ink within three pixels of
 * ink is one piece — a pen's line thins to nothing at its ends, and two that meet there
 * are a hair apart — so a forearm on its elbow is of one piece with the body the arm is
 * on, and one left where it was drawn while the arm rose is not.
 */
function inkNow(page: Page, region: Box, seed: Point, zone: Box, boxes: Box[] = []): Promise<Ink> {
  return page.evaluate(
    ({ region, seed, zone, boxes }) => {
      const canvas = document.querySelector("canvas")!;
      const ratio = canvas.width / canvas.getBoundingClientRect().width;
      const [width, height] = [Math.round(region.width * ratio), Math.round(region.height * ratio)];
      const image = canvas
        .getContext("2d")!
        .getImageData(region.x * ratio, region.y * ratio, width, height);
      const dark = new Uint8Array(width * height);
      for (let at = 0; at < dark.length; at += 1) {
        const [r, g, b, a] = image.data.subarray(at * 4, at * 4 + 4);
        dark[at] = a! > 128 && r! < 170 && g! < 170 && b! < 170 ? 1 : 0;
      }
      const inside = (box: { x: number; y: number; width: number; height: number }) => {
        const [left, top] = [(box.x - region.x) * ratio, (box.y - region.y) * ratio];
        const [right, bottom] = [left + box.width * ratio, top + box.height * ratio];
        return (x: number, y: number) => x >= left && x < right && y >= top && y < bottom;
      };
      const count = (test: (x: number, y: number) => boolean, of: Uint8Array) => {
        let total = 0;
        for (let y = 0; y < height; y += 1) {
          for (let x = 0; x < width; x += 1) if (of[y * width + x] && test(x, y)) total += 1;
        }
        return total;
      };
      // The piece at the seed: the ink nearest it, and everything that touches that.
      const reach = Math.ceil(3 * ratio);
      const [sx, sy] = [(seed.x - region.x) * ratio, (seed.y - region.y) * ratio];
      let start = -1;
      let nearest = Infinity;
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          const away = Math.hypot(x - sx, y - sy);
          if (dark[y * width + x] && away < nearest) [start, nearest] = [y * width + x, away];
        }
      }
      const piece = new Uint8Array(dark.length);
      if (start >= 0 && nearest <= 8 * ratio) {
        const stack = [start];
        piece[start] = 1;
        while (stack.length > 0) {
          const at = stack.pop()!;
          const [x, y] = [at % width, Math.floor(at / width)];
          for (let dy = -reach; dy <= reach; dy += 1) {
            for (let dx = -reach; dx <= reach; dx += 1) {
              const [nx, ny] = [x + dx, y + dy];
              if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
              const next = ny * width + nx;
              if (dark[next] && !piece[next]) {
                piece[next] = 1;
                stack.push(next);
              }
            }
          }
        }
      }
      const inZone = inside(zone);
      const zoneInk = count(inZone, dark);
      let far = 0;
      count((x, y) => {
        if (inZone(x, y)) far = Math.max(far, Math.hypot(x - sx, y - sy) / ratio);
        return false;
      }, dark);
      return {
        within: boxes.map((box) => count(inside(box), dark)),
        zone: zoneInk,
        loose: zoneInk - count(inZone, piece),
        far,
      };
    },
    { region, seed, zone, boxes },
  );
}

const around = (at: Point, by: number): Box => ({
  x: at.x - by,
  y: at.y - by,
  width: by * 2,
  height: by * 2,
});

const degrees = (from: Point, to: Point) =>
  (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;

/** The point of a stroke farthest from `from`: its tip, as the engine reads one. */
const tipOf = (stroke: SceneElement, from: Point): Point =>
  stroke
    .points!.map(([x, y]) => ({ x: stroke.x + x, y: stroke.y + y }))
    .reduce((far, each) =>
      Math.hypot(each.x - from.x, each.y - from.y) > Math.hypot(far.x - from.x, far.y - from.y)
        ? each
        : far,
    );

test("an arm is cut at the elbow, pointed and set swinging with the mouse and the panel, and it plays in one piece", async ({
  page,
}) => {
  const FRAME = { x: 440, y: 190, width: 660, height: 430 };
  const BODY = { x: 600, y: 420, rx: 55, ry: 90 };
  // Just inside the body's line, so the arm is drawn from it.
  const SHOULDER = { x: 640, y: 400 };
  const HAND = { x: 880, y: 400 };
  const ELBOW = { x: 765, y: 400 };
  // Above the figure and to the right: where the forearm is told to point.
  const UP = { x: 850, y: 260 };

  const board = await openBoard(page, "rig-by-hand");

  // A scene: a frame dragged on the board.
  await pickTool(page, "Frame");
  await drag(board, [
    { x: FRAME.x, y: FRAME.y },
    { x: FRAME.x + FRAME.width / 2, y: FRAME.y + FRAME.height / 2 },
    { x: FRAME.x + FRAME.width, y: FRAME.y + FRAME.height },
  ]);
  const frame = (await sceneElements(page)).find((element) => element.type === "frame");
  expect(frame, "a frame was drawn").toBeDefined();

  // A body — a loop closed on where it began — and one long arm stroke out from it.
  await takePen(page);
  await drag(board, loop(BODY.x, BODY.y, BODY.rx, BODY.ry));
  await drag(board, line(SHOULDER, HAND));
  const drawn = await strokes(page);
  expect(drawn.length, "a body and an arm").toBe(2);
  const [body, arm] = drawn;
  expect([body!.frameId, arm!.frameId], "both drawn in the scene").toEqual([frame!.id, frame!.id]);

  // Select the arm, and put its elbow in the middle of it.
  await pickTool(page, "Select");
  await click(board, { x: 800, y: SHOULDER.y + 2 });
  expect(await selection(page), "the arm, by a click on it").toEqual([arm!.id]);
  await button(page, "Choose it").click();
  await expect(hint(page)).toHaveText("Click where it turns — Esc to cancel");
  await click(board, ELBOW);
  await expect.poll(async () => (await strokes(page)).length, "two strokes where one was").toBe(3);

  const [, upper, fore] = await strokes(page);
  expect(upper!.id, "the piece on the body keeps what the arm was").toBe(arm!.id);
  expect(fore!.joint?.to, "the far piece is pinned to the near one").toBe(upper!.id);
  expect(upper!.joint?.to, "and the near one to the body it was drawn from").toBe(body!.id);
  expect(await selection(page), "the far piece is selected").toEqual([fore!.id]);
  await expect(rows(page, "Where it turns")).toContainText("attached to the stroke under it");
  // The board still asks for the next joint along it. Nobody has to answer: the panel is
  // used as it stands, and the next thing asked of the board takes its place.
  await expect(hint(page)).toHaveText("Cut there. Click the next place it turns — Esc to finish");

  // It does one thing once: it points up there.
  await button(page, "+ Add a gesture").click();
  await pick(rows(page, "Gesture 1"), "Point it at…").click();
  await expect(hint(page)).toHaveText("Click where it points — Esc to cancel");
  await click(board, UP);
  await expect.poll(async () => (await strokes(page))[2]!.acts?.[0]?.turn ?? 0).not.toBe(0);
  await expect(hint(page)).toHaveCount(0);

  // And the upper piece keeps swinging.
  await click(board, { x: 700, y: SHOULDER.y + 3 });
  expect(await selection(page), "the upper arm, by a click on it").toEqual([upper!.id]);
  await pickWay(inspector(page), "moves", "swing");

  // The document: two strokes where the arm was, pinned in a chain, and an act that
  // turns the far one to the click.
  const [, swinging, pointed] = await strokes(page);
  expect(swinging!.motion).toEqual([{ kind: "swing" }]);
  expect(pointed!.joint?.to).toBe(swinging!.id);
  const elbow = jointOf(pointed!);
  expect(
    Math.hypot(elbow.x - ELBOW.x, elbow.y - ELBOW.y),
    "the elbow is where it was clicked",
  ).toBeLessThan(8);
  const asked = degrees(elbow, UP) - degrees(elbow, tipOf(pointed!, elbow));
  expect(
    Math.abs(pointed!.acts![0]!.turn! - asked),
    `the act turns it to the click: ${pointed!.acts![0]!.turn} for ${asked}`,
  ).toBeLessThan(3);
  // Every entrance is as it came: nothing was set to make the checking easier.
  expect((await strokes(page)).map((each) => each.enter)).toEqual([
    undefined,
    undefined,
    undefined,
  ]);

  // Nothing selected: what is read off the canvas is the drawing, with no editor over it.
  const nowhere = { x: FRAME.x + FRAME.width - 30, y: FRAME.y + FRAME.height - 30 };
  await click(board, nowhere);
  expect(await selection(page)).toEqual([]);

  // Inside the frame's line, the figure whole; the body's far side, which nothing moves;
  // and everything out past the body, where only the arm can be.
  const scene = {
    x: FRAME.x + 12,
    y: FRAME.y + 12,
    width: FRAME.width - 24,
    height: FRAME.height - 24,
  };
  const seed = { x: BODY.x - BODY.rx, y: BODY.y };
  const beyond = {
    x: BODY.x + BODY.rx + 12,
    y: scene.y,
    width: scene.x + scene.width - (BODY.x + BODY.rx + 12),
    height: scene.height,
  };
  // Along the forearm as it was drawn, and up along where it was pointed.
  const flat = { x: ELBOW.x + 30, y: ELBOW.y - 14, width: 70, height: 28 };
  const middle = { x: (elbow.x + UP.x) / 2, y: (elbow.y + UP.y) / 2 };
  const raised = around(middle, 30);
  const look = () => inkNow(page, scene, seed, beyond, [flat, raised]);
  const moment = async (t: number) => {
    await show(page, frame!.id, t);
    return look();
  };

  // At rest nothing acts: the board is the drawing, and the forearm lies where the pen
  // left it.
  await painted(page);
  const asDrawn = await look();
  expect(asDrawn.within[0], "as drawn: the forearm's ink is where it was drawn").toBeGreaterThan(
    80,
  );
  expect(asDrawn.within[1], "and nothing is up where it will point").toBe(0);
  expect(asDrawn.loose, "the body, the arm and the forearm are one piece of ink").toBe(0);

  // Played. The forearm is the last thing drawn: the scene is drawn when it has arrived,
  // and its act counts from then. By then the upper arm has been swinging for as long as
  // the forearm took to draw, so there is no moment of the show at which the finished
  // forearm lies where it was drawn — it is drawn on the end of an arm that is already
  // moving. What is true before its act is that the arm is one unbroken line, as long as
  // it was drawn: `far` is how far the last of its ink is from the body's far side.
  const [plan] = await page.evaluate(() => window.__drawEngine!.scenePlan());
  const arrived = plan!.drawMs;
  const before = await moment(arrived);
  expect(before.zone, "before the act: all of the arm is drawn").toBeGreaterThan(300);
  expect(before.loose, "before the act: the forearm is on its elbow, one piece of ink").toBe(0);
  expect(
    before.far,
    "before the act: the arm is as long as it was drawn — nothing is folded yet",
  ).toBeGreaterThan(asDrawn.far - 12);

  // After it. A stroke that swings bends, and its far end — the elbow — is back exactly
  // where it was drawn twice in each cycle: every 450 ms of the show, 129 ms late, which
  // is the lag a bend has at its tip (`SWING_MS`, `BEND_LAG` in `scene/motion.rs`). At
  // those moments the forearm is exactly where the click pointed it, and nowhere near
  // where it was drawn. A minute on it has not come down.
  const [half, late] = [450, 129];
  const first = Math.ceil((arrived + 500 - late) / half) * half + late;
  for (const t of [first, first + half, first + 2 * half, first + 134 * half]) {
    const after = await moment(t);
    expect(after.within[1], `at ${t} ms it is up where it was pointed`).toBeGreaterThan(60);
    expect(after.within[0], `at ${t} ms it no longer lies where it was drawn`).toBe(0);
    expect(after.loose, `at ${t} ms it is on its elbow`).toBe(0);
  }

  // And through two swings of the upper arm, wherever that has got to: the forearm is on
  // the end of it — no ink out past the body has come off — and folded up at the elbow,
  // so the arm reaches less far than it did. Off its pin the forearm would stand where
  // it was drawn while the elbow swung away from it.
  const up: number[] = [];
  for (let t = arrived + 500; t <= arrived + 2300; t += 100) {
    const now = await moment(t);
    const at = `${Math.round(t - arrived)} ms after it arrived`;
    expect(now.zone, `${at} the arm is there`).toBeGreaterThan(300);
    expect(now.loose, `${at} the forearm is on the arm: ink that has come off it`).toBe(0);
    expect(now.far, `${at} it is folded at the elbow`).toBeLessThan(before.far - 12);
    up.push(now.within[1]!);
  }
  expect(
    Math.max(...up) - Math.min(...up),
    `the upper arm does swing: the ink up there comes and goes (${up.join(", ")})`,
  ).toBeGreaterThan(60);
  await rest(page);
});

test("a figure drawn and rigged by the guide's ten steps waves, steps and talks when its scene is played", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const FRAME = { x: 440, y: 180, width: 660, height: 450 };
  const BODY = { x: 600, y: 410, rx: 45, ry: 85 };
  const HEAD = { x: 600, y: 285, r: 36 };
  const SHOULDER = { x: 640, y: 365 };
  const HAND = { x: 860, y: 365 };
  const ELBOW = { x: 730, y: 366 };
  const WRIST = { x: 810, y: 366 };
  const HIPS = [
    { x: 585, y: 490 },
    { x: 615, y: 490 },
  ] as const;
  const FEET = [
    { x: 575, y: 600 },
    { x: 625, y: 600 },
  ] as const;
  const MOUTH = { x: 600, y: 302, rx: 10, ry: 5 };
  // Beside the head, up and to the right of it: what the arm reaches for.
  const BESIDE = { x: 700, y: 250 };
  const PAPER = { x: 980, y: 520 };

  const board = await openBoard(page, "rig-by-hand");

  // 1. A scene: the Frame tool, dragged.
  await pickTool(page, "Frame");
  await drag(board, [
    { x: FRAME.x, y: FRAME.y },
    { x: FRAME.x + FRAME.width / 2, y: FRAME.y + FRAME.height / 2 },
    { x: FRAME.x + FRAME.width, y: FRAME.y + FRAME.height },
  ]);
  const frame = (await sceneElements(page)).find((element) => element.type === "frame");
  expect(frame, "a frame was drawn").toBeDefined();

  // 2. Draw: a body and a head, each a loop.
  await takePen(page);
  await drag(board, loop(BODY.x, BODY.y, BODY.rx, BODY.ry));
  await drag(board, loop(HEAD.x, HEAD.y, HEAD.r, HEAD.r));
  // 3. One long stroke for the arm, from the body out.
  await drag(board, line(SHOULDER, HAND));
  // 4. Two legs, each from the hip down, and a small loop for a mouth.
  await drag(board, line(HIPS[0], FEET[0], 30));
  await drag(board, line(HIPS[1], FEET[1], 30));
  await drag(board, loop(MOUTH.x, MOUTH.y, MOUTH.rx, MOUTH.ry, 24));
  const drawn = await strokes(page);
  expect(drawn.length, "a body, a head, an arm, two legs and a mouth").toBe(6);
  const [body, , arm, legOne, legTwo, mouth] = drawn;

  // 5. Select, click the arm, "Choose it" — and three clicks down the arm:
  //    shoulder, elbow, wrist. A click on the paper ends it.
  await pickTool(page, "Select");
  await click(board, { x: 770, y: SHOULDER.y + 1 });
  expect(await selection(page), "the arm, by a click on it").toEqual([arm!.id]);
  await expect(inspector(page)).toContainText("Click on its line to cut it there.");
  await button(page, "Choose it").click();
  await expect(hint(page)).toHaveText("Click where it turns — Esc to cancel");
  await click(board, { x: SHOULDER.x + 2, y: SHOULDER.y });
  await expect(
    hint(page),
    "the shoulder is on the end of the stroke: the board asks for the next joint along it",
  ).toHaveText("It turns at that end. Click the next place it turns — Esc to finish");
  expect((await strokes(page)).length, "nothing is cut yet").toBe(6);
  await click(board, ELBOW);
  await expect(hint(page)).toHaveText("Cut there. Click the next place it turns — Esc to finish");
  await expect.poll(async () => (await strokes(page)).length, "cut at the elbow").toBe(7);
  await click(board, WRIST);
  await expect.poll(async () => (await strokes(page)).length, "and at the wrist").toBe(8);
  const cut = await strokes(page);
  await click(board, PAPER);
  await expect(hint(page), "a click that cuts nothing is the last").toHaveCount(0);
  await expect(
    page.getByText(/cannot|nothing was cut/),
    "and is no mistake to be told about",
  ).toHaveCount(0);
  expect(await strokes(page), "that click moved no joint and unpinned nothing").toEqual(cut);

  const [, , upper, fore, hand] = cut;
  expect(upper!.id, "the piece on the body keeps what the arm was").toBe(arm!.id);
  expect(
    [upper!.joint?.to, fore!.joint?.to, hand!.joint?.to],
    "each piece pinned to the one before it, and the first to the body",
  ).toEqual([body!.id, upper!.id, fore!.id]);
  const [shoulder, elbow, wrist] = [jointOf(upper!), jointOf(fore!), jointOf(hand!)];
  expect(Math.hypot(shoulder.x - SHOULDER.x, shoulder.y - SHOULDER.y), "the shoulder").toBeLessThan(
    6,
  );
  expect(Math.hypot(elbow.x - ELBOW.x, elbow.y - ELBOW.y), "the elbow").toBeLessThan(6);
  expect(Math.hypot(wrist.x - WRIST.x, wrist.y - WRIST.y), "the wrist").toBeLessThan(6);
  expect(await selection(page), "the last piece is what is selected").toEqual([hand!.id]);

  // 6. The forearm: "+ Add a gesture", "Reach for…", and a click beside the head. The whole
  //    arm bends to put the end of the forearm there, and the board shows it at once.
  await click(board, { x: (ELBOW.x + WRIST.x) / 2, y: ELBOW.y });
  expect(await selection(page), "the forearm, by a click on it").toEqual([fore!.id]);
  await button(page, "+ Add a gesture").click();
  await pick(rows(page, "Gesture 1"), "Reach for…").click();
  await expect(hint(page)).toHaveText("Click what it reaches for — Esc to cancel");
  await click(board, BESIDE);
  await expect.poll(async () => (await strokes(page))[3]!.acts?.[0]?.turn ?? 0).not.toBe(0);
  const reached = await strokes(page);
  expect(reached[2]!.acts?.length, "the upper arm was given the act that goes with it").toBe(1);
  expect(reached[2]!.acts![0]!.at).toBe(reached[3]!.acts![0]!.at);
  const scene = {
    x: FRAME.x + 12,
    y: FRAME.y + 12,
    width: FRAME.width - 24,
    height: FRAME.height - 24,
  };
  const seed = { x: BODY.x - BODY.rx, y: BODY.y };
  // Out past the body and above the legs: where only the arm can be.
  const beyond = {
    x: BODY.x + BODY.rx + 8,
    y: scene.y,
    width: scene.x + scene.width - (BODY.x + BODY.rx + 8),
    height: HIPS[0].y - 14 - scene.y,
  };
  const there = around(BESIDE, 12);
  // Where the forearm and the hand lie as they were drawn.
  const drawnArm = { x: ELBOW.x + 20, y: ELBOW.y - 12, width: HAND.x - ELBOW.x - 30, height: 24 };
  await painted(page);
  const posed = await inkNow(page, scene, seed, beyond, [there, drawnArm]);
  expect(posed.within[0], "shown at once: ink where it was told to reach").toBeGreaterThan(10);
  expect(posed.within[1], "and none left where the forearm and the hand were drawn").toBe(0);

  // 7. The hand: the preset Wag. The arm is shown raised, so the hand is clicked where a
  //    person sees it: up beside the head, on the end of the forearm — not where it was
  //    drawn, which the board shows as bare paper. Where that is follows from the two
  //    turns the reach wrote: the forearm's about the elbow, then both about the shoulder
  //    (clockwise is positive, and down is).
  const turned = (p: Point, about: Point, degrees: number): Point => {
    const [dx, dy] = [p.x - about.x, p.y - about.y];
    const [cos, sin] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
    return { x: about.x + dx * cos - dy * sin, y: about.y + dx * sin + dy * cos };
  };
  const [upperTurn, foreTurn] = [reached[2]!.acts![0]!.turn ?? 0, reached[3]!.acts![0]!.turn ?? 0];
  const handDrawn = { x: (WRIST.x + HAND.x) / 2, y: WRIST.y };
  const handShown = turned(turned(handDrawn, elbow, foreTurn), shoulder, upperTurn);
  expect(
    Math.hypot(handShown.x - handDrawn.x, handShown.y - handDrawn.y),
    "the hand is shown a long way from where it was drawn",
  ).toBeGreaterThan(100);
  const shownHand = await inkNow(page, scene, seed, beyond, [around(handShown, 8)]);
  expect(shownHand.within[0], "and there is ink there: it is the hand").toBeGreaterThan(5);
  await click(board, handShown);
  expect(await selection(page), "the hand, by a click on it where it is shown").toEqual([hand!.id]);
  await expect(inspector(page), "and the panel is still there, for the hand").toBeVisible();
  await preset(page, "Wags").click();
  // 8. One leg: Steps. The other: Steps, other leg.
  await click(board, { x: (HIPS[0].x + FEET[0].x) / 2, y: 545 });
  expect(await selection(page)).toEqual([legOne!.id]);
  await preset(page, "Steps").click();
  await click(board, { x: (HIPS[1].x + FEET[1].x) / 2, y: 545 });
  expect(await selection(page)).toEqual([legTwo!.id]);
  await preset(page, "Steps, other leg").click();
  // 9. The mouth: Talk.
  await click(board, { x: MOUTH.x, y: MOUTH.y });
  expect(await selection(page), "the mouth, on top of the head").toEqual([mouth!.id]);
  await preset(page, "Talks").click();

  const rigged = await strokes(page);
  expect(rigged[4]!.motion, "the hand wags").toEqual([
    { kind: "swing", speed: "fast", amount: "small" },
  ]);
  expect(rigged[4]!.joint?.loose, "and trails a little").toBe(120);
  expect(rigged[5]!.motion, "a leg is one stiff piece").toEqual([{ kind: "swing", stiff: true }]);
  expect(rigged[6]!.motion, "the other foot, on the other beat").toEqual([
    { kind: "swing", offset: 0.5, stiff: true },
  ]);
  expect(rigged[7]!.motion).toEqual([{ kind: "talk" }]);
  expect(
    rigged.map((each) => each.enter),
    "every entrance is as it came",
  ).toEqual(rigged.map(() => undefined));

  // 10. "Play this scene": it plays where it stands, the button stops it, and when the
  //     scene has had its hold the board is the drawing again.
  const play = button(page, "Play this scene");
  await play.click();
  await expect(button(page, "Stop"), "the button stops it while it plays").toBeVisible();
  await expect
    .poll(async () => (await inkNow(page, scene, seed, beyond, [there])).within[0], {
      message: "played: the arm comes up to where it was told to reach",
      timeout: 10_000,
      intervals: [150],
    })
    .toBeGreaterThan(10);
  await expect(play, "and the show ends by itself").toBeVisible({ timeout: 10_000 });
  await click(board, PAPER);
  expect(await selection(page)).toEqual([]);
  await painted(page);
  const atRest = await inkNow(page, scene, seed, beyond, [there, drawnArm]);
  expect(atRest.within[0], "at rest again: nothing is up where it reached").toBe(0);
  expect(atRest.within[1], "and the arm lies as it was drawn").toBeGreaterThan(80);

  // The same show, moment by moment. From the first ink of the arm to long after: no ink
  // out past the body has come off it — not while the forearm is still being drawn on
  // the end of an upper arm that has already risen.
  const [plan] = await page.evaluate(() => window.__drawEngine!.scenePlan());
  const drawnAt = plan!.drawMs;
  let armAt: number | null = null;
  for (let t = 0; t <= drawnAt + 1600; t += 50) {
    await show(page, frame!.id, t);
    const now = await inkNow(page, scene, seed, beyond);
    if (now.zone > 0) armAt ??= t;
    expect(now.loose, `at ${t} ms: ink that has come off the arm`).toBe(0);
  }
  expect(armAt, "the arm is drawn in the course of the scene").not.toBeNull();
  expect(armAt!, "after the body and the head").toBeGreaterThan(300);

  // Drawn, and the acts done: the arm is up, where it reached; the legs are on opposite
  // beats — when one foot is out the other is in, so how far apart they stand comes and
  // goes; and the mouth opens and shuts.
  const feet = { x: 520, y: 575, width: 160, height: 35 };
  const lips = around(MOUTH, 14);
  const spread: number[] = [];
  const said: number[] = [];
  for (let t = drawnAt + 600; t <= drawnAt + 2400; t += 75) {
    await show(page, frame!.id, t);
    const now = await inkNow(page, scene, seed, beyond, [there, drawnArm, lips]);
    expect(now.within[0], `at ${t} ms the arm is up where it reached`).toBeGreaterThan(10);
    expect(now.within[1], `at ${t} ms nothing of it lies where it was drawn`).toBe(0);
    said.push(now.within[2]!);
    spread.push(
      await page.evaluate(({ x, y, width, height }) => {
        const canvas = document.querySelector("canvas")!;
        const ratio = canvas.width / canvas.getBoundingClientRect().width;
        const image = canvas
          .getContext("2d")!
          .getImageData(x * ratio, y * ratio, width * ratio, height * ratio);
        let [least, most] = [Infinity, -Infinity];
        for (let at = 0; at < image.data.length; at += 4) {
          const [r, g, b, a] = image.data.subarray(at, at + 4);
          if (!(a! > 128 && r! < 170 && g! < 170 && b! < 170)) continue;
          const column = (at / 4) % image.width;
          [least, most] = [Math.min(least, column), Math.max(most, column)];
        }
        return Math.round((most - least) / ratio);
      }, feet),
    );
  }
  expect(
    Math.max(...spread) - Math.min(...spread),
    `the feet step apart and together (${spread.join(", ")})`,
  ).toBeGreaterThan(25);
  expect(
    Math.max(...said) - Math.min(...said),
    `the mouth opens and shuts (${said.join(", ")})`,
  ).toBeGreaterThan(8);
  await rest(page);
});

/** Where the dark ink of a place on the canvas is: its four edges, or `null` for none. */
function inkBox(
  page: Page,
  place: Box,
): Promise<{ left: number; right: number; top: number; bottom: number } | null> {
  return page.evaluate((place) => {
    const canvas = document.querySelector("canvas")!;
    const ratio = canvas.width / canvas.getBoundingClientRect().width;
    const [width, height] = [Math.round(place.width * ratio), Math.round(place.height * ratio)];
    const image = canvas
      .getContext("2d")!
      .getImageData(Math.round(place.x * ratio), Math.round(place.y * ratio), width, height);
    let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let at = 0; at < image.data.length; at += 4) {
      const [r, g, b, a] = image.data.subarray(at, at + 4);
      if (!(a! > 128 && r! < 170 && g! < 170 && b! < 170)) continue;
      const [x, y] = [(at / 4) % width, Math.floor(at / 4 / width)];
      [left, right] = [Math.min(left, x), Math.max(right, x + 1)];
      [top, bottom] = [Math.min(top, y), Math.max(bottom, y + 1)];
    }
    if (right < left) return null;
    return {
      left: place.x + left / ratio,
      right: place.x + right / ratio,
      top: place.y + top / ratio,
      bottom: place.y + bottom / ratio,
    };
  }, place);
}

test("a figure drawn by hand walks to a click: its legs step only while its body travels, and it stands there as it was drawn", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const FRAME = { x: 440, y: 180, width: 660, height: 450 };
  const BODY = { x: 560, y: 380, rx: 40, ry: 70 };
  // On the body's line, at its foot: where each leg is drawn from.
  const HIPS = [
    { x: 548, y: 446 },
    { x: 572, y: 446 },
  ] as const;
  const FEET = [
    { x: 546, y: 560 },
    { x: 574, y: 560 },
  ] as const;
  // Where the body is told to go: as high as it is, and well to the right.
  const THERE = { x: 900, y: 380 };
  const PAPER = { x: 760, y: 250 };

  const board = await openBoard(page, "rig-by-hand");

  // 1. A scene: the Frame tool, dragged.
  await pickTool(page, "Frame");
  await drag(board, [
    { x: FRAME.x, y: FRAME.y },
    { x: FRAME.x + FRAME.width / 2, y: FRAME.y + FRAME.height / 2 },
    { x: FRAME.x + FRAME.width, y: FRAME.y + FRAME.height },
  ]);
  const frame = (await sceneElements(page)).find((element) => element.type === "frame");
  expect(frame, "a frame was drawn").toBeDefined();

  // 2. Draw: a body, a loop; and two legs, each from the hip down.
  await takePen(page);
  await drag(board, loop(BODY.x, BODY.y, BODY.rx, BODY.ry));
  await drag(board, line(HIPS[0], FEET[0], 30));
  await drag(board, line(HIPS[1], FEET[1], 30));
  const drawn = await strokes(page);
  expect(drawn.length, "a body and two legs").toBe(3);
  const [body, legOne, legTwo] = drawn;

  // 3. Select. Each leg in turn: click it, "Choose it", click its hip — the end of
  //    it that is on the body — and be done: Esc for the one, a click on the paper for
  //    the other. Then its preset: Walks, and Walks, other leg.
  await pickTool(page, "Select");
  const legs = [
    { leg: legOne!, hip: HIPS[0], foot: FEET[0], walk: "Walks", done: "Escape" },
    { leg: legTwo!, hip: HIPS[1], foot: FEET[1], walk: "Walks, other leg", done: "paper" },
  ] as const;
  for (const { leg, hip, foot, walk, done } of legs) {
    await click(board, { x: (hip.x + foot.x) / 2, y: 510 });
    expect(await selection(page), "a leg, by a click on it").toEqual([leg.id]);
    await button(page, "Choose it").click();
    await expect(hint(page)).toHaveText("Click where it turns — Esc to cancel");
    await click(board, hip);
    await expect(
      hint(page),
      "the hip is the end of the stroke: the board asks whether there is a knee",
    ).toHaveText("It turns at that end. Click the next place it turns — Esc to finish");
    if (done === "Escape") await page.keyboard.press("Escape");
    else await click(board, PAPER);
    await expect(hint(page)).toHaveCount(0);
    expect(await selection(page), "the leg is still what is selected").toEqual([leg.id]);
    await expect(rows(page, "Where it turns")).toContainText("attached to the stroke under it");
    await preset(page, walk).click();
    // The rows under the preset say what it wrote, and any of it can be changed.
    await expect(
      pick(rows(page, "How it bends"), "Not at all"),
      "a leg does not bend",
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      rows(page, "What it keeps doing").getByRole("checkbox", {
        name: "Only while it is going somewhere",
      }),
      "and steps only while it is going somewhere",
    ).toBeChecked();
  }
  expect((await strokes(page)).length, "nothing was cut: a leg here has no knee").toBe(3);

  // 4. The body: "+ Add a gesture"; After 1.5 s, so that it sets off once the legs are
  //    drawn — an act counts from when its own thing arrived, and the body is drawn
  //    first; over 2 s; then "Move it to…" and a click where it is to go.
  await click(board, { x: BODY.x - BODY.rx, y: BODY.y });
  expect(await selection(page), "the body, by a click on its line").toEqual([body!.id]);
  await button(page, "+ Add a gesture").click();
  const act = rows(page, "Gesture 1");
  await act.getByLabel("After, in seconds").fill("1.5");
  await act.getByLabel("After, in seconds").press("Enter");
  await act.getByLabel("Over, in seconds").fill("2");
  await act.getByLabel("Over, in seconds").press("Enter");
  await pick(act, "Move it to…").click();
  await expect(hint(page)).toHaveText("Click where it goes — Esc to cancel");
  await click(board, THERE);
  await expect(hint(page)).toHaveCount(0);
  await expect.poll(async () => (await strokes(page))[0]!.acts?.[0]?.dx ?? 0).not.toBe(0);

  // The document: two legs pinned to the body at their hips, walking on opposite beats;
  // and one act on the body that puts its middle on the click.
  const [walker, one, other] = await strokes(page);
  expect([one!.joint?.to, other!.joint?.to], "both legs are pinned to the body").toEqual([
    body!.id,
    body!.id,
  ]);
  for (const [index, leg] of [one!, other!].entries()) {
    const hip = jointOf(leg);
    expect(
      Math.hypot(hip.x - HIPS[index]!.x, hip.y - HIPS[index]!.y),
      "its hip is where it was clicked",
    ).toBeLessThan(6);
  }
  expect(one!.motion, "Walks").toEqual([{ kind: "swing", stiff: true, going: true }]);
  expect(other!.motion, "Walks, other leg").toEqual([
    { kind: "swing", offset: 0.5, stiff: true, going: true },
  ]);
  expect(walker!.joint, "the body has no joint: its place is its middle").toBeUndefined();
  const moved = walker!.acts![0]!;
  expect([moved.at, moved.over], "after 1.5 s, over 2 s").toEqual([1500, 2000]);
  const middle = { x: walker!.x + walker!.width / 2, y: walker!.y + walker!.height / 2 };
  // An act's distance is in the units of the thing that makes it (`rig.md`, `dx`), which for
  // one drawn in a scene are pixels of the video.
  const unit = walker!.sizeScale ?? 1;
  const [across, down] = [(moved.dx ?? 0) * unit, (moved.dy ?? 0) * unit];
  expect(
    Math.hypot(middle.x + across - THERE.x, middle.y + down - THERE.y),
    `the act puts its middle on the click: ${across} across and ${down} down from ${middle.x}, ${middle.y}`,
  ).toBeLessThan(1);
  expect(across, "which is a long way to the right").toBeGreaterThan(300);
  expect(
    (await strokes(page)).map((each) => each.enter),
    "every entrance is as it came",
  ).toEqual([undefined, undefined, undefined]);

  // Shown at once: the body is drawn where it was sent, in its frame, and the legs with
  // it. The next press on the board lets that pose go.
  const inside = {
    x: FRAME.x + 12,
    y: FRAME.y + 12,
    width: FRAME.width - 24,
    height: FRAME.height - 24,
  };
  // Three strips across the scene, at the height of: the body, above its hips; the
  // legs half way down; and the feet.
  const strip = (top: number, bottom: number): Box => ({
    x: inside.x,
    y: top,
    width: inside.width,
    height: bottom - top,
  });
  const bodyStrip = strip(BODY.y - BODY.ry - 14, HIPS[0].y - 10);
  const kneeStrip = strip(HIPS[0].y + 45, HIPS[0].y + 65);
  const feetStrip = strip(FEET[0].y - 30, FEET[0].y + 10);
  await painted(page);
  const posed = await inkBox(page, bodyStrip);
  expect(
    Math.abs((posed!.left + posed!.right) / 2 - THERE.x),
    "shown at once where it was sent",
  ).toBeLessThan(4);

  // 5. "Play this scene", at the foot of the section — straight away: the body is still
  //    selected and still shown where it was sent, and Play lets that pose go. The
  //    figure is drawn, sets off, and is seen to arrive — the scene is not over before
  //    what happens once in it has happened — and then the board is the drawing again.
  expect(await selection(page), "the click that sent it left it selected").toEqual([body!.id]);
  const play = button(page, "Play this scene");
  await play.click();
  await expect(button(page, "Stop"), "the button stops it while it plays").toBeVisible();
  await expect
    .poll(
      async () => {
        const now = await inkBox(page, bodyStrip);
        return now ? Math.round(Math.abs((now.left + now.right) / 2 - THERE.x)) : -1;
      },
      {
        message: "played: the body gets to where it was sent before the scene is over",
        timeout: 12_000,
        intervals: [50],
      },
    )
    .toBeLessThan(4);
  await expect(play, "and the show ends by itself").toBeVisible({ timeout: 10_000 });
  // A press on the bare paper lets go of the selection, and the section goes with it:
  // Play is there for a thing that is selected (the note under step 5 of the guide).
  await click(board, PAPER);
  expect(await selection(page)).toEqual([]);
  await expect(play, "nothing selected: no Animate section, and no Play").toHaveCount(0);
  await painted(page);

  // As it is drawn: where its body is, and where its legs are at two heights.
  const still = {
    body: (await inkBox(page, bodyStrip))!,
    knees: (await inkBox(page, kneeStrip))!,
    feet: (await inkBox(page, feetStrip))!,
  };
  expect(
    Math.abs((still.body.left + still.body.right) / 2 - BODY.x),
    "at rest again: the body is where it was drawn",
  ).toBeLessThan(4);
  const sameAs = (
    now: { left: number; right: number } | null,
    then: { left: number; right: number },
    shifted: number,
    by = 2,
  ) =>
    now !== null &&
    Math.abs(now.left - then.left - shifted) <= by &&
    Math.abs(now.right - then.right - shifted) <= by;

  // The same show, moment by moment (`setPlayback`, the call the player makes).
  const [plan] = await page.evaluate(() => window.__drawEngine!.scenePlan());
  expect(
    plan!.drawMs + plan!.holdMs,
    "the scene lasts until the walk is done: 1.5 s and 2 s after the body arrived",
  ).toBeGreaterThan(3500);
  const moments: {
    t: number;
    body: Awaited<ReturnType<typeof inkBox>>;
    knees: Awaited<ReturnType<typeof inkBox>>;
    feet: Awaited<ReturnType<typeof inkBox>>;
  }[] = [];
  for (let t = 0; t <= plan!.drawMs + 1500 + 2000 + 1200; t += 50) {
    await show(page, frame!.id, t);
    moments.push({
      t,
      body: await inkBox(page, bodyStrip),
      knees: await inkBox(page, kneeStrip),
      feet: await inkBox(page, feetStrip),
    });
  }
  await rest(page);

  // It is drawn where it stands, legs and all, and stands there a moment before it sets
  // off. (A leg begins its first step a few frames before the body has gone a pixel:
  // an act eases in.)
  const leaves = moments.findIndex(
    ({ t, body }) => t >= plan!.drawMs && !sameAs(body, still.body, 0, 1),
  );
  expect(leaves, "the body sets off after all of it is drawn").toBeGreaterThan(0);
  const setOff = moments[leaves - 1]!;
  const standing = moments.filter(({ t }) => t >= plan!.drawMs && t <= setOff.t - 150);
  expect(
    standing.length,
    `it stands whole before it sets off: drawn by ${plan!.drawMs} ms, off at ${setOff.t}`,
  ).toBeGreaterThan(2);
  const edges = (box: { left: number; right: number } | null) =>
    box ? `${Math.round(box.left)} to ${Math.round(box.right)}` : "nothing";
  for (const { t, body, knees, feet } of standing) {
    expect(sameAs(body, still.body, 0, 1), `at ${t} ms it stands where it was drawn`).toBe(true);
    expect(
      sameAs(feet, still.feet, 0),
      `at ${t} ms, standing: its feet are as drawn (${edges(feet)}, drawn ${edges(still.feet)})`,
    ).toBe(true);
    expect(
      sameAs(knees, still.knees, 0),
      `at ${t} ms, standing: its legs are as drawn (${edges(knees)}, drawn ${edges(still.knees)})`,
    ).toBe(true);
  }
  // It ends on the click, and stays.
  const last = moments.map(({ body }) => !sameAs(body, still.body, across, 1)).lastIndexOf(true);
  const arrived = moments[last + 1];
  expect(arrived, "the body ends where it was sent, and stays").toBeDefined();
  expect(
    Math.abs((arrived!.body!.left + arrived!.body!.right) / 2 - THERE.x),
    "on the click, across",
  ).toBeLessThan(4);
  expect(
    Math.abs(arrived!.body!.top - still.body.top - down),
    "and as high as the click",
  ).toBeLessThan(2);
  expect(
    arrived!.t - setOff.t,
    `the walk is the act: ${setOff.t} to ${arrived!.t} ms`,
  ).toBeGreaterThan(1200);
  expect(arrived!.t - setOff.t).toBeLessThanOrEqual(2050);

  // While it travels its feet step: apart and together, more than once. Nothing told
  // them when: they are pinned to the body and it is the body that goes.
  const wide = still.feet.right - still.feet.left;
  const widths = moments
    .filter(({ t }) => t > setOff.t && t < arrived!.t)
    .map(({ feet }) => (feet ? feet.right - feet.left : 0));
  let [strides, together] = [0, true];
  for (const width of widths) {
    if (together && width > wide + 15) [strides, together] = [strides + 1, false];
    else if (!together && width < wide + 6) together = true;
  }
  expect(
    strides,
    `its feet go apart and together as it goes (${widths.map(Math.round).join(" ")}, of ${Math.round(wide)} standing)`,
  ).toBeGreaterThanOrEqual(2);
  expect(Math.max(...widths), "a real stride").toBeGreaterThan(wide + 40);

  // And only while it travels. Once it is there its legs are where a figure drawn at
  // rest and shifted by the act would have them: at the knees and at the feet, to two
  // pixels — a leg still a degree into its swing is two off at the foot. (The body is
  // within a pixel of its place a few frames before the act is done, as it eases out;
  // the legs come to rest with the act.)
  const there = moments.filter(({ t }) => t >= arrived!.t + 150);
  expect(there.length, "moments after it arrived").toBeGreaterThan(10);
  for (const { t, body, knees, feet } of there) {
    expect(sameAs(body, still.body, across, 1), `at ${t} ms the body stays`).toBe(true);
    expect(
      sameAs(feet, still.feet, across),
      `at ${t} ms its feet are as drawn, moved ${Math.round(across)} (${edges(feet)}, drawn ${edges(still.feet)})`,
    ).toBe(true);
    expect(
      sameAs(knees, still.knees, across),
      `at ${t} ms its legs are as drawn, moved ${Math.round(across)} (${edges(knees)}, drawn ${edges(still.knees)})`,
    ).toBe(true);
  }
});
