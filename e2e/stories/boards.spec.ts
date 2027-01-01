import { existsSync, readdirSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { expect, test as base, type Page } from "@playwright/test";
import { osidrawFileSchema } from "../../packages/contract/src/board.ts";
import type { SceneElement } from "../board.ts";
import {
  MOST_BYTES,
  MOST_ELEMENTS,
  apart,
  asKept,
  brokenBy,
  faults,
  otherWords,
  type Exported,
  type Offered,
  type Scene,
} from "./boardRules.ts";
import { board as draw, type Board, type Drawn, type Kit } from "./boards/kit.ts";
import { openBoard } from "./helpers.ts";

/**
 * The templates' boards: every file in `boards/` is one, and one test here
 * (`docs/reference/templates.md`).
 *
 * A template is the engine's own export of what its script says. Each test has the engine
 * lay the script out on an empty board and holds the file kept to it, opens that file as the
 * app opens a board, and reads the result with the rules of `boardRules.ts`.
 *
 * `GENERATE_TEMPLATES=<id>`, or `1` for all, writes the file and its pictures first. Then
 * the rules are read all the same: a board with faults is written, so that whoever draws it
 * can look, and the run is red.
 *
 * One page serves every test. A page's own test would load the app's few hundred modules
 * again for each board. It is a browser context of this file's own, which is why the test is
 * Playwright's and not `fixtures.ts`'s: that one closes, after each test, every context but
 * the test's.
 */

const TEMPLATES = new URL("../../apps/web/src/lib/templates/", import.meta.url);
const PICTURES = new URL("../../apps/web/static/templates/", import.meta.url);
const BOARDS = new URL("./boards/", import.meta.url);

const ids = readdirSync(fileURLToPath(BOARDS))
  .filter((name) => name.endsWith(".ts") && name !== "kit.ts")
  .map((name) => name.slice(0, -".ts".length))
  .sort();

const asked = process.env.GENERATE_TEMPLATES;
const writes = (id: string): boolean => asked === "1" || asked === id;

interface Desk {
  page: Page;
  /** What the page threw since the last test. */
  thrown: string[];
}

const test = base.extend<{ nothingThrown: void }, { desk: Desk; offered: Offered }>({
  desk: [
    async ({ browser }, use) => {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await context.newPage();
      const thrown: string[] = [];
      page.on("pageerror", (error) => thrown.push(error.message));
      await openBoard(page, "desk");
      await use({ page, thrown });
      await context.close();
    },
    { scope: "worker", timeout: 120_000 },
  ],
  // The panel's own lists, from the app: outside it their modules do not resolve.
  offered: [
    async ({ desk }, use) => {
      await use(
        await desk.page.evaluate(async (from) => {
          const [inspector, fonts, colors, menu] = await Promise.all(
            ["inspector", "fonts", "colors", "menu"].map((name) => import(`${from}${name}.ts`)),
          );
          const values = (rows: { value: unknown }[]) => rows.map((row) => row.value);
          const grid = colors.ELEMENT_PALETTE.flatMap((entry: [string, unknown]) => entry[1]);
          return {
            strokes: [...inspector.LIGHT_STROKE_SWATCHES, ...grid],
            fills: [...inspector.LIGHT_FILL_SWATCHES, ...grid],
            papers: inspector.STICKY_NOTE_BACKGROUND_PICKS,
            widths: values(inspector.WIDTHS),
            dashes: values(inspector.STROKE_STYLES),
            hands: values(inspector.SLOPPINESS),
            fillStyles: values(inspector.FILL_STYLES),
            roundness: values(inspector.EDGES).map((edges) => inspector.roundnessFor(edges)),
            fonts: fonts.FONT_CHOICES.filter(
              (font: { deprecated: boolean }) => !font.deprecated,
            ).map((font: { id: number }) => font.id),
            aligns: values(inspector.TEXT_ALIGNS),
            verticalAligns: values(inspector.VERTICAL_ALIGNS),
            heads: menu.ARROWHEAD_KINDS,
            figures: values(inspector.FIGURE_KIND_OPTIONS),
            sides: inspector.FIGURE_SIDES_RANGE,
            ratio: inspector.FIGURE_RATIO_RANGE,
            enters: values(inspector.ENTER_KIND_OPTIONS),
            transitions: values(inspector.SCENE_TRANSITION_OPTIONS),
          } as Offered;
        }, "/src/lib/draw-chrome/"),
      );
    },
    { scope: "worker" },
  ],
  nothingThrown: [
    async ({ desk }, use) => {
      await use();
      expect(desk.thrown.splice(0), "the page threw").toEqual([]);
    },
    { auto: true },
  ],
});

/** The engine's two calls the shared type in `board.ts` does not name. */
interface Placing {
  insertPlaced(json: string): [string, string][] | null;
  setPresentationPath(ids: readonly string[]): void;
}

/** What the text field calls as it is shut. */
interface Writing {
  setElementText(id: string, text: string): void;
}

/** What the engine makes of a script on an empty board, as it is kept. */
async function laidOut(page: Page, drawn: Drawn): Promise<Scene> {
  const { given, exported } = await page.evaluate(
    ({ elements, slides }) => {
      const engine = window.__drawEngine! as unknown as Placing &
        NonNullable<typeof window.__drawEngine>;
      engine.clear();
      const given = engine.insertPlaced(JSON.stringify({ type: "osidraw", version: 1, elements }));
      if (!given) throw new Error("the engine does not read this board as a scene");
      // `insertPlaced` lets go of the slides' order, so it is said again.
      const minted = new Map(given);
      if (slides.length > 0) engine.setPresentationPath(slides.map((id) => minted.get(id)!));
      return { given, exported: engine.exportJson() };
    },
    { elements: drawn.elements, slides: drawn.slides },
  );
  return asKept(JSON.parse(exported) as Scene, given, drawn);
}

/** Opens a scene as the app opens a board it is sent, and answers what it then has open. */
async function opened(page: Page, id: string, scene: Scene): Promise<Scene> {
  await page.unrouteAll();
  await openBoard(page, id, { scene: scene.elements as SceneElement[] });
  return JSON.parse(await page.evaluate(() => window.__drawEngine!.exportJson())) as Scene;
}

/**
 * The words that have a width and, written twice as long, go on below over what is there or out of
 * their frame. Each was left so: room for a second line would part a title from what it is over.
 * Nothing else may, and one that no longer does is to be taken out (`docs/reference/templates.md`).
 */
const GOES_OVER: Record<string, readonly string[]> = {
  "deck-idea": [
    "A tool cupboard for our street",
    "Only one house has a long ladder, and every Saturday we queue for it.",
    "One cupboard, open to us all",
    "Write your name",
    "Take the tool",
    "Bring it back",
    "3 March",
    "24 March",
    "14 April",
    "300 euros",
  ],
  "gantt-fair": ["We are here", "The fair"],
  "lesson-water": [
    "Where does rain come from?",
    "Evaporation",
    "The sun warms the sea. Some water rises into the air as vapour.",
    "High up it is cold. The vapour turns into tiny drops. They make a cloud.",
    "The drops join and grow. When they are too heavy, they fall.",
    "Streams and rivers carry the water down, and it all starts again.",
  ],
  "maths-triangle": [
    "Three squares on one triangle",
    "When one angle is a right angle, the two smaller squares fill the large one exactly: 9 + 16 = 25.",
    "How high does the ball go?",
  ],
  "wireframe-phone": [
    "Where was she last seen?",
    "LOST",
    "Last seen today, by the pond",
    "Seen her? Answer this message.",
  ],
  "wireframe-tablet": ["Station"],
};

/** What is left of `broken` without what {@link GOES_OVER} says, and what it says that is not so. */
function notKnown(id: string, broken: readonly string[]): string[] {
  const known = GOES_OVER[id] ?? [];
  const isOf = (word: string) => (fault: string) =>
    fault.startsWith(`text "${word}" written over with`) && /": it (runs over|sticks out) /.test(fault); // prettier-ignore
  return [
    ...broken.filter((fault) => !known.some((word) => isOf(word)(fault))),
    ...known.filter((word) => !broken.some(isOf(word))).map((word) => `${word}: it has room now`),
  ];
}

/**
 * What breaks on the open board when its words are written over, one after another, through the
 * engine and as the text field does it. Each is undone before the next.
 */
async function writtenOver(page: Page, drawn: Drawn): Promise<string[]> {
  const exported = async () =>
    JSON.parse(await page.evaluate(() => window.__drawEngine!.exportJson())) as Scene;
  const before = await exported();
  const broken: string[] = [];
  for (const other of otherWords(before)) {
    const json = await page.evaluate(({ id, text }) => {
      const engine = window.__drawEngine! as unknown as Writing &
        NonNullable<typeof window.__drawEngine>;
      engine.setElementText(id, text);
      const after = engine.exportJson();
      engine.undo();
      return after;
    }, other);
    broken.push(...brokenBy(other, before, JSON.parse(json) as Scene, drawn));
  }
  // An undo is an edit of its own, and stamped: the rest is what it was.
  const unstamped = (scene: Scene): Scene => ({
    ...scene,
    elements: scene.elements.map((one) => ({ ...one, version: 1, versionNonce: 1, updated: 1 })),
  });
  const left = apart(unstamped(before), unstamped(await exported()), false);
  expect(left, "each of them was undone").toEqual([]);
  return broken;
}

interface Size {
  /** The picture's width in pixels, or one pixel for one unit up to a longest side. */
  width?: number;
  longest?: number;
}

/** The open board, or one frame of it, as a webp on white. */
async function picture(page: Page, size: Size, frame?: string): Promise<Buffer> {
  const data = await page.evaluate(
    async ({ width, longest, frame }) => {
      const engine = window.__drawEngine!;
      const png = async (scale: number): Promise<ImageBitmap> => {
        const options = { scale, selectionOnly: frame !== undefined };
        const blob = await engine.exportPng(options);
        if (!blob) throw new Error("the engine made no picture");
        return createImageBitmap(blob);
      };
      if (frame === undefined) engine.clearSelection();
      else engine.select([frame]);
      const whole = await png(1);
      const scale = width
        ? width / whole.width
        : Math.min(1, longest! / Math.max(whole.width, whole.height));
      // Drawn again at its own size: lines and letters are drawn thin, and not made so.
      const drawn = scale === 1 ? whole : await png(scale);
      const canvas = document.createElement("canvas");
      canvas.width = width ?? drawn.width;
      canvas.height = drawn.height;
      const context = canvas.getContext("2d")!;
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(drawn, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/webp", 0.9);
    },
    { ...size, frame },
  );
  if (!data.startsWith("data:image/webp")) throw new Error("this browser writes no webp");
  return Buffer.from(data.slice(data.indexOf(",") + 1), "base64");
}

const CARD = { width: 640, most: 60_000 };
const LARGE = { longest: 2400, most: 350_000 };
const STEP = { width: 1280, most: 120_000 };

/** How far above a frame its name reaches, in units: what a picture needs over the topmost. */
const NAME_ABOVE = 18;

/**
 * Room at the top of a picture for the names of frames. The engine frames an export by what
 * is drawn on the board, and a frame's name, written over its edge, is not counted: on a
 * board with nothing above its frames the names lose their upper half. So a point nobody
 * sees stands above them while the picture is made. It is in no file.
 */
async function roomForNames(page: Page, { elements }: Scene): Promise<void> {
  const frames = elements.filter((element) => element.type === "frame");
  if (frames.length === 0) return;
  const top = frames.reduce((highest, frame) => (frame.y < highest.y ? frame : highest));
  const { elements: point } = draw("room", (b) => {
    b.box({ x: top.x + top.width / 2, y: top.y - NAME_ABOVE, w: 1, h: 1 });
  }).draw();
  // An id the kit gives to nothing: each of its own begins with what the thing is.
  const unseen = {
    ...point[0],
    id: "room-for-names",
    strokeColor: "transparent",
    backgroundColor: "transparent",
  };
  const taken = await page.evaluate(
    (json) => window.__drawEngine!.applyRemotePatch(json),
    JSON.stringify({ type: "osidraw", version: 1, elements: [unseen] }),
  );
  if (!taken) throw new Error("no room was made for the names of the frames");
}

/** Writes a template's pictures from the board that is open, and says what each weighs. */
async function writePictures(page: Page, id: string, scene: Scene, steps: boolean) {
  const write = async (name: string, size: Size & { most: number }, frame?: string) => {
    const bytes = await picture(page, size, frame);
    await writeFile(new URL(name, PICTURES), bytes);
    const over = bytes.length > size.most ? `, OVER the ${size.most / 1000} kB meant` : "";
    console.log(`  ${name}: ${Math.round(bytes.length / 1000)} kB${over}`);
  };
  await roomForNames(page, scene);
  await write(`${id}.webp`, CARD);
  if (!steps) return write(`${id}-large.webp`, LARGE);
  const frames = scene.elements.filter((element) => element.type === "frame");
  for (const [index, frame] of frames.entries()) {
    await write(`${id}-${index + 1}.webp`, STEP, frame.id);
  }
}

const fileOf = (id: string): URL => new URL(`${id}.osidraw.json`, TEMPLATES);

const kept = async (id: string): Promise<Scene> =>
  JSON.parse(await readFile(fileOf(id), "utf8")) as Scene;

test.describe("a template's board", () => {
  // Two layouts, a page load and, when asked, the pictures.
  test.describe.configure({ timeout: 90_000 });

  for (const id of ids) {
    test(id, async ({ desk: { page }, offered }) => {
      // Read here and not at the top: a board half written is its own test's to fail.
      const { default: made } = (await import(new URL(`${id}.ts`, BOARDS).href)) as {
        default: Board;
      };
      expect(made.id, "a board is called what its file is").toBe(id);
      const drawn = made.draw();
      const today = await laidOut(page, drawn);
      if (writes(id)) await writeFile(fileOf(id), `${JSON.stringify(today)}\n`, "utf8");
      expect(existsSync(fileOf(id)), `no file yet: GENERATE_TEMPLATES=${id}`).toBe(true);

      const file = await kept(id);
      expect.soft(apart(file, today), "the file and its script: generate it again").toEqual([]);
      const parsed = osidrawFileSchema.parse(file) as unknown as Scene;
      expect.soft(apart(file, parsed, false), "what the file's schema strips").toEqual([]);
      const open = await opened(page, id, file);
      expect.soft(apart(file, open, false), "what changes when the app opens it").toEqual([]);
      if (writes(id)) await writePictures(page, id, file, made.steps);
      const dated = file.elements.filter((element) => "created" in element);
      expect.soft(dated, "no note says the day it was made").toEqual([]);
      expect.soft(faults(today, drawn, offered), "what is wrong with the board").toEqual([]);
      await opened(page, id, file);
      expect
        .soft(
          notKnown(id, await writtenOver(page, drawn)),
          "what breaks when its words are written over",
        )
        .toEqual([]);
    });
  }
});

test("the storyboard plays as it says: its scenes in order, each as long as is written over it", async ({
  desk: { page },
}) => {
  const { elements } = await opened(page, "storyboard-six", await kept("storyboard-six"));
  const plan = await page.evaluate(() => window.__drawEngine!.scenePlan());
  const frames = new Map(elements.map((element) => [element.id, element]));
  const scenes = plan.map(({ frameId, drawMs, holdMs }) => {
    const { x, y, width, name } = frames.get(frameId)! as Exported & { name: string };
    const over = elements.filter(
      (one) => /^\d+ seconds$/.test(one.text ?? "") && one.x >= x && one.x < x + width && one.y < y,
    );
    // The lower row has the upper one's words above it too: the nearest are its own.
    const own = over.sort((one, other) => other.y - one.y)[0];
    return { name, lasts: (drawMs + holdMs) / 1000, says: parseInt(own?.text ?? "", 10) };
  });
  expect(scenes.map(({ name }) => name)).toEqual([
    "The map",
    "The hill",
    "The storm",
    "The boat",
    "The island",
    "Home",
  ]);
  for (const { name, lasts, says } of scenes) expect.soft(lasts, name).toBeCloseTo(says, 1);
});

/** One of everything the kit draws: what a board may yet need and none has used. */
const oneOfEach = (b: Kit): void => {
  const [monday, tuesday] = [
    b.frame("Monday", { x: 0, y: 0, w: 1280, h: 720 }),
    b.frame("Tuesday", {
      x: 1400,
      y: 0,
      w: 1280,
      h: 720,
      scene: { note: "Mia finds a map.", hold: 4.03, enter: "pop", transition: "cut" },
    }),
  ];
  b.inside(monday, () => {
    b.text({ x: 60, y: 40, text: "A title", size: "slideTitle", font: "title", ink: "blue" });
    b.text({ x: 60, y: 140, w: 500, text: "In the middle", align: "center", size: 28 });
    const mia = b.person({ x: 160, y: 330, h: 160, fill: "yellow", name: "Mia", width: "L" });
    const note = b.note({ x: 400, y: 330, w: 180, h: 180, text: "Ask first", paper: "pink" });
    const store = b.figure("cylinder", { x: 800, y: 130, w: 160, h: 130, text: "Orders" });
    const photo = b.cross({ x: 1000, y: 330, w: 200, h: 150, fill: "gray-1", line: "gray-4" });
    b.arrow(mia.head, note, { from: "right", to: "left", kind: "curved" });
    b.arrow(note, store, { from: "top", to: "bottom", kind: "curved", text: "asks", textAt: 0.4 });
    b.arrow(store, photo, { from: ["right", 0.25], to: "top", kind: "elbow", tail: "diamond" });
    b.arrow(note, photo, { from: "right", to: "left", via: [[790, 600]] }); // prettier-ignore
    b.arrow(photo, [1100, 640], { from: "bottom", loose: true, line: "red", head: "triangle" });
  });
  b.inside(tuesday, () => {
    b.blob([[1500, 600], [1700, 380], [1900, 560]], { fill: "green", line: "none" }); // prettier-ignore
    b.round(2400, 180, 70, 70, { fill: "yellow", line: "orange", width: "S" });
    b.stroke([[1500, 640], [1700, 620], [1900, 650]], { line: "blue", width: "L" }); // prettier-ignore
    b.closed([[1500, 100], [1700, 100], [1600, 240]], { fill: "red", dash: "dotted" }); // prettier-ignore
    b.line([[1800, 100], [1900, 200], [2000, 100]], { curved: true }); // prettier-ignore
    b.group(() => {
      b.box({ x: 2100, y: 60, w: 90, h: 60, hand: "extra", fill: "violet-2", fillStyle: "cross" });
      b.group(() => {
        b.ellipse({ x: 2100, y: 140, w: 90, h: 60, text: "in" });
        b.diamond({ x: 2200, y: 60, w: 60, h: 60, opacity: 50 });
      });
    });
    b.box({ x: 1500, y: 260, w: 200, h: 90, text: "top", align: "left", valign: "top" });
  });
};

test("one of everything the kit draws is laid out, kept and opened", async ({ desk, offered }) => {
  const drawn = draw("each", oneOfEach).draw();
  const scene = await laidOut(desk.page, drawn);
  expect(faults(scene, drawn, offered)).toEqual([]);
  expect(apart(scene, await opened(desk.page, "each", scene), false)).toEqual([]);
  expect(apart(scene, osidrawFileSchema.parse(scene) as unknown as Scene, false)).toEqual([]);
  // A note has no day on it, and what was grouped still is, the inner group named first.
  expect(scene.elements.filter((element) => "created" in element)).toEqual([]);
  // A person's head and limbs are drawn as thick as was said.
  const head = scene.elements.find((element) => element.type === "ellipse")!;
  const mia = scene.elements.filter(
    ({ groupIds, type }) => type !== "text" && groupIds?.[0] === head.groupIds![0],
  );
  expect(mia.map(({ strokeWidth }) => strokeWidth)).toEqual([4, 4, 4, 4, 4]);
  const oval = scene.elements.find((element) => element.id === "ellipse-in");
  expect(oval?.groupIds).toEqual(["group-4", "group-3"]);
});

test("room is made over the frames for their names, whatever the board's things are called", async ({
  desk,
}) => {
  // A box of the name the point would have: refused once, on a board whose only word was "1".
  const drawn = draw("first", (b) => {
    b.box({ x: 0, y: 0, w: 140, h: 70 });
    b.frame("Monday", { x: 0, y: 100, w: 640, h: 360 });
  }).draw();
  expect(drawn.elements[0]!.id).toBe("rectangle-1");
  const scene = await laidOut(desk.page, drawn);
  await opened(desk.page, "first", scene);
  await roomForNames(desk.page, scene);
  const there = JSON.parse(
    await desk.page.evaluate(() => window.__drawEngine!.exportJson()),
  ) as Scene;
  expect(there.elements.map(({ type }) => type)).toEqual(["rectangle", "frame", "rectangle"]);
});

/**
 * The rules, each shown a board that breaks it: a rule nobody has seen refuse is a rule
 * nobody knows to be there.
 */
test.describe("the rules refuse", () => {
  /** What is wrong with a board that `script` draws. */
  const wrongWith = async (
    desk: Desk,
    offered: Offered,
    script: (b: Kit) => void,
    spoil: (drawn: Drawn) => void = () => undefined,
  ): Promise<{ said: string[]; scene: Scene; drawn: Drawn }> => {
    const drawn = draw("bad", script).draw();
    spoil(drawn);
    const scene = await laidOut(desk.page, drawn);
    return { said: faults(scene, drawn, offered), scene, drawn };
  };

  const pair = (b: Kit) => [
    b.box({ x: 0, y: 0, w: 140, h: 70, text: "One" }),
    b.box({ x: 400, y: 200, w: 140, h: 70, text: "Two" }),
  ];

  test("a word changed in the file, and a thing gone from it", async ({ desk }) => {
    const drawn = draw("good", (b) => void pair(b)).draw();
    const today = await laidOut(desk.page, drawn);
    // The same script is the same file, whatever ids the engine gave it that time.
    const again = await laidOut(desk.page, draw("good", (b) => void pair(b)).draw());
    expect(again).toEqual(today);
    expect(apart(again, today)).toEqual([]);

    const changed = structuredClone(today);
    changed.elements.find((element) => element.text === "One")!.text = "Won";
    expect(apart(changed, today)).toEqual([
      'text-rectangle-one-words: text is "Won" in the file, "One" now',
    ]);
    const short = structuredClone(today);
    short.elements.splice(0, 1);
    expect(apart(short, today)).toEqual([
      'not the same things, or another order: gone [], new ["rectangle-one"]',
    ]);
  });

  test("a value the panel does not offer", async ({ desk, offered }) => {
    const good = await wrongWith(desk, offered, (b) => void pair(b));
    expect(good.said).toEqual([]);
    const { said } = await wrongWith(
      desk,
      offered,
      (b) => {
        b.box({ x: 0, y: 0, w: 140, h: 70 });
        b.text({ x: 0, y: 200, text: "Small print", size: 15 as 16 });
        b.box({ x: 0, y: 300, w: 140, h: 70, text: "Lilac" });
      },
      ({ elements }) => {
        elements[0]!["strokeWidth"] = 3;
        elements[2]!["backgroundColor"] = "#e5dbff";
      },
    );
    expect(said).toEqual([
      'box "": the panel offers no line width of 3',
      'text "Small print": the panel offers no size of text of 15',
      'box "Lilac": the panel offers no background of "#e5dbff"',
    ]);
  });

  test("every other value the panel does not offer, each by its name", async ({
    desk,
    offered,
  }) => {
    const { said, scene, drawn } = await wrongWith(desk, offered, (b) => {
      const [one, two] = pair(b);
      b.arrow(one!, two!, { from: "right", to: "left" });
      b.figure("star", { x: 0, y: 400, w: 80, h: 80 });
      b.note({ x: 200, y: 400, w: 160, h: 160, text: "Ask" });
      b.text({ x: 0, y: 700, text: "Alone" });
      b.frame("Monday", { x: 800, y: 0, w: 600, h: 400, scene: { enter: "pop" } });
    });
    expect(said).toEqual([]);
    // Put in the export and not in the script: the engine would mend some of them on the way.
    const wrong: [string, string, Record<string, unknown>][] = [
      ["line colour", "rectangle", { strokeColor: "#123456" }],
      ["line style", "rectangle", { strokeStyle: "wavy" }],
      ["sloppiness", "rectangle", { roughness: 3 }],
      ["fill style", "rectangle", { fillStyle: "dots" }],
      ["edges", "rectangle", { roundness: 7 }],
      ["opacity", "rectangle", { opacity: 55 }],
      ["background", "stickynote", { backgroundColor: "#ffffff" }],
      ["font", "text", { fontFamily: 99 }],
      ["alignment", "text", { textAlign: "justify" }],
      ["alignment up and down", "text", { verticalAlign: "under" }],
      ["head", "arrow", { endArrowhead: "heart" }],
      ["tail", "arrow", { startArrowhead: "heart" }],
      ["shape", "figure", { figure: { kind: "blob" } }],
      ["number of sides", "figure", { figure: { kind: "star", sides: 1 } }],
      ["ratio", "figure", { figure: { kind: "star", ratio: 5 } }],
      ["way in", "frame", { scene: { enter: "somersault" } }],
      ["way to the next scene", "frame", { scene: { transition: "somersault" } }],
    ];
    for (const [what, type, value] of wrong) {
      const spoilt = structuredClone(scene);
      const one = spoilt.elements.find((element) => element.type === type)!;
      Object.assign(one, value);
      const [inner] = Object.values(value);
      const seen = typeof inner === "object" ? Object.values(inner as object).at(-1) : inner;
      expect
        .soft(faults(spoilt, drawn, offered), what)
        .toEqual([
          `${drawn.called.get(one.id)}: the panel offers no ${what} of ${JSON.stringify(seen)}`,
        ]);
    }
  });

  test("a label the engine made smaller, in a box it left as it was", async ({ desk, offered }) => {
    const text = "Order placed by the customer today";
    const { said, scene } = await wrongWith(
      desk,
      offered,
      (b) => void b.box({ x: 0, y: 0, w: 140, h: 70, text }),
    );
    const [box, label] = scene.elements;
    // The box is what the script made it, so a rule that looked at the box would be content.
    expect([box!.width, box!.height]).toEqual([140, 70]);
    expect(label!.fontSize).toBeLessThan(20);
    expect(said).toEqual([
      `box "${text}" (140 by 70): its words came out at ${label!.fontSize} and the script ` +
        `says 20. Make it wider or taller, or cut the words`,
    ]);
  });

  test("a note whose words were made smaller", async ({ desk, offered }) => {
    const text = "Ask the warehouse first, then ring whoever is on duty and tell them";
    const { said } = await wrongWith(
      desk,
      offered,
      (b) => void b.note({ x: 0, y: 0, w: 160, h: 160, text }),
    );
    expect(said.filter((line) => line.startsWith(`note "${text}" (160 by 160)`))).toHaveLength(1);
  });

  test("a box that grew to hold its label", async ({ desk, offered }) => {
    const text = "Order placed by the customer today and paid for in full at the counter";
    const { said } = await wrongWith(
      desk,
      offered,
      (b) => void b.box({ x: 0, y: 0, w: 140, h: 40, text }),
    );
    expect(said.filter((line) => line.startsWith(`box "${text}": it grew from`))).toHaveLength(1);
  });

  test("two texts on one another", async ({ desk, offered }) => {
    const { said } = await wrongWith(desk, offered, (b) => {
      b.text({ x: 0, y: 0, text: "Where it was found" });
      b.text({ x: 60, y: 10, text: "Who found it" });
      b.text({ x: 0, y: 60, text: "When" });
    });
    expect(said).toEqual(['text "Where it was found" and text "Who found it" lie on one another']);
  });

  test("an arrow that holds on to nothing", async ({ desk, offered }) => {
    // The kit does not draw one unless it is told to.
    expect(() =>
      draw("bad", (b) => void b.arrow(pair(b)[0]!, [300, 300], { from: "right" })).draw(),
    ).toThrow('arrow from box "One" to 300, 300: an end holds on to nothing');
    expect(() => draw("bad", (b) => void b.arrow(pair(b)[0]!, pair(b)[1]!)).draw()).toThrow(
      "say the side with from",
    );
    const joined = (b: Kit) => {
      const [one, two] = pair(b);
      b.arrow(one!, two!, { from: "right", to: "left", kind: "elbow" });
      b.arrow(one!, [70, 300], { from: "bottom", loose: true });
    };
    expect((await wrongWith(desk, offered, joined)).said).toEqual([]);
    const { said } = await wrongWith(desk, offered, joined, ({ elements }) => {
      delete elements.find((element) => element.type === "arrow")!["endBinding"];
    });
    expect(said).toEqual(['arrow from box "One" to box "Two": its end holds on to nothing']);
    const { said: atStart } = await wrongWith(desk, offered, joined, ({ elements }) => {
      delete elements.find((element) => element.type === "arrow")!["startBinding"];
    });
    expect(atStart).toEqual(['arrow from box "One" to box "Two": its start holds on to nothing']);
  });

  test("an arrow straight through a word, or one that turns back, as it is drawn", async ({
    desk,
    offered,
  }) => {
    const { said } = await wrongWith(desk, offered, (b) => {
      const [one, two] = pair(b);
      b.text({ x: 230, y: 122, text: "Later" });
      b.arrow(one!, two!, { from: "right", to: "left" });
      b.arrow(one!, two!, { from: "bottom", to: "bottom", via: [[70, 400], [600, 400]] }); // prettier-ignore
    });
    expect(said).toEqual([
      'arrow from box "One" to box "Two" goes through text "Later"',
      'arrow from box "One" to box "Two" turns back on itself',
    ]);
  });

  test("a thing that sticks out of its frame, or stands on one it is not in", async ({
    desk,
    offered,
  }) => {
    const { said } = await wrongWith(desk, offered, (b) => {
      const frame = b.frame("Monday", { x: 0, y: 0, w: 600, h: 400 });
      b.inside(frame, () => {
        b.box({ x: 40, y: 40, w: 140, h: 70, text: "In" });
        b.box({ x: 500, y: 40, w: 140, h: 70, text: "Half out" });
      });
      b.box({ x: 40, y: 200, w: 140, h: 70, text: "Forgotten" });
    });
    expect(said).toEqual([
      'box "Half out": it is in frame "Monday" and sticks out of it',
      'box "Forgotten": it stands on frame "Monday" and is not in it',
    ]);
  });

  /** What is said of a board once each of its words in turn is written over. */
  const overWith = async (
    desk: Desk,
    script: (b: Kit) => void,
    spoil: (drawn: Drawn) => void = () => undefined,
  ): Promise<string[]> => {
    const drawn = draw("bad", script).draw();
    spoil(drawn);
    await opened(desk.page, "bad", await laidOut(desk.page, drawn));
    return writtenOver(desk.page, drawn);
  };

  test("a name whose lines cross it, curl back or let go when it is written over", async ({
    desk,
  }) => {
    /** A bus, its branch, and the branch's twig, which bends `far` units from its own word. */
    const tree = (align: "left" | "center", far: number) => (b: Kit) => {
      const bus = b.box({ x: 0, y: 0, w: 140, h: 70 });
      const name = b.text({ x: 400, y: 300, w: 78, text: "Who", size: 36, align, grows: true });
      const twig = b.text({ x: 1040, y: 310, w: 290, text: "In pairs" });
      b.arrow(bus, name, { from: "right", to: "left", kind: "curved", via: [[300, 250]] }); // prettier-ignore
      b.arrow(name, twig, { from: "right", to: "left", kind: "curved", via: [[1040 - far, 322]] }); // prettier-ignore
    };
    expect(await overWith(desk, tree("left", 60)), "one that holds").toEqual([]);

    const long = 'text "Who" written over with "Who Who Who Who Who Who"';
    const [into, out] = ['arrow from box "" to text "Who"', 'arrow from text "Who" to text "In pairs"']; // prettier-ignore
    // Its first letter moves towards the bus, past the last bend of the line that ends there.
    const both = await overWith(desk, tree("center", 60));
    expect.soft(both).toContain(`${long}: ${into} turns back on itself`);
    // The twig's one bend is now behind the name's last letter.
    const behind = await overWith(desk, tree("left", 420));
    expect.soft(behind).toContain(`${long}: ${out} goes through text "Who"`);
    expect.soft(behind).toContain(`${long}: ${out} turns back on itself`);
    // Held a little outside the name, as a share of its width: further off as it gets longer.
    const outside = await overWith(desk, tree("left", 60), ({ elements }) => {
      const twig = elements.filter((element) => element.type === "arrow")[1]!;
      twig["startFixedPoint"] = [1.1, 0.5];
    });
    expect.soft(outside).toContain(`${long}: ${out}: its start stands in the air`);
  });

  test("a word that runs into its neighbour, over a line or out of its slide", async ({ desk }) => {
    const said = await overWith(desk, (b) => {
      const frame = b.frame("Monday", { x: 0, y: 0, w: 600, h: 400 });
      b.inside(frame, () => void b.text({ x: 400, y: 40, text: "Half past nine" }));
      b.text({ x: 0, y: 500, text: "Where" });
      b.text({ x: 80, y: 500, text: "When" });
      b.line([[170, 480], [170, 560]]); // prettier-ignore
      // It has a width and goes on below, where there is room or not: and a number is a number.
      b.text({ x: 0, y: 600, w: 70, text: "Who" });
      b.text({ x: 80, y: 600, text: "1..*" });
      b.text({ x: 120, y: 600, text: "2" });
      b.text({ x: 0, y: 700, w: 90, text: "By when" });
      b.text({ x: 0, y: 730, w: 90, text: "Today" });
    });
    expect(said).toEqual([
      'text "Half past nine" written over with "Half past nine Half past nine": it sticks out of frame "Monday"',
      'text "Where" written over with "Where Where": it runs over text "When"',
      'text "When" written over with "When When": it runs over line at 170, 480',
      'text "By when" written over with "By when By when": it runs over text "Today"',
    ]);
  });

  test("slides that stand in the file in another order", async ({ desk, offered }) => {
    const { scene, drawn, said } = await wrongWith(desk, offered, (b) => {
      b.frame("First", { x: 700, y: 0, w: 600, h: 400 });
      b.frame("Second", { x: 0, y: 0, w: 600, h: 400 });
    });
    expect(said).toEqual([]);
    scene.elements.reverse();
    expect(faults(scene, drawn, offered)).toEqual([
      'the slides are ["frame-first","frame-second"], and the file has ' +
        '["frame-second","frame-first"] numbered [1,0]',
    ]);
  });

  test("more than a board should hold", async ({ desk, offered }) => {
    const { said } = await wrongWith(desk, offered, (b) => {
      for (let n = 0; n <= MOST_ELEMENTS; n += 1) b.box({ x: n * 20, y: 0, w: 10, h: 10 });
    });
    expect(said).toEqual([`${MOST_ELEMENTS + 1} things on the board: at most ${MOST_ELEMENTS}`]);

    const heavy = await wrongWith(desk, offered, (b) => void pair(b));
    heavy.scene.elements[0]!.text = "x".repeat(MOST_BYTES);
    expect(faults(heavy.scene, heavy.drawn, offered)).toEqual([
      expect.stringMatching(new RegExp(`^\\d+ bytes: at most ${MOST_BYTES}$`)),
    ]);
  });
});
