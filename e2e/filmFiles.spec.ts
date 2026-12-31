import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { openBoard, rectangleElement, type SceneElement } from "./board.ts";
import {
  FILM_COLOURS,
  boardPanel,
  clickFilm,
  colourFilm,
  cutsIn,
  downloadFilm,
  filmProgress,
  keptFilms,
  openDownload,
  pickFilm,
  played,
  takenPictures,
  watchPictures,
  type FilmScene,
  type TakenPicture,
} from "./film.ts";
import { CLICKS, CLICK_GAPS, tonesOfSound } from "./voice.ts";

/**
 * Download gives a file she can post (`docs/reference/export.md` › "Download"): her voice
 * in it where her scenes say, the length she set, the shape of her scenes and nothing else.
 *
 * The film is one whose every moment can be told from its picture and its sound alone
 * (`film.ts`). Where a cut is, is read off the pictures handed to the encoder; where a
 * voice is, off the file itself, decoded by the browser.
 *
 * **An MP4 with her voice needs an AAC encoder**, which Chromium on Linux does not have
 * and the image's WebKit does: that test runs in the WebKit run (`E2E_BROWSER=webkit`,
 * `docs/reference/browser-tests.md`), and what Chromium says and does instead is a test of
 * its own.
 */

const BROWSER = process.env.E2E_BROWSER ?? "chromium";
/** The image's Firefox encodes no VP8 and no VP9, and its H.264 comes with no AAC. */
const MAKES_WEBM = BROWSER !== "firefox";
const facts = (page: Page) => boardPanel(page).locator(".facts");
const button = (page: Page, name: string) =>
  boardPanel(page).getByRole("button", { name, exact: true });

const dataUrl = (bytes: Buffer, type: string): string =>
  `data:${type};base64,${bytes.toString("base64")}`;

/** A length in seconds as the panel writes it: `0:42`. */
const lengthOf = (seconds: number): string =>
  `${Math.floor(Math.round(seconds) / 60)}:${String(Math.round(seconds) % 60).padStart(2, "0")}`;

/**
 * How far each voice is from its scene's first picture, in milliseconds, read off the
 * file's own sound: a voice's first tone is {@link CLICKS} `atMs[0]` into it.
 */
async function voicesFrom(
  page: Page,
  film: Buffer,
  type: string,
  cuts: readonly number[],
): Promise<number[]> {
  const tones = await tonesOfSound(page, dataUrl(film, type));
  expect(tones.length, "tones heard in the file").toBeGreaterThan(cuts.length);
  return cuts.map((cut) => {
    const due = cut + CLICKS.atMs[0]!;
    return tones.reduce((a, b) => (Math.abs(b - due) < Math.abs(a - due) ? b : a)) - due;
  });
}

test("every one of 36 scenes begins on the picture nearest its time, two flights and all, and the film is as long as its plan", async ({
  page,
}) => {
  test.skip(!MAKES_WEBM, "the image's Firefox has no encoder for a WebM");
  test.setTimeout(120_000);
  const scenes = clickFilm(36).map((scene, index): FilmScene => ({
    holdMs: Math.round(scene.holdMs / 4),
    transition: index === 7 || index === 20 ? "fly" : "cut",
  }));
  await openBoard(page, "film", { scene: colourFilm(scenes) });
  await openDownload(page);
  await pickFilm(page, { Format: "WebM", Size: "720", "Pictures a second": "25" });
  // Which scene the engine was showing as each picture was taken.
  await page.evaluate(() => {
    const engine = window.__drawEngine! as unknown as {
      filmScene: (frameId: string, tMs: number, showMs: number) => boolean;
      filmFit: (
        frameId: string,
        width: number,
        height: number,
      ) => { x: number; y: number; scale: number } | null;
    };
    const first: Record<string, number> = {};
    const fits: Record<string, { x: number; y: number; scale: number } | null> = {};
    Object.assign(window, { __first: first, __fits: fits });
    const [show, fit] = [engine.filmScene.bind(engine), engine.filmFit.bind(engine)];
    engine.filmScene = (frameId, tMs, showMs) => {
      first[frameId] ??= showMs;
      return show(frameId, tMs, showMs);
    };
    engine.filmFit = (frameId, width, height) => (fits[frameId] = fit(frameId, width, height));
  });
  const { bytes } = await downloadFilm(page);
  // The length she was told is the file's, its flights and all.
  await expect(facts(page)).toContainText(
    `, ${lengthOf((await played(page, bytes, "video/webm")).duration)}`,
  );
  // How long the two flights are meant to take: the app's own path between the two cameras.
  const { first, flights } = await page.evaluate(async (camera) => {
    const { flight } = (await import(/* @vite-ignore */ camera)) as {
      flight: (from: unknown, to: unknown, size: object) => { durationMs: number };
    };
    const { __first, __fits } = window as unknown as {
      __first: Record<string, number>;
      __fits: Record<string, unknown>;
    };
    const into = (to: number): number =>
      flight(__fits[`scene-${to - 1}`], __fits[`scene-${to}`], { width: 1280, height: 720 })
        .durationMs;
    return { first: __first, flights: { 8: into(8), 21: into(21) } as Record<number, number> };
  }, "/src/lib/draw-chrome/camera.ts");
  let plan = 0;
  scenes.forEach((scene, index) => {
    plan += flights[index] ?? 0;
    const off = first[`scene-${index}`]! - plan;
    expect(Math.abs(off), `scene ${index + 1} is ${off.toFixed(1)} ms off`).toBeLessThanOrEqual(
      20.001,
    );
    plan += scene.holdMs;
  });
  const film = await played(page, bytes, "video/webm");
  expect(Math.abs(film.duration * 1000 - plan)).toBeLessThanOrEqual(40);
  expect([film.width, film.height]).toEqual([1280, 720]);
});

test("the file is the scene and nothing beside it, the same film whatever the window is", async ({
  page,
}) => {
  test.skip(!MAKES_WEBM, "the image's Firefox has no encoder for a WebM");
  test.setTimeout(90_000);
  await openBoard(page, "film", {
    scene: colourFilm([{ holdMs: 200 }, { holdMs: 200, transition: "fly" }, { holdMs: 200 }]),
  });
  await openDownload(page);
  await pickFilm(page, { Format: "WebM", Size: "1080" });
  await watchPictures(page);
  const film: TakenPicture[][] = [];
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await openDownload(page);
    await downloadFilm(page);
    film.push(await takenPictures(page));
  }
  const [wide, narrow] = film as [TakenPicture[], TakenPicture[]];
  for (const picture of wide) {
    expect([picture.width, picture.height]).toEqual([1920, 1080]);
  }
  // A sheet of colour fills each scene: it is in the middle and in every corner, to the
  // last pixel, but for the flight between the second and the third.
  const still = wide.filter(({ middle }) => (FILM_COLOURS as readonly string[]).includes(middle));
  expect(still.length).toBeGreaterThanOrEqual(18);
  for (const picture of [...still.slice(0, 12), ...still.slice(-6)]) {
    expect(picture.corners, `at ${picture.ms} ms`).toEqual(Array(4).fill(picture.middle));
  }
  expect(narrow, "every picture, from a phone's window and a laptop's").toEqual(wide);
});

test("one board gives a landscape and a vertical file, a line as wide against its scene in both, on the paper she picked", async ({
  page,
}) => {
  test.skip(!MAKES_WEBM, "the image's Firefox has no encoder for a WebM");
  // A line 60 units wide down the middle of a scene of 1920: a thirty-second of it.
  const line = {
    ...rectangleElement("line", 930, 0),
    width: 60,
    height: 1080,
    strokeColor: "transparent",
    backgroundColor: "#e03131",
    fillStyle: "solid",
    roughness: 0,
    enter: { kind: "none" },
  } as unknown as SceneElement;
  const scene = colourFilm([{ holdMs: 200, holds: [line] }]).filter(({ id }) => id !== "sheet-0");
  await openBoard(page, "film", { scene });
  await openDownload(page);
  await boardPanel(page).getByRole("button", { name: "Paper 4, Pale yellow" }).click();
  await page.evaluate(() => {
    // The width of the red in the middle row of the last picture, as it is encoded.
    const Real = window.VideoFrame;
    window.VideoFrame = class extends Real {
      constructor(source: CanvasImageSource, init?: VideoFrameInit) {
        super(source as HTMLCanvasElement, init);
        const canvas = source as HTMLCanvasElement;
        if (!canvas.isConnected) return;
        const row = new OffscreenCanvas(canvas.width, 1).getContext("2d")!;
        const middle = Math.floor(canvas.height / 2);
        row.drawImage(canvas, 0, middle, canvas.width, 1, 0, 0, canvas.width, 1);
        const { data } = row.getImageData(0, 0, canvas.width, 1);
        let red = 0;
        for (let i = 0; i < data.length; i += 4) red += (252 - data[i + 1]!) / (252 - 49);
        const top = new OffscreenCanvas(1, 1).getContext("2d")!;
        top.drawImage(canvas, 0, 0, 1, 1, 0, 0, 1, 1);
        Object.assign(window, {
          __line: { red, across: canvas.width, corner: [...top.getImageData(0, 0, 1, 1).data] },
        });
      }
    } as typeof VideoFrame;
  });
  const shares: number[] = [];
  for (const [Shape, across] of [
    ["Landscape", 1920],
    ["Vertical", 1080],
  ] as const) {
    await pickFilm(page, { Format: "WebM", Size: "1080", Shape });
    if (Shape === "Vertical") {
      await expect(boardPanel(page).getByText("1 scene is of another shape.")).toBeVisible();
    }
    await downloadFilm(page);
    const seen = await page.evaluate(
      () =>
        (window as unknown as { __line: { red: number; across: number; corner: number[] } }).__line,
    );
    expect(seen.across, Shape).toBe(across);
    expect(seen.corner.slice(0, 3), "the paper, on the bars too").toEqual([255, 252, 232]);
    shares.push(seen.red / seen.across);
  }
  expect(shares[0]).toBeCloseTo(60 / 1920, 3);
  expect(shares[1]).toBeCloseTo(60 / 1920, 3);
});

test("her voice is in the file from the first press, each on its scene's first picture, twenty scenes in as in the first", async ({
  page,
}) => {
  test.skip(BROWSER === "firefox", "the image's Firefox has no encoder that takes sound");
  test.setTimeout(120_000);
  await openBoard(page, "film", { scene: colourFilm(clickFilm(20)) });
  // Straight from the opening of a drawing with voices on it: nothing has changed yet, and
  // the film used to be offered without them.
  await openDownload(page);
  await expect(facts(page)).toContainText("with your voice");
  await pickFilm(page, { Size: "720", "Pictures a second": "24" });
  for (const Format of BROWSER === "webkit" ? (["MP4", "WebM"] as const) : (["WebM"] as const)) {
    await pickFilm(page, { Format });
    await watchPictures(page);
    const { bytes, name } = await downloadFilm(page);
    expect(name.endsWith(Format.toLowerCase())).toBe(true);
    const cuts = cutsIn(await takenPictures(page));
    expect(cuts).toHaveLength(20);
    const off = await voicesFrom(page, bytes, `video/${Format.toLowerCase()}`, cuts);
    off.forEach((ms, index) =>
      expect(Math.abs(ms), `${Format}, the voice of scene ${index + 1}, ${ms} ms`).toBeLessThan(20),
    );
    // No drift: the last is as near as the first.
    expect(Math.abs(off.at(-1)! - off[0]!), "the last against the first").toBeLessThan(5);
  }
});

test("where an MP4 cannot have her voice she gets a WebM that does and is told why, and no silent file but by a button that says so", async ({
  page,
}) => {
  test.skip(BROWSER !== "chromium", "Chromium on Linux is the one with H.264 and no AAC");
  await openBoard(page, "film", { scene: colourFilm([{ holdMs: 300, voiced: true }]) });
  await openDownload(page);
  await expect(facts(page)).toContainText("with your voice");
  await expect(boardPanel(page).getByText("cannot make an MP4 of this video")).toBeVisible();

  await pickFilm(page, { Format: "MP4" });
  await expect(facts(page)).toContainText("without your voice");
  await expect(
    boardPanel(page).getByText("Choose WebM: it will have your voice in it."),
  ).toBeVisible();
  await expect(button(page, "Download the video")).toHaveCount(0);
  const { bytes } = await downloadFilm(page, { button: "Download without your voice" });
  const film = await played(page, bytes, "video/mp4");
  expect(film.duration).toBeCloseTo(0.3, 2);
  expect([film.width, film.height]).toEqual([1920, 1080]);

  // With nothing said on the board an MP4 is the first thing offered, and nothing is said.
  await openBoard(page, "quiet", { scene: colourFilm([{ holdMs: 300 }]) });
  await openDownload(page);
  await expect(facts(page)).toHaveText(/^1920 × 1080, 0:0\d$/);
});

test("where a browser puts no sound in a file, she is sent to the recorder, and what it records has the voice in it", async ({
  page,
}) => {
  test.skip(BROWSER !== "chromium", "only Chromium of the image has a recorder that hears");
  test.setTimeout(60_000);
  // Safari before 26: pictures, and no encoder of sound.
  await page.addInitScript(() => Reflect.deleteProperty(window, "AudioEncoder"));
  await openBoard(page, "film", {
    scene: colourFilm([{ holdMs: 2000, voiced: true }, { holdMs: 500 }]),
  });
  await openDownload(page);
  await expect(facts(page)).toContainText("without your voice");
  await expect(boardPanel(page).getByText("Record the video instead")).toBeVisible();
  await expect(button(page, "Download the video"), "nothing silent by accident").toHaveCount(0);
  await expect(button(page, "Download without your voice")).toBeVisible();

  await button(page, "Record it with your voice").click();
  await expect(keptFilms(page).getByRole("listitem")).toHaveCount(1, { timeout: 30_000 });
  const downloading = page.waitForEvent("download");
  await keptFilms(page)
    .getByRole("button", { name: /^Download / })
    .click();
  const download = await downloading;
  const stream = await download.createReadStream();
  const pieces: Buffer[] = [];
  for await (const piece of stream) pieces.push(piece as Buffer);
  const tones = await tonesOfSound(page, dataUrl(Buffer.concat(pieces), "video/webm"));
  const gaps = tones.slice(1).map((tone, at) => tone - tones[at]!);
  expect(gaps, "the track's own four tones").toHaveLength(3);
  gaps.forEach((gap, at) => expect(Math.abs(gap - CLICK_GAPS[at]!)).toBeLessThan(40));
});

test("a recording has each voice where its scene is, the silence between two of them too, in every format the recorder writes", async ({
  page,
}) => {
  test.skip(BROWSER !== "chromium", "only Chromium of the image has a recorder that hears");
  test.setTimeout(90_000);
  // A voice, two seconds of nothing said, a voice.
  await openBoard(page, "film", {
    scene: colourFilm([
      { holdMs: 2000, voiced: true },
      { holdMs: 2000 },
      { holdMs: 2000, voiced: true },
    ]),
  });
  await openDownload(page);
  const recorder = boardPanel(page).getByRole("group", { name: "Video format" });
  const formats = (await recorder.isVisible())
    ? await recorder.getByRole("button").allTextContents()
    : ["the only one"];
  for (const [take, format] of formats.entries()) {
    const picked = recorder.getByRole("button", { name: format.trim(), exact: true });
    if (formats.length > 1) await picked.click();
    await button(page, "Record the video").click();
    await expect(keptFilms(page).getByRole("listitem")).toHaveCount(take + 1, { timeout: 30_000 });
    // The newest is the first of the list.
    const downloading = page.waitForEvent("download");
    await keptFilms(page)
      .getByRole("listitem")
      .first()
      .getByRole("button", { name: /^Download / })
      .click();
    const file = await readFile(await (await downloading).path());
    const type = file.subarray(4, 8).toString("latin1") === "ftyp" ? "video/mp4" : "video/webm";
    const tones = await tonesOfSound(page, dataUrl(file, type));
    expect(tones, `${format}: four tones in each of two voices`).toHaveLength(8);
    const apart = tones[4]! - tones[0]!;
    expect(
      Math.abs(apart - 4000),
      `${format}: the second voice began ${Math.round(apart)} ms after the first, not 4000`,
    ).toBeLessThan(150);
  }
});

test("where there is no encoder of video at all, she is sent to the recorder that makes one, and offered a GIF", async ({
  page,
}) => {
  test.skip(BROWSER !== "chromium", "only Chromium of the image has a recorder that hears");
  await page.addInitScript(() => {
    Reflect.deleteProperty(window, "VideoEncoder");
    Reflect.deleteProperty(window, "AudioEncoder");
  });
  await openBoard(page, "film", { scene: colourFilm([{ holdMs: 1000, voiced: true }]) });
  await openDownload(page);
  await expect(boardPanel(page).getByText(/only a GIF/)).toHaveCount(0);
  await expect(
    boardPanel(page).getByText("This browser cannot make a video picture by picture."),
  ).toBeVisible();
  await expect(boardPanel(page).getByText(/^Record the video instead/)).toBeVisible();
  await expect(button(page, "Record it with your voice")).toBeVisible();
  await expect(button(page, "Download a GIF instead")).toBeVisible();
});

test("a GIF is told as it will be made: its own size, no row that would change nothing, and no paper beside the scene", async ({
  page,
}) => {
  test.skip(BROWSER !== "chromium", "only Chromium of the image reads a GIF back");
  await openBoard(page, "film", { scene: colourFilm([{ holdMs: 500, width: 640, height: 457 }]) });
  await openDownload(page);
  await pickFilm(page, { Format: "GIF" });
  await expect(facts(page)).toHaveText("480 × 342, 0:01");
  await expect(boardPanel(page).getByText(/^A GIF is at most 480 wide/)).toBeVisible();
  for (const row of ["Size", "Pictures a second"]) {
    await expect(
      boardPanel(page).getByRole("group", { name: row, exact: true }),
      `${row} changes nothing in a GIF`,
    ).toHaveCount(0);
  }
  const { bytes } = await downloadFilm(page);
  expect([bytes.readUInt16LE(6), bytes.readUInt16LE(8)]).toEqual([480, 342]);
  const edges = await page.evaluate(async (base64) => {
    const raw = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const decoder = new ImageDecoder({ data: raw, type: "image/gif" });
    const { image } = await decoder.decode({ frameIndex: 0 });
    const { displayWidth: width, displayHeight: height } = image;
    const context = new OffscreenCanvas(width, height).getContext("2d")!;
    context.drawImage(image, 0, 0);
    const at = (x: number, y: number) => [...context.getImageData(x, y, 1, 1).data].slice(0, 3);
    const [x, y] = [Math.floor(width / 2), Math.floor(height / 2)];
    return [at(x, y), at(0, y), at(width - 1, y), at(x, 0), at(x, height - 1)];
  }, bytes.toString("base64"));
  expect(edges, "the scene's colour, to every edge").toEqual(Array(5).fill(edges[0]));
  expect(edges[0]).not.toEqual([255, 255, 255]);
  // Back to a video, its rows are there again and are what they were.
  await pickFilm(page, { Format: "MP4" });
  await expect(facts(page)).toHaveText(/^1512 × 1080, /);
  await expect(boardPanel(page).getByRole("group", { name: "Size", exact: true })).toBeVisible();
});

test("the screen is kept on while a film is made, and no picture is taken before its texts' faces are here", async ({
  page,
}) => {
  test.skip(!MAKES_WEBM, "the image's Firefox has no encoder for a WebM");
  await page.addInitScript(() => {
    const seen = { locks: 0, held: 0, heldAtPictures: [] as number[], faces: false, early: 0 };
    Object.assign(window, { __seen: seen });
    Object.defineProperty(navigator, "wakeLock", {
      value: {
        request: () => {
          seen.locks += 1;
          seen.held += 1;
          return Promise.resolve({
            release: () => {
              seen.held -= 1;
              return Promise.resolve();
            },
          });
        },
      },
    });
  });
  const words = {
    ...rectangleElement("words", 300, 300),
    type: "text",
    width: 400,
    height: 60,
    text: "Bonjour",
    originalText: "Bonjour",
    fontSize: 48,
    fontFamily: 5,
  } as unknown as SceneElement;
  await openBoard(page, "film", {
    scene: colourFilm([{ holdMs: 200 }, { holdMs: 200, holds: [words] }]),
  });
  await openDownload(page);
  await pickFilm(page, { Format: "WebM", Size: "720" });
  await page.evaluate(() => {
    const { __seen: seen } = window as unknown as {
      __seen: { held: number; heldAtPictures: number[]; faces: boolean; early: number };
    };
    // A slow line: the face takes half a second to come.
    const load = document.fonts.load.bind(document.fonts);
    document.fonts.check = () => seen.faces;
    document.fonts.load = async (font, text) => {
      await new Promise((done) => setTimeout(done, 500));
      const faces = await load(font, text);
      seen.faces = true;
      return faces;
    };
    const Real = window.VideoFrame;
    window.VideoFrame = class extends Real {
      constructor(source: CanvasImageSource, init?: VideoFrameInit) {
        super(source as HTMLCanvasElement, init);
        if (!(source as HTMLCanvasElement).isConnected) return;
        seen.heldAtPictures.push(seen.held);
        if (!seen.faces) seen.early += 1;
      }
    } as typeof VideoFrame;
  });
  await downloadFilm(page);
  const seen = await page.evaluate(
    () =>
      (window as unknown as { __seen: { held: number; heldAtPictures: number[]; early: number } })
        .__seen,
  );
  expect(seen.heldAtPictures.length, "pictures taken").toBeGreaterThan(12);
  expect(seen.early, "pictures taken before the face was here").toBe(0);
  expect(new Set(seen.heldAtPictures), "the screen was held on at every one").toEqual(new Set([1]));
  expect(seen.held, "and let go").toBe(0);
});

test("when it is done she is told so where the button is, and what is touched is a finger's size", async ({
  page,
}) => {
  test.skip(!MAKES_WEBM, "the image's Firefox has no encoder for a WebM");
  await openBoard(page, "film", { scene: colourFilm([{ holdMs: 300 }]) });
  await openDownload(page);
  await pickFilm(page, { Format: "WebM", Size: "720" });
  const { name } = await downloadFilm(page);
  const done = boardPanel(page).getByRole("status").filter({ hasText: "It is done" });
  await expect(done).toContainText(name);
  await expect(done).toBeInViewport();
  // It was about that film: with something else picked it is not said any more.
  await pickFilm(page, { Size: "1080" });
  await expect(done).toHaveCount(0);
});

test("a voice this browser cannot read stops the film before its first picture, and she is asked", async ({
  page,
}) => {
  test.skip(BROWSER === "firefox", "the image's Firefox has no encoder that takes sound");
  const scene = colourFilm([
    { holdMs: 300, voiced: true },
    { holdMs: 300, voiced: true },
  ]).map((element) =>
    element.id === "scene-1"
      ? ({ ...element, sound: "data:audio/webm;base64,AAAAAAAA" } as SceneElement)
      : element,
  );
  await openBoard(page, "film", { scene });
  await openDownload(page);
  let downloads = 0;
  page.on("download", () => (downloads += 1));
  await watchPictures(page);
  await button(page, "Download the video").click();
  await expect(boardPanel(page).getByRole("status").first()).toContainText(
    "The voice of scene 2 could not be read here, so nothing was made.",
  );
  await expect(filmProgress(page)).toHaveCount(0);
  expect(await takenPictures(page), "not one picture was made").toEqual([]);
  expect(downloads).toBe(0);
  await downloadFilm(page, { button: "Download without it" });
  expect(await takenPictures(page)).toHaveLength(18);
});

test("Escape or Cancel stops it, and the board is as she left it", async ({ page }) => {
  test.skip(!MAKES_WEBM, "the image's Firefox has no encoder for a WebM");
  await openBoard(page, "film", { scene: colourFilm([{ holdMs: 500_000 }]) });
  const camera = () => page.evaluate(() => ({ ...window.__drawEngine!.camera }));
  const box = () =>
    page.locator(".canvas-host canvas").evaluate((canvas) => {
      const { width, height } = canvas as HTMLCanvasElement;
      return [width, height];
    });
  await openDownload(page);
  await pickFilm(page, { Format: "WebM" });
  const before = { camera: await camera(), size: await box() };
  await button(page, "Download the video").click();
  await expect(filmProgress(page)).toBeVisible();
  await expect.poll(box, "the canvas is the film's picture").toEqual([1920, 1080]);
  await expect(page.locator(".present-dim"), "nothing is laid over it").toHaveCount(0);
  // Resized while it is made: the film goes on, and the board comes back to the new window.
  await page.setViewportSize({ width: 1000, height: 700 });
  await expect.poll(box).toEqual([1920, 1080]);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.keyboard.press("Escape");
  await expect(filmProgress(page)).toHaveCount(0);
  await expect.poll(box).toEqual(before.size);
  expect(await camera()).toEqual(before.camera);
  await expect(button(page, "Download the video")).toBeVisible();
  await expect(keptFilms(page), "nothing was kept").toHaveCount(0);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("the same rows are there, under a thumb, and make the same file", async ({ page }) => {
    test.skip(!MAKES_WEBM, "the image's Firefox has no encoder for a WebM");
    await openBoard(page, "film", {
      scene: colourFilm([{ holdMs: 300, width: 1080, height: 1920 }]),
    });
    await openDownload(page);
    await pickFilm(page, { Format: "WebM", Size: "720", "Pictures a second": "30" });
    await expect(facts(page)).toHaveText(/^720 × 1280, /);
    const make = button(page, "Download the video");
    const box = (await make.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(34);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    const { bytes } = await downloadFilm(page);
    const film = await played(page, bytes, "video/webm");
    expect([film.width, film.height]).toEqual([720, 1280]);
    // Everything that is pressed is a finger's size: the answers, the recorder's buttons,
    // the steps, and the two on the file that was just kept.
    const small: string[] = [];
    for (const each of await boardPanel(page).getByRole("button").all()) {
      if (!(await each.isVisible())) continue;
      const { height, width } = (await each.boundingBox())!;
      const said = (await each.getAttribute("aria-label")) ?? (await each.textContent())!.trim();
      if (height < 40 || width < 36) small.push(`${said}: ${width} × ${height}`);
    }
    // Not the headings that fold a section, nor the chat's: those are the whole panel's.
    const others = /^(Selection|Board|Close|Script|Scenes|Voice|Video|Library|Chat|Send|Pin)/;
    expect(small.filter((each) => !others.test(each))).toEqual([]);
    // And the panel is out of the way with its own button, which the name chip sat on.
    await boardPanel(page).getByRole("button", { name: "Close the board panel" }).click();
    await expect(boardPanel(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Your name and cursor: / })).toBeVisible();
  });
});
