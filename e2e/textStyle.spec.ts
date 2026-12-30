import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  openBoard,
  patchedElements,
  rectangleElement,
  sceneElements,
  type Board,
  type SceneElement,
} from "./board.ts";
import { editor } from "./textBoard.ts";
import { squareFace } from "./squareFont.ts";

/**
 * How heavy a text's letters are, how far apart and how wide (`docs/reference/text.md` ›
 * Weight, spacing and width): the panel's rows, and that the board, the editor, the SVG
 * opened alone and the PNG draw the same letters.
 *
 * Measured on a font of solid squares put in Helvetica's place (`squareFont.ts`): at 100px
 * a square is 60px across and the next starts 100px on, so a gap is a number and not a
 * judgement. The two real faces are at the end.
 */

const panel = (page: Page) => page.getByRole("complementary", { name: "Style inspector" });

const WORDS = { x: 0, y: 0, width: 300, height: 115 };

function words(more: Record<string, unknown> = {}): SceneElement {
  return {
    ...rectangleElement("words", 0, 0),
    ...WORDS,
    type: "text",
    text: "aaa",
    originalText: "aaa",
    fontSize: 100,
    fontFamily: 2,
    lineHeight: 1.15,
    strokeColor: "#000000",
    ...more,
  } as unknown as SceneElement;
}

const AT = { x: 460, y: 300 };

/** Two frames later: what was asked for is on the canvas. */
const painted = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );

/** Puts `element` on the board in place of what is there, laid out in the faces there are. */
async function show(page: Page, element: SceneElement, face = "Helvetica"): Promise<void> {
  await page.evaluate(
    async ({ scene, at, font }) => {
      await document.fonts.load(font, "Harbour lights");
      const engine = window.__drawEngine as unknown as {
        loadScene(json: string): boolean;
        fontsLoaded(): void;
        camera: { x: number; y: number; scale: number };
        panBy(dx: number, dy: number): void;
      };
      engine.loadScene(scene);
      engine.fontsLoaded();
      engine.panBy(at.x - engine.camera.x, at.y - engine.camera.y);
    },
    {
      scene: JSON.stringify({ type: "osidraw", version: 1, elements: [element] }),
      at: AT,
      font: `100px ${face}`,
    },
  );
  await painted(page);
  expect(await page.evaluate(() => window.__drawEngine!.camera)).toEqual({ ...AT, scale: 1 });
}

/** Opens a board of `element` at 100 %, the squares in, and its corner at {@link AT}. */
async function open(page: Page, element: SceneElement): Promise<Board> {
  const board = await openBoard(page, "text-style", { scene: [element] });
  await page.addStyleTag({ content: squareFace("Helvetica") });
  await show(page, element);
  return board;
}

/** A stretch of ink along a line of pixels: where it starts, and how long it is. */
type Run = [number, number];

/**
 * The ink along the row `y` of a picture, from `x`, as runs: each pixel counts for as much
 * of it as is inked, so an edge between two pixels is where it is.
 */
function runsIn(page: Page, picture: string, at: { x: number; y: number }): Promise<Run[]> {
  return page.evaluate(
    async ({ picture, at }) => {
      const image = new Image();
      image.src = picture;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0);
      const { data } = ctx.getImageData(at.x, at.y, Math.min(700, canvas.width - at.x), 1);
      const runs: [number, number][] = [];
      let open = false;
      for (let i = 0; i < data.length / 4; i += 1) {
        const ink = 1 - data[i * 4]! / 255;
        if (ink < 0.02) {
          open = false;
          continue;
        }
        if (!open) runs.push([i + 1 - ink, 0]);
        open = true;
        runs.at(-1)![1] += ink;
      }
      return runs.map(([start, length]) => [
        Math.round(start * 10) / 10,
        Math.round(length * 10) / 10,
      ]) as [number, number][];
    },
    { picture, at },
  );
}

/** The row the squares are measured on: through the middle of them, from the box's left. */
const ROW = 60;

const canvasPicture = (page: Page) =>
  page.evaluate(() => document.querySelector("canvas")!.toDataURL());

async function onTheBoard(page: Page): Promise<Run[]> {
  // The board is not white: read against its own paper.
  const runs = await runsIn(page, await canvasPicture(page), { x: AT.x - 20, y: AT.y + ROW });
  return runs.map(([start, length]) => [Math.round((start - 20) * 10) / 10, length]);
}

function expectRuns(found: Run[], wanted: Run[], what: string, by = 1): void {
  expect(found.length, `${what}: ${JSON.stringify(found)}`).toBe(wanted.length);
  for (const [index, [start, length]] of wanted.entries()) {
    expect(Math.abs(found[index]![0] - start), `${what}: ${JSON.stringify(found)}`).toBeLessThan(
      by,
    );
    expect(Math.abs(found[index]![1] - length), `${what}: ${JSON.stringify(found)}`).toBeLessThan(
      by,
    );
  }
}

/** The exported SVG as a picture of its own: nothing of the page's fonts is in it. */
async function svgPicture(page: Page): Promise<string> {
  const svg = await page.evaluate(() => window.__drawEngine!.exportSvg()!);
  // The squares stand in for a system font, which a file names and does not carry.
  const drawn = svg.replace(
    '<style class="style-fonts">',
    `<style class="style-fonts">${squareFace("Helvetica")}`,
  );
  return `data:image/svg+xml;base64,${Buffer.from(drawn).toString("base64")}`;
}

/** Where the drawing starts in an exported picture: the padding round it. */
const PADDING = 10;

const pngPicture = (page: Page) =>
  page.evaluate(async () => {
    const blob = (await window.__drawEngine!.exportPng({ scale: 1 }))!;
    return new Promise<string>((done) => {
      const reader = new FileReader();
      reader.onload = () => done(reader.result as string);
      reader.readAsDataURL(blob);
    });
  });

const CASES: ReadonlyArray<{ name: string; more: Record<string, unknown>; runs: Run[] }> = [
  {
    name: "a plain text",
    more: {},
    runs: [
      [0, 60],
      [100, 60],
      [200, 60],
    ],
  },
  {
    // 10 % of 100px after each letter.
    name: "a spaced one",
    more: { letterSpacing: 0.1 },
    runs: [
      [0, 60],
      [110, 60],
      [220, 60],
    ],
  },
  {
    name: "one at half its width",
    more: { squeeze: 0.5 },
    runs: [
      [0, 30],
      [50, 30],
      [100, 30],
    ],
  },
  {
    // Five steps past the one weight it has: a stroke of 7.5px, half of it outside.
    name: "a thickened one",
    more: { fontWeight: 900 },
    runs: [
      [-3.75, 67.5],
      [96.25, 67.5],
      [196.25, 67.5],
    ],
  },
  {
    name: "all three at once",
    more: { fontWeight: 900, letterSpacing: 0.1, squeeze: 0.5 },
    runs: [
      [-1.9, 33.75],
      [53.1, 33.75],
      [108.1, 33.75],
    ],
  },
];

for (const { name, more, runs } of CASES) {
  test(`${name} is the same letters on the board, while it is typed, in the SVG and in the PNG`, async ({
    page,
  }) => {
    const board = await open(page, words(more));
    // The board's paper is white here, as an export's is.
    expectRuns(await onTheBoard(page), runs, "the board");

    const fromFile = async (picture: string) => {
      const found = await runsIn(page, picture, { x: 0, y: PADDING + ROW });
      return found.map(([start, length]): Run => [start - PADDING, length]);
    };
    expectRuns(await fromFile(await svgPicture(page)), runs, "the SVG");
    expectRuns(await fromFile(await pngPicture(page)), runs, "the PNG");

    // Being typed, the canvas leaves it out and the editor is the only copy of it.
    // Opened by a double click: Enter also flies the camera to what it opens.
    await page.mouse.dblclick(board.box.x + AT.x + 25, board.box.y + AT.y + ROW);
    await expect(editor(board)).toBeFocused();
    await page.keyboard.press("End");
    await painted(page);
    const shot = await page.screenshot({ caret: "hide" });
    const typed = await runsIn(page, `data:image/png;base64,${shot.toString("base64")}`, {
      x: board.box.x + AT.x - 20,
      y: board.box.y + AT.y + ROW,
    });
    expectRuns(
      typed.slice(0, runs.length).map(([start, length]): Run => [start - 20, length]),
      runs,
      "the editor",
      1.5,
    );
  });
}

test("a thickened text at half strength is one even tone", async ({ page }) => {
  await open(page, words());
  const tones = async (more: Record<string, unknown>) => {
    await show(page, words({ fontWeight: 900, ...more }));
    // Two pixels inside the square's own edge, where the stroke lies over the fill, and
    // two outside it, where there is only stroke; and the middle, only fill.
    return page.evaluate(
      ({ at, row }) => {
        const ctx = document.querySelector("canvas")!.getContext("2d")!;
        const tone = (x: number) => ctx.getImageData(at.x + x, at.y + row, 1, 1).data[0]!;
        return [tone(30), tone(58), tone(61)];
      },
      { at: AT, row: ROW },
    );
  };
  for (const more of [{ opacity: 50 }, { strokeColor: "#00000080" }]) {
    const [fill, both, stroke] = await tones(more);
    const what = `${JSON.stringify(more)}: ${fill}, ${both}, ${stroke}`;
    expect(fill, what).toBeGreaterThan(110);
    expect(fill, what).toBeLessThan(145);
    expect(Math.abs(both! - fill!), what).toBeLessThanOrEqual(2);
    expect(Math.abs(stroke! - fill!), what).toBeLessThanOrEqual(2);
  }
});

test("the three rows set, show and undo, and a drag of a slider is one step", async ({ page }) => {
  await open(page, words());
  await page.evaluate(() => window.__drawEngine!.select(["words"]));
  const rows = panel(page);
  await expect(rows.getByText("Weight — Normal", { exact: true })).toBeVisible();
  await expect(rows.getByText("Letter spacing — 0%", { exact: true })).toBeVisible();
  await expect(rows.getByText("Letter width — 100%", { exact: true })).toBeVisible();
  const note = rows.getByText("Drawn thicker: this font has one weight.");
  await expect(note).toHaveCount(0);

  const read = async () => {
    const [found] = await sceneElements(page);
    const { fontWeight, letterSpacing, squeeze } = found as unknown as Record<string, number>;
    return { fontWeight, letterSpacing, squeeze };
  };
  const spacing = rows.getByRole("slider", { name: "Letter spacing" });
  // From nothing to the far end and back to a tenth: one drag, one step.
  const track = (await spacing.boundingBox())!;
  const along = (share: number) =>
    [track.x + track.width * share, track.y + track.height / 2] as const;
  await page.mouse.move(...along(0.1));
  await page.mouse.down();
  await page.mouse.move(...along(0.95), { steps: 8 });
  // The squares, without the thin lines of the frame round what is selected.
  const second = async () =>
    (await onTheBoard(page)).filter(([, length]) => length > 20).map(([start]) => start)[1] ?? 0;
  await expect.poll(second, "shown as it is dragged").toBeGreaterThan(140);
  await page.mouse.move(...along(0.4), { steps: 8 });
  await page.mouse.up();
  const kept = (await read()).letterSpacing!;
  expect(kept).toBeGreaterThan(0.1);
  expect(kept).toBeLessThan(0.25);
  await expect(rows.getByText(/^Letter spacing — 1\d%$/)).toBeVisible();
  await page.getByRole("application").focus();
  await page.keyboard.press("Control+z");
  expect(await read()).toEqual({});

  // Typed, as far as the board stores and no further.
  await page.evaluate(() => window.__drawEngine!.select(["words"]));
  const width = rows.getByLabel("Letter width, in percent");
  await width.fill("300");
  await width.press("Enter");
  expect((await read()).squeeze).toBe(2);
  await expect(width).toHaveValue("200");
  const weight = rows.getByLabel("Weight, from 400 to 900");
  await weight.fill("700");
  await weight.press("Enter");
  await expect(rows.getByText("Weight — Bold", { exact: true })).toBeVisible();
  await expect(note).toBeVisible();
  // Lighter than the face goes is the lightest it goes, and the row says so: a field that
  // only went back to its number looked as if nothing had been typed.
  await weight.fill("100");
  await weight.press("Enter");
  await expect(weight).toHaveValue("400");
  await expect(note).toHaveCount(0);
  const refused = rows.getByText("This font goes no lighter than 400.", { exact: true });
  await expect(refused).toBeVisible();
  await weight.fill("500");
  await weight.press("Enter");
  await expect(refused, "until something is typed that it can be").toHaveCount(0);
  await weight.fill("400");
  await weight.press("Enter");
  expect(await read()).toEqual({ squeeze: 2 });
  await expect
    .poll(async () => (await patchedElements(page)).at(-1), "and it is saved")
    .toMatchObject({ squeeze: 2 });
});

for (const form of [
  {
    name: "a tablet",
    use: { viewport: { width: 820, height: 1180 }, hasTouch: true },
    rows: async (page: Page) => {
      const column = page.getByRole("complementary", { name: "Style panel" });
      await column.getByRole("button", { name: "Text properties", exact: true }).tap();
      return page.getByRole("dialog", { name: "Text properties", exact: true });
    },
  },
  {
    name: "a phone",
    use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
    rows: async (page: Page) => {
      const strip = page.getByRole("toolbar", { name: "Shape actions" });
      await strip.getByRole("button", { name: "Text properties", exact: true }).tap();
      return page.getByRole("dialog", { name: "Text properties", exact: true });
    },
  },
]) {
  test.describe(form.name, () => {
    test.use(form.use);

    test("has the three rows with the text's others, and the last of them can still be reached", async ({
      page,
    }) => {
      await openBoard(page, "text-style", { scene: [words()] });
      await page.evaluate(() => window.__drawEngine!.select(["words"]));
      const rows = await form.rows(page);
      const typed = async (name: string, value: string) => {
        const field = rows.getByLabel(name);
        await field.tap();
        await field.fill(value);
        await field.press("Enter");
      };
      await typed("Weight, from 400 to 900", "700");
      await typed("Letter spacing, in percent of the size", "4");
      await typed("Letter width, in percent", "90");
      expect((await sceneElements(page))[0]).toMatchObject({
        fontWeight: 700,
        letterSpacing: 0.04,
        squeeze: 0.9,
      });
      await expect(rows.getByRole("slider", { name: "Letter width" })).toHaveValue("90");
      await rows.getByRole("button", { name: "Wrap", exact: true }).tap();
      expect((await sceneElements(page))[0]).toMatchObject({ autoResize: false });
    });
  });
}

/** How much darker than paper a picture is, in whole black pixels, and its box's width. */
async function inkOf(page: Page, picture: string): Promise<{ ink: number; width: number }> {
  return page.evaluate(async (source) => {
    const image = new Image();
    image.src = source;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let ink = 0;
    let left = Infinity;
    let right = -Infinity;
    for (let i = 0; i < data.length; i += 4) {
      const dark = 1 - data[i]! / 255;
      ink += dark;
      if (dark > 0.5) {
        const x = (i / 4) % canvas.width;
        left = Math.min(left, x);
        right = Math.max(right, x);
      }
    }
    return { ink, width: right - left };
  }, picture);
}

test("Oswald at 700 is its own bold, League Gothic is squeezed, and the file has both as the board has", async ({
  page,
}) => {
  const title = (more: Record<string, unknown>) =>
    words({ text: "Harbour lights", originalText: "Harbour lights", width: 600, ...more });
  await open(page, title({}));
  const measured = async (more: Record<string, unknown>, face: string) => {
    await show(page, title(more), face);
    const svg = await page.evaluate(() => window.__drawEngine!.exportSvg()!);
    return {
      png: await inkOf(page, await pngPicture(page)),
      svg: await inkOf(
        page,
        `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`,
      ),
      box: (await sceneElements(page))[0]!.width,
    };
  };
  const oswald = { fontFamily: 60, lineHeight: 1.48 };
  const regular = await measured(oswald, "Oswald");
  const bold = await measured({ ...oswald, fontWeight: 700 }, "Oswald");
  // The face's own bold is wider as well as heavier; a stroke round the regular is not.
  expect(bold.box / regular.box).toBeGreaterThan(1.05);
  expect(bold.png.ink / regular.png.ink).toBeGreaterThan(1.35);

  const gothic = { fontFamily: 61, lineHeight: 1.2 };
  const whole = await measured(gothic, '"League Gothic"');
  const narrow = await measured({ ...gothic, squeeze: 0.8 }, '"League Gothic"');
  expect(narrow.box / whole.box).toBeCloseTo(0.8, 3);
  expect(narrow.png.width / whole.png.width).toBeCloseTo(0.8, 1);

  for (const [name, { png, svg }] of Object.entries({ regular, bold, whole, narrow })) {
    expect(Math.abs(svg.width - png.width), `${name}: as wide in the file`).toBeLessThanOrEqual(2);
    expect(Math.abs(svg.ink / png.ink - 1), `${name}: as heavy in the file`).toBeLessThan(0.03);
  }
});
