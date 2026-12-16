import { expect, test, type Locator, type Page } from "@playwright/test";

/**
 * `mountBoard({ oneInk: true })`: a colour is stored for a light sheet and the canvas draws
 * it through the dark filter under the dark theme (`docs/reference/theme.md`).
 *
 * Read off the canvas's own pixels, one check per kind of colour the painter sets: what is
 * an element's is filtered, what is the theme's or the interface's is not. Each element of
 * the seeded board has a colour of its own, so a count of a colour is a statement about one
 * element. The filter here is written from the CSS definition (`invert(93%)
 * hue-rotate(180deg)`), not taken from the engine, so the two agree only if both are right.
 *
 * Not covered here, and not passed: a peer's mark and name tag (the fixture has no relay, so
 * no peer ever joins). The engine sets both through the plain setters, as it does the laser.
 */

type Rgb = [number, number, number];

const PAPER: Rgb = [40, 44, 52];
const GRID: Rgb = [200, 60, 60];
const ACCENT: Rgb = [60, 200, 60];

const rgbOf = (hex: string): Rgb => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];

/** `invert(93%)` then `hue-rotate(180deg)`, as the Filter Effects spec defines the two. */
function filtered([r, g, b]: Rgb): Rgb {
  const invert = (channel: number): number => channel * 0.07 + (255 - channel) * 0.93;
  const [ir, ig, ib] = [invert(r), invert(g), invert(b)];
  const clamp = (channel: number): number => Math.round(Math.min(255, Math.max(0, channel)));
  return [
    clamp(-0.574 * ir + 1.43 * ig + 0.144 * ib),
    clamp(0.426 * ir + 0.43 * ig + 0.144 * ib),
    clamp(0.426 * ir + 1.43 * ig - 0.856 * ib),
  ];
}

const INK = "#1e1e1e";
const FILL = "#ffc9c9";
const HATCH = "#b2f2bb";
const TEXT = "#e03131";
const PEN = "#2f9e44";
const HOLLOW = "#f08c00";
const SOLID = "#9c36b5";
const NOTE = "#ffec99";
const KEPT = "#f8f9fa";
const HOST_KEPT = "#e7e9ea";

const element = (
  id: string,
  type: string,
  box: [number, number, number, number],
  extra: Record<string, unknown> = {},
): Record<string, unknown> => ({
  id,
  type,
  x: box[0],
  y: box[1],
  width: box[2],
  height: box[3],
  angle: 0,
  strokeColor: INK,
  backgroundColor: "transparent",
  fillStyle: "solid",
  strokeWidth: 4,
  strokeStyle: "solid",
  roughness: 0,
  opacity: 100,
  roundness: null,
  seed: 1,
  groupIds: [],
  version: 1,
  versionNonce: 1,
  updated: 0,
  isDeleted: false,
  ...extra,
});

/** One element per kind of element colour the painter sets, each in a colour of its own. */
const SCENE = [
  element("box", "rectangle", [0, 0, 200, 120], { backgroundColor: FILL }),
  element("hatch", "ellipse", [240, 0, 160, 120], {
    strokeColor: "transparent",
    backgroundColor: HATCH,
    fillStyle: "hachure",
    strokeWidth: 8,
  }),
  // Clear of the style panel, which opens over the left of the board once it is selected.
  element("text", "text", [240, 360, 220, 60], {
    strokeColor: TEXT,
    text: "MMMM",
    originalText: "MMMM",
    fontSize: 48,
  }),
  element("pen", "freedraw", [240, 170, 160, 20], {
    strokeColor: PEN,
    strokeWidth: 8,
    points: [
      [0, 0],
      [40, 12],
      [80, 0],
      [120, 12],
      [160, 0],
    ],
  }),
  element("hollow", "arrow", [0, 260, 200, 0], {
    strokeColor: HOLLOW,
    points: [
      [0, 0],
      [200, 0],
    ],
    endArrowhead: "circle_outline",
  }),
  element("solid", "arrow", [0, 310, 200, 0], {
    strokeColor: SOLID,
    points: [
      [0, 0],
      [200, 0],
    ],
    endArrowhead: "triangle",
  }),
  element("note", "stickynote", [440, 0, 160, 160], { backgroundColor: NOTE }),
  element("frame", "frame", [440, 220, 200, 120], { strokeColor: "#bbbbbb", name: "Frame" }),
  element("picture", "image", [240, 240, 120, 80]),
  element("kept", "rectangle", [680, 0, 80, 80], { strokeColor: KEPT }),
  element("host-kept", "rectangle", [680, 120, 80, 80], { strokeColor: HOST_KEPT }),
];

interface MountOptions {
  theme: "light" | "dark";
  oneInk?: boolean;
  keptInk?: string[];
}

const css = ([r, g, b]: Rgb): string => `rgb(${r}, ${g}, ${b})`;

/** Opens the fixture with `SCENE` already in its store, the grid on, and mounts the board. */
async function openSeeded(page: Page, options: MountOptions): Promise<Locator> {
  await page.addInitScript(() =>
    localStorage.setItem(
      "drawnosaurus:grid",
      JSON.stringify({ enabled: true, size: 20, step: 5, snap: false }),
    ),
  );
  await page.goto("/");
  await page.waitForFunction(() => "__fixtureReady" in window);
  await page.evaluate(
    ({ scene, mount, paper, grid, accent }) => {
      const host = document.getElementById("host");
      host?.style.setProperty("--hydrawn-surface", paper);
      host?.style.setProperty("--hydrawn-line", grid);
      host?.style.setProperty("--hydrawn-accent", accent);
      const fixture = window as never as {
        __store: { boards: Map<string, unknown> };
        __mount: (options: unknown) => void;
      };
      const now = new Date().toISOString();
      fixture.__store.boards.set("fixture", {
        slug: "fixture",
        title: "Fixture board",
        rev: 1,
        bounds: null,
        createdAt: now,
        updatedAt: now,
        thumbnailAt: null,
        scene: { type: "osidraw", version: 1, elements: scene },
      });
      fixture.__mount(mount);
    },
    { scene: SCENE, mount: options, paper: css(PAPER), grid: css(GRID), accent: css(ACCENT) },
  );
  await expect(page.getByRole("application")).toBeVisible();
  const canvas = page.locator("canvas").first();
  await expect(canvas).toBeVisible();
  return canvas;
}

/** How many of the canvas's pixels are each colour, to within `slack` a channel. */
function census(canvas: Locator, colours: Rgb[], slack = 2): Promise<number[]> {
  return canvas.evaluate(
    (node, { colours, slack }) => {
      const surface = node as HTMLCanvasElement;
      const context = surface.getContext("2d");
      if (!context) throw new Error("no 2d context");
      const { data } = context.getImageData(0, 0, surface.width, surface.height);
      const counts = colours.map(() => 0);
      for (let at = 0; at < data.length; at += 4) {
        for (let which = 0; which < colours.length; which += 1) {
          const [r, g, b] = colours[which] as [number, number, number];
          if (
            Math.abs((data[at] ?? 0) - r) <= slack &&
            Math.abs((data[at + 1] ?? 0) - g) <= slack &&
            Math.abs((data[at + 2] ?? 0) - b) <= slack
          ) {
            counts[which] = (counts[which] ?? 0) + 1;
          }
        }
      }
      return counts;
    },
    { colours, slack },
  );
}

/** Where the board's world is on the page: found from the box's own fill, never assumed. */
interface Placed {
  /** Page pixels of a world point. */
  at(x: number, y: number): { x: number; y: number };
  /** The canvas's own pixel at a world point. */
  pixel(x: number, y: number): Promise<Rgb>;
}

async function place(canvas: Locator, fillShown: Rgb): Promise<Placed> {
  const found = await canvas.evaluate((node, [r, g, b]) => {
    const surface = node as HTMLCanvasElement;
    const context = surface.getContext("2d");
    if (!context) throw new Error("no 2d context");
    const { data, width, height } = context.getImageData(0, 0, surface.width, surface.height);
    let [left, top, right, bottom] = [width, height, -1, -1];
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const at = (y * width + x) * 4;
        if (
          Math.abs((data[at] ?? 0) - r) <= 2 &&
          Math.abs((data[at + 1] ?? 0) - g) <= 2 &&
          Math.abs((data[at + 2] ?? 0) - b) <= 2
        ) {
          left = Math.min(left, x);
          right = Math.max(right, x);
          top = Math.min(top, y);
          bottom = Math.max(bottom, y);
        }
      }
    }
    const box = surface.getBoundingClientRect();
    return { left, top, right, bottom, ratio: surface.width / box.width, x: box.x, y: box.y };
  }, fillShown);
  if (found.right < 0) throw new Error("the box's fill is not on the canvas");
  // The fill is the box less half its 4-unit stroke on each side: world 2..198 across.
  const scale = (found.right - found.left + 1) / 196;
  const originX = found.left - 2 * scale;
  const originY = found.top - 2 * scale;
  const canvasPoint = (x: number, y: number): [number, number] => [
    Math.round(originX + x * scale),
    Math.round(originY + y * scale),
  ];
  return {
    at(x, y) {
      const [cx, cy] = canvasPoint(x, y);
      return { x: found.x + cx / found.ratio, y: found.y + cy / found.ratio };
    },
    pixel(x, y) {
      return canvas.evaluate(
        (node, [cx, cy]) => {
          const context = (node as HTMLCanvasElement).getContext("2d");
          if (!context) throw new Error("no 2d context");
          const [r, g, b] = context.getImageData(cx as number, cy as number, 1, 1).data;
          return [r, g, b] as [number, number, number];
        },
        canvasPoint(x, y),
      );
    },
  };
}

const luminance = ([r, g, b]: Rgb): number => {
  const linear = (channel: number): number => {
    const unit = channel / 255;
    return unit <= 0.03928 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
};

const contrast = (a: Rgb, b: Rgb): number => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
};

const destroy = (page: Page): Promise<void> =>
  page.evaluate(() =>
    (window as never as { __board: { destroy(): Promise<void> } }).__board.destroy(),
  );

const setTheme = (page: Page, theme: "light" | "dark"): Promise<void> =>
  page.evaluate(
    (next) =>
      (window as never as { __board: { setTheme(theme: string): void } }).__board.setTheme(next),
    theme,
  );

/** The stored colours of the element kinds, and what the dark sheet shows each as. */
const STORED = [INK, FILL, HATCH, TEXT, PEN, HOLLOW, SOLID, NOTE].map(rgbOf);
const SHOWN = STORED.map(filtered);

test("under the dark theme every element colour is filtered, and nothing of the theme's is", async ({
  page,
}) => {
  const canvas = await openSeeded(page, { theme: "dark", oneInk: true, keptInk: [HOST_KEPT] });

  await expect
    .poll(async () => Math.min(...(await census(canvas, SHOWN))), {
      message: "each element kind is on the canvas in its filtered colour",
    })
    .toBeGreaterThan(20);
  expect(await census(canvas, STORED), "no stored colour is drawn as stored").toEqual(
    STORED.map(() => 0),
  );

  // The theme's own: the paper, the grid. A minor grid line is the grid colour at 0.6
  // over the paper (`paint_grid`).
  const over = (top: Rgb): Rgb =>
    top.map((channel, which) => Math.round(channel * 0.6 + (PAPER[which] ?? 0) * 0.4)) as Rgb;
  const [paper, grid, paperFiltered, gridFiltered] = await census(canvas, [
    PAPER,
    over(GRID),
    filtered(PAPER),
    over(filtered(GRID)),
  ]);
  expect(paper).toBeGreaterThan(100_000);
  expect(grid).toBeGreaterThan(200);
  expect([paperFiltered, gridFiltered]).toEqual([0, 0]);

  // Kept colours are drawn as stored: the board's own former dark ink, and the host's.
  const [kept, hostKept] = await census(canvas, [rgbOf(KEPT), rgbOf(HOST_KEPT)], 0);
  expect(kept).toBeGreaterThan(100);
  expect(hostKept).toBeGreaterThan(100);

  const placed = await place(canvas, filtered(rgbOf(FILL)));
  // A hollow arrowhead is punched with the paper, not with the paper filtered.
  // `circle_outline` is centred on the arrow's end (`render/arrowheads.rs`).
  const hole = await placed.pixel(200, 260);
  expect(contrast(hole, PAPER), `the hole is ${hole.join(",")}`).toBeLessThan(1.3);
  // A note's shadow is a shadow: in the three units it shows below the note, off the grid's
  // lines, no lighter than the paper anywhere and darker in at least one channel. A
  // filtered shadow would be a light glow.
  const below = await placed.pixel(530, 161.5);
  expect(
    below.every((channel, which) => channel <= (PAPER[which] ?? 0)),
    `below the note: ${below.join(",")}`,
  ).toBe(true);
  expect(below.some((channel, which) => channel < (PAPER[which] ?? 0))).toBe(true);
  // The frame's name is the theme's colour (#999999 unless the host says), unfiltered.
  const [frameName] = await census(canvas, [rgbOf("#999999")], 1);
  expect(frameName).toBeGreaterThan(5);
  // A picture not loaded yet is outlined in the interface's own grey, lighter than a
  // filtered one could be (#bbbbbb filtered is #4c4c4c). The line is one unit wide, so
  // the brightest of the three rows across its top edge is read.
  const edge = await Promise.all([-1, 0, 1].map((dy) => placed.pixel(310, 240 + dy)));
  const brightest = Math.max(...edge.map((pixel) => pixel[0]));
  expect(brightest, `the placeholder's edge: ${edge.join(" | ")}`).toBeGreaterThan(100);

  await destroy(page);
});

test("the same board under the light theme, and without one ink, is drawn as stored", async ({
  page,
}) => {
  const canvas = await openSeeded(page, { theme: "light", oneInk: true });
  await expect.poll(async () => Math.min(...(await census(canvas, STORED)))).toBeGreaterThan(20);
  // #ffec99 filtered is close to #ffc9c9-like tints only by accident; the ink is the tell.
  expect((await census(canvas, [filtered(rgbOf(INK))]))[0]).toBe(0);
  await destroy(page);

  // Without the option the dark theme paints ink as stored, as the app does.
  const plain = await openSeeded(page, { theme: "dark" });
  await expect.poll(async () => Math.min(...(await census(plain, STORED)))).toBeGreaterThan(20);
  expect((await census(plain, [filtered(rgbOf(INK))]))[0]).toBe(0);
  await destroy(page);
});

test("switching the theme on an open board repaints its ink, and a scroll keeps it", async ({
  page,
}) => {
  const canvas = await openSeeded(page, { theme: "light", oneInk: true });
  const ink = rgbOf(INK);
  await expect.poll(async () => (await census(canvas, [ink]))[0]).toBeGreaterThan(100);

  await setTheme(page, "dark");
  await expect
    .poll(async () => await census(canvas, [filtered(ink), ink]), {
      message: "same paper tokens, same elements: only the ink model changed",
    })
    .toEqual([expect.any(Number), 0]);
  expect((await census(canvas, [filtered(ink)]))[0]).toBeGreaterThan(100);
  expect(contrast(filtered(ink), PAPER)).toBeGreaterThan(3);

  // A scroll repaints strips of the layer, not the whole of it.
  const box = await canvas.boundingBox();
  if (!box) throw new Error("the canvas has no box");
  await page.mouse.move(box.x + 1100, box.y + 600);
  await page.mouse.wheel(0, 90);
  await page.mouse.wheel(60, 0);
  await expect.poll(async () => (await census(canvas, [filtered(ink)]))[0]).toBeGreaterThan(100);
  expect((await census(canvas, [ink]))[0]).toBe(0);

  await setTheme(page, "light");
  await expect.poll(async () => await census(canvas, [filtered(ink)])).toEqual([0]);
  expect((await census(canvas, [ink]))[0]).toBeGreaterThan(100);
  await destroy(page);
});

test("the selection, a binding highlight and the laser keep the interface's colours", async ({
  page,
}) => {
  const canvas = await openSeeded(page, { theme: "dark", oneInk: true });
  await expect
    .poll(async () => (await census(canvas, [filtered(rgbOf(FILL))]))[0])
    .toBeGreaterThan(1000);
  const placed = await place(canvas, filtered(rgbOf(FILL)));

  // The accent: the selection's frame and its handles. Its lines are a pixel wide and fall
  // between pixels, so few are the accent unmixed.
  const inside = placed.at(100, 60);
  await page.mouse.click(inside.x, inside.y);
  await expect.poll(async () => (await census(canvas, [ACCENT]))[0]).toBeGreaterThan(20);
  expect(await census(canvas, [filtered(ACCENT), filtered(PAPER)])).toEqual([0, 0]);
  await page.keyboard.press("Escape");

  // The binding highlight: an arrow's end held over the kept box's edge.
  const start = placed.at(820, 300);
  const over = placed.at(700, 80);
  await page.keyboard.press("a");
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(over.x, over.y, { steps: 8 });
  // One of the reference editor's two constants, whichever the theme carries.
  const highlights: Rgb[] = [
    [106, 189, 252],
    [104, 182, 240],
  ];
  const drawn = async (colours: Rgb[]): Promise<number> =>
    (await census(canvas, colours, 1)).reduce((sum, count) => sum + count, 0);
  await expect.poll(() => drawn(highlights)).toBeGreaterThan(200);
  expect(await drawn(highlights.map(filtered))).toBe(0);
  await page.mouse.up();
  await page.keyboard.press("Control+z");

  // The laser is the person's own colour, drawn as it is.
  await page.keyboard.press("k");
  const from = placed.at(820, 420);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 120, from.y + 10, { steps: 12 });
  const red: Rgb = [255, 0, 0];
  await expect.poll(async () => (await census(canvas, [red], 6))[0]).toBeGreaterThan(3);
  expect((await census(canvas, [filtered(red)], 6))[0]).toBe(0);
  await page.mouse.up();

  await destroy(page);
});

test("a new stroke, a quick pick and the text being typed are stored for the light sheet", async ({
  page,
}) => {
  const canvas = await openSeeded(page, { theme: "dark", oneInk: true });
  await expect
    .poll(async () => (await census(canvas, [filtered(rgbOf(FILL))]))[0])
    .toBeGreaterThan(1000);
  const placed = await place(canvas, filtered(rgbOf(FILL)));
  const stored = (id: string): Promise<Record<string, unknown> | undefined> =>
    page.evaluate((wanted) => {
      const { boards } = (
        window as never as {
          __store: { boards: Map<string, { scene: { elements: Record<string, unknown>[] } }> };
        }
      ).__store;
      return boards.get("fixture")?.scene.elements.find((el) => el.id === wanted);
    }, id);
  const storedColours = (): Promise<string[]> =>
    page.evaluate(() => {
      const { boards } = (
        window as never as {
          __store: { boards: Map<string, { scene: { elements: { strokeColor: string }[] } }> };
        }
      ).__store;
      return (boards.get("fixture")?.scene.elements ?? []).map((el) => el.strokeColor);
    });

  // A new stroke under the dark theme is the light sheet's ink. The click on empty paper
  // gives the board the keyboard.
  const from = placed.at(820, 240);
  await page.mouse.click(from.x, from.y + 200);
  await page.keyboard.press("r");
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 80, from.y + 60, { steps: 6 });
  await page.mouse.up();
  await expect
    .poll(async () => (await storedColours()).length, {
      message: "the new shape is saved",
      timeout: 10_000,
    })
    .toBe(SCENE.length + 1);
  expect((await storedColours()).at(-1)).toBe(INK);

  // The quick picks are the light theme's, shown as the canvas draws them.
  const pick = page.getByRole("button", { name: "#e03131", exact: true }).first();
  await expect(pick).toBeVisible();
  const shown = await pick.evaluate((node) => getComputedStyle(node).backgroundColor);
  expect(shown).toBe(css(filtered(rgbOf("#e03131"))));
  await expect(page.getByRole("button", { name: "#ff8787", exact: true })).toHaveCount(0);
  await pick.click();
  await expect.poll(async () => (await storedColours()).at(-1)).toBe("#e03131");
  await expect
    .poll(async () => (await census(canvas, [filtered(rgbOf("#e03131"))]))[0])
    .toBeGreaterThan(50);

  // The text being typed shows the canvas's colour; what is stored does not change.
  await page.keyboard.press("Escape");
  const text = placed.at(300, 385);
  await page.mouse.dblclick(text.x, text.y);
  const editor = page.getByRole("textbox", { name: "Text editor" });
  await expect(editor).toBeVisible();
  expect(await editor.evaluate((node) => getComputedStyle(node).color)).toBe(
    css(filtered(rgbOf(TEXT))),
  );
  expect(await editor.evaluate((node) => getComputedStyle(node).caretColor)).toBe(
    css(filtered(rgbOf(TEXT))),
  );
  await page.keyboard.type("M");
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await stored("text"))?.text, { timeout: 10_000 }).not.toBe("MMMM");
  expect((await stored("text"))?.strokeColor).toBe(TEXT);

  await destroy(page);
});

test("the thumbnail is the board as the screen shows it, and the next frame is still filtered", async ({
  page,
}) => {
  const canvas = await openSeeded(page, { theme: "dark", oneInk: true });
  await expect
    .poll(async () => (await census(canvas, [filtered(rgbOf(FILL))]))[0])
    .toBeGreaterThan(1000);

  // A board with no picture yet sends one a few seconds after it opens.
  const sent = (): Promise<number> =>
    page.evaluate(
      () => (window as never as { __store: { thumbnails: Blob[] } }).__store.thumbnails.length,
    );
  await expect.poll(sent, { message: "a thumbnail was sent", timeout: 20_000 }).toBeGreaterThan(0);

  // The frame after the export: a scroll repaints, and the ink is still the filtered one.
  const ink = rgbOf(INK);
  const box = await canvas.boundingBox();
  if (!box) throw new Error("the canvas has no box");
  await page.mouse.move(box.x + 1100, box.y + 600);
  await page.mouse.wheel(0, 90);
  await expect.poll(async () => (await census(canvas, [filtered(ink)]))[0]).toBeGreaterThan(100);
  expect((await census(canvas, [ink]))[0]).toBe(0);
  await destroy(page);

  const picture = await page.evaluate(
    async (wanted) => {
      const { thumbnails } = (window as never as { __store: { thumbnails: Blob[] } }).__store;
      const blob = thumbnails.at(-1);
      if (!blob) return null;
      const bitmap = await createImageBitmap(blob);
      const surface = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = surface.getContext("2d");
      if (!context) throw new Error("no 2d context");
      context.drawImage(bitmap, 0, 0);
      const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
      const counts = wanted.map(() => 0);
      for (let at = 0; at < data.length; at += 4) {
        for (let which = 0; which < wanted.length; which += 1) {
          const [r, g, b] = wanted[which] as [number, number, number];
          if (
            Math.abs((data[at] ?? 0) - r) <= 3 &&
            Math.abs((data[at + 1] ?? 0) - g) <= 3 &&
            Math.abs((data[at + 2] ?? 0) - b) <= 3
          ) {
            counts[which] = (counts[which] ?? 0) + 1;
          }
        }
      }
      return counts;
    },
    [PAPER, filtered(rgbOf(FILL)), rgbOf(FILL)],
  );
  expect(picture, "the thumbnail is a picture").not.toBeNull();
  const [paper, fillShown, fillStored] = picture ?? [];
  expect(paper).toBeGreaterThan(1000);
  expect(fillShown).toBeGreaterThan(200);
  expect(fillStored).toBe(0);
  expect(contrast(filtered(rgbOf(INK)), PAPER)).toBeGreaterThan(3);
});

test("the export dialog has no dark switch where the picture is already the dark one", async ({
  page,
}) => {
  const openExport = async (): Promise<void> => {
    await page.getByRole("button", { name: "Open main menu" }).click();
    await page.getByRole("menuitem", { name: /Export image/ }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
  };
  await openSeeded(page, { theme: "dark", oneInk: true });
  await openExport();
  await expect(page.getByText("Transparent background")).toBeVisible();
  await expect(page.getByText("Dark mode")).toHaveCount(0);
  await page.keyboard.press("Escape");

  await setTheme(page, "light");
  await openExport();
  await expect(page.getByText("Dark mode")).toBeVisible();
  await page.keyboard.press("Escape");
  await destroy(page);
});
