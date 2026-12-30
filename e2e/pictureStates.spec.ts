import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { openBoard, rectangleElement, type SceneElement } from "./board.ts";
import {
  drawnPicture,
  pictureScene,
  planOf,
  regionMarks,
  regionPixels,
  showAt,
  slopedPicture,
  TWO_LINES_PLAN,
} from "./pictures.ts";

/**
 * A picture on its way to being whole (`docs/reference/rendering.md` › "Pictures, ahead of
 * the scene that shows them", `playback.md` › "A picture is drawn in"): one the browser
 * cannot read, one brought in a thousandth of a unit wide, one at half strength over the
 * last tenth of its drawing, and how many are decoded at once.
 *
 * What is decided is the engine's and is tested there (`ci_scene_ready.rs`,
 * `ci_review_show.rs`). Whether a picture was read, and what the canvas makes of a clip and
 * of two layers of the same picture, only a browser says.
 */

const FRAME = { x: 440, y: 190, width: 680, height: 380 };
const BOX = { x: 480, y: 230, width: 600, height: 300 };
/** Bytes that say they are a PNG and are not. */
const NOT_A_PICTURE = "data:image/png;base64,AA==";

interface Polls {
  sceneReady(frameId: string): boolean;
  picturesReady(): boolean;
  clearPlayback(): void;
}

const drawMs = (page: Page) => page.evaluate(() => window.__drawEngine!.scenePlan()[0]!.drawMs);

const ready = (page: Page, scene: string) =>
  page.evaluate((id) => (window.__drawEngine as unknown as Polls).sceneReady(id), scene);

/** How dark one pixel of the board is, 0 to 255, at a place on the page. */
const greyAt = async (page: Page, x: number, y: number) =>
  (await regionPixels(page, { x, y, width: 1, height: 1 }))[0]!;

test("a picture the browser cannot read is a faint box, shown or at rest, and nothing waits for it", async ({
  page,
}) => {
  await openBoard(page, "states", { scene: pictureScene(NOT_A_PICTURE, FRAME, BOX) });
  await expect
    .poll(() => ready(page, "scene"), { message: "a scene waits for a picture that never comes" })
    .toBe(true);
  // The foot of its box: the frame's own border is forty units away.
  const foot = { x: BOX.x + 20, y: BOX.y + BOX.height - 3, width: 400, height: 6 };

  // Painted afresh, now that the browser has given it up: not from a layer it was still
  // on its way in.
  await showAt(page, "scene", (await drawMs(page)) + 1000);
  const shown = await regionMarks(page, foot);
  expect(shown.other, "where the picture should be there is nothing at all").toBeGreaterThan(300);
  await page.evaluate(() => (window.__drawEngine as unknown as Polls).clearPlayback());
  await page.evaluate(() => window.__drawEngine!.panBy(0, 1));
  await expect.poll(async () => (await regionMarks(page, foot)).other).toBeGreaterThan(300);

  expect(
    await page.evaluate(() => (window.__drawEngine as unknown as Polls).picturesReady()),
    "and neither does the gallery's picture",
  ).toBe(true);
});

test("a picture brought in at a great zoom is drawn in as it is at 100%", async ({ page }) => {
  const dataUrl = await slopedPicture(page, { width: 600, height: 300 });
  // The same scene a million times smaller, looked at from a million times nearer.
  const tiny = 1e-6;
  const small = (box: typeof BOX) => ({
    x: box.x * tiny,
    y: box.y * tiny,
    width: box.width * tiny,
    height: box.height * tiny,
  });
  await openBoard(page, "states", { scene: pictureScene(dataUrl, small(FRAME), small(BOX)) });
  await planOf(page);
  await page.evaluate((scale) => {
    const engine = window.__drawEngine!;
    engine.panBy(-engine.camera.x, -engine.camera.y);
    engine.zoomAt(0, 0, scale / engine.camera.scale);
  }, 1 / tiny);
  await expect.poll(() => ready(page, "scene")).toBe(true);

  await showAt(page, "scene", (await drawMs(page)) * 0.45);
  const top = await regionMarks(page, { x: BOX.x + 40, y: BOX.y + 8, width: 520, height: 24 });
  expect(top.other, "the marker has been across the top, and nothing is uncovered").toBe(top.all);
  const foot = await regionMarks(page, { x: BOX.x + 40, y: BOX.y + 268, width: 520, height: 24 });
  expect(foot.paper, "and not yet across the foot").toBe(foot.all);
});

test("a see-through picture is no stronger while the last of it comes up than when it is whole", async ({
  page,
}) => {
  // Ink on white shown at half strength, and ink half see-through on nothing: the plan
  // is the one these two lines have (`TWO_LINES_PLAN`), so its pen has been on the first.
  const line = { from: [60, 60], to: [360, 60], width: 24 } as const;
  const mark = { from: [...line.from], to: [...line.to], width: line.width } as {
    from: [number, number];
    to: [number, number];
    width: number;
  };
  const opaque = await drawnPicture(page, { width: 600, height: 300 }, [mark]);
  const clear = await drawnPicture(
    page,
    { width: 600, height: 300 },
    [{ ...mark, colour: "rgba(30, 30, 30, 0.5)" }],
    [],
    "transparent",
  );
  for (const [name, dataUrl, opacity] of [
    ["at half strength", opaque, 50],
    ["see-through itself", clear, 100],
  ] as const) {
    await openBoard(page, `states-${opacity}`, {
      scene: pictureScene(dataUrl, FRAME, BOX, { opacity, drawPlan: TWO_LINES_PLAN }),
    });
    await expect.poll(() => ready(page, "scene")).toBe(true);
    const draw = await drawMs(page);
    const [x, y] = [BOX.x + 200, BOX.y + 60];
    await showAt(page, "scene", draw + 1000);
    const whole = await greyAt(page, x, y);
    expect(whole, `${name}, setup: half of the ink on white`).toBeGreaterThan(130);
    expect(whole).toBeLessThan(155);
    for (const share of [0.5, 0.89, 0.92, 0.95, 0.98]) {
      await showAt(page, "scene", draw * share);
      const now = await greyAt(page, x, y);
      expect(
        Math.abs(now - whole),
        `${name}: ${now} at ${share} of its drawing, ${whole} when it is whole`,
      ).toBeLessThanOrEqual(3);
    }
  }
});

test("no more than three pictures are decoding at once, whichever scenes were asked for", async ({
  page,
}) => {
  const frame = (id: string, y: number, step: number) => ({
    ...rectangleElement(id, 0, y),
    type: "frame",
    width: 900,
    height: 200,
    name: id,
    pathStep: step,
  });
  const scene: unknown[] = [];
  for (const [step, id] of ["one", "two", "three"].entries()) {
    // Far from the board on screen, and from one another: the painter asks for none.
    const y = 20_000 * (step + 1);
    scene.push(frame(id, y, step));
    for (let index = 0; index < 5; index += 1) {
      scene.push({
        ...rectangleElement(`${id}-${index}`, 20 + index * 170, y + 20),
        type: "image",
        width: 150,
        height: 80,
        frameId: id,
        dataUrl: await drawnPicture(page, { width: 150, height: 80 }, [
          { from: [10, 10 + index * 5], to: [140, 60], width: 3 + step },
        ]),
        // Its plan is here already, so nobody reads its pixels meanwhile.
        drawPlan: TWO_LINES_PLAN,
      });
    }
  }
  await openBoard(page, "states", { scene: scene as SceneElement[] });
  const begun = await page.evaluate(() => {
    const engine = window.__drawEngine as unknown as Polls;
    const source = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src")!;
    let count = 0;
    Object.defineProperty(HTMLImageElement.prototype, "src", {
      ...source,
      set(this: HTMLImageElement, url: string) {
        count += 1;
        source.set!.call(this, url);
      },
    });
    // One after the other, with nothing decoded between: no picture is done in one task.
    engine.sceneReady("one");
    const first = count;
    engine.sceneReady("three");
    const both = count;
    Object.defineProperty(HTMLImageElement.prototype, "src", source);
    return { first, both };
  });
  expect(begun.first, "setup: a few of the first scene's are begun").toBe(3);
  expect(begun.both, "and no more while those are being decoded").toBe(3);
  await expect.poll(() => ready(page, "three"), { message: "the rest come after them" }).toBe(true);
});

test("a picture let go of leaves none of its handlers behind", async ({ page }) => {
  // The engine's own handlers are counted where the page keeps them: every one it hands to
  // JavaScript is registered here when it is made, and taken off when its memory is freed.
  await page.addInitScript(() => {
    const Real = FinalizationRegistry;
    const counted = window as unknown as { handlers: number };
    counted.handlers = 0;
    window.FinalizationRegistry = class<T> extends Real<T> {
      private readonly counts: boolean;
      constructor(freed: (held: T) => void) {
        super(freed);
        this.counts = String(freed).includes("__wbindgen_destroy_closure");
      }
      override register(target: WeakKey, held: T, token?: WeakKey): void {
        if (this.counts) counted.handlers += 1;
        super.register(target, held, token);
      }
      override unregister(token: WeakKey): boolean {
        if (this.counts) counted.handlers -= 1;
        return super.unregister(token);
      }
    };
  });
  await openBoard(page, "states");
  const dataUrl = await drawnPicture(page, { width: 8, height: 8 }, []);
  const PICTURES = 40;
  /** Shows forty pictures nobody has seen, which is more than are kept once out of sight. */
  const show = async (round: number, url: string) => {
    const elements = Array.from({ length: PICTURES }, (_, i) => ({
      ...rectangleElement(`${round}-${i}`, 300 + (i % 10) * 50, 200 + Math.floor(i / 10) * 50),
      type: "image",
      width: 40,
      height: 40,
      dataUrl: url,
    }));
    await page.evaluate(
      (json) => window.__drawEngine!.loadScene(json),
      JSON.stringify({ type: "osidraw", version: 1, elements }),
    );
    await expect
      .poll(() => page.evaluate(() => (window.__drawEngine as unknown as Polls).picturesReady()))
      .toBe(true);
  };
  const held = () => page.evaluate(() => (window as unknown as { handlers: number }).handlers);
  for (const url of [dataUrl, NOT_A_PICTURE]) {
    for (let round = 0; round < 5; round += 1) {
      await show(url === dataUrl ? round : 10 + round, url);
    }
    // The poll keeps what it asked for; nobody asks any more, and the board is painted anew.
    await page.evaluate(() => {
      (window.__drawEngine as unknown as Polls).clearPlayback();
      window.__drawEngine!.zoomAt(0, 0, 1.001);
    });
    // Two for each picture still kept, and the one frame that may be on its way.
    await expect
      .poll(held, { message: "handlers of pictures that are gone are still held" })
      .toBeLessThanOrEqual(2 * PICTURES + 1);
  }
});

test("a picture let go of before the browser has read it is not heard from again", async ({
  page,
}) => {
  // Its handlers are freed with it. A browser that still called one would throw on the
  // page, which `fixtures.ts` fails the test for. By address, and not as a `data:` URL as
  // every picture on a board is, so that the test says when the browser has read them.
  await openBoard(page, "states");
  const waiting: (() => Promise<void>)[] = [];
  await page.route("**/late/*.svg", (route) => {
    const body = `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>`;
    waiting.push(() => route.fulfill({ contentType: "image/svg+xml", body }));
  });
  /** Shows forty, which is more than are kept once out of sight, and waits for the frame. */
  const show = (of: string, dataUrl: string) =>
    page.evaluate(
      async ({ plain, of, dataUrl }) => {
        const elements = Array.from({ length: 40 }, (_, i) => ({
          ...plain,
          id: `${of}-${i}`,
          type: "image",
          x: 300 + (i % 10) * 50,
          y: 200 + Math.floor(i / 10) * 50,
          width: 40,
          height: 40,
          dataUrl: dataUrl.replace("*", String(i)),
        }));
        window.__drawEngine!.loadScene(JSON.stringify({ type: "osidraw", version: 1, elements }));
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      },
      { plain: rectangleElement("plain"), of, dataUrl },
    );
  await show("late", "/late/*.svg");
  await expect.poll(() => waiting.length, "setup: all are on their way").toBe(40);
  await show("next", await drawnPicture(page, { width: 8, height: 8 }, []));
  await expect
    .poll(() => page.evaluate(() => (window.__drawEngine as unknown as Polls).picturesReady()))
    .toBe(true);
  const read = page.waitForResponse("**/late/39.svg");
  for (const send of waiting) await send();
  await (await read).finished();
  // What the browser has to say of them, it says before the frames after that.
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
});
