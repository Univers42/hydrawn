import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  camera,
  focusBoard,
  openBoard,
  patchedElements,
  rectangleElement,
  regionInk,
  sceneElements,
  type SceneElement,
  waitForCameraLanded,
  wayChoice,
  wayRow,
} from "./board.ts";
import { regionPixels } from "./pictures.ts";

/**
 * "New presentation": a script and a shape become scenes (`docs/reference/make-a-video.md`).
 *
 * The roadmap's proof, through the dialog a person uses: seven French sentences pasted
 * with Vertical are seven frames of 1080 by 1920 in order, each with its sentence as its
 * note and as a text inside it, each lasting what its words come to, the total shown, and
 * one undo takes all of it away. Then what the rest of the flow hangs on: the strip of
 * steps at the top of the board tab, a sentence reworded in the Script section, a typed
 * time let go again, and Play with its slider at the top of a scene's rows — on a
 * desktop, a phone and a tablet.
 *
 * `/v1/**` is stubbed (`openBoard`): nothing here depends on a server.
 */

const SENTENCES = [
  "Comment fait-on une carte de géographie ?",
  "D'abord, il faut mesurer le terrain.",
  "Des géomètres parcourent le pays avec leurs instruments, village après village, pendant des années.",
  "Ensuite, on dessine.",
  "Chaque route, chaque rivière et chaque maison reçoit son symbole.",
  "C'est long !",
  "Aujourd'hui, les satellites font ce travail en quelques heures, et la carte tient dans une poche.",
];
/** One paragraph, as a script is pasted: where each sentence ends is the browser's to find. */
const SCRIPT = SENTENCES.join(" ");
/** `max(2 s, words × 0.4 s)` for 7, 6, 14, 3, 10, 2 and 16 words. */
const TARGETS = [2800, 2400, 5600, 2000, 4000, 2000, 6400];

type Shape = "Landscape" | "Vertical" | "Square";

const boardTab = (page: Page) => page.getByRole("dialog", { name: "Board" });
const steps = (page: Page) => page.getByRole("navigation", { name: "The steps of a video" });
const section = (page: Page, name: string) =>
  boardTab(page).getByRole("heading", { name, exact: true }).getByRole("button");

/** Opens "New presentation" from the main menu and writes the script and the shape in. */
async function writeVideo(
  page: Page,
  shape: Shape,
  tap = false,
  script = SCRIPT,
): Promise<Locator> {
  const press = (target: Locator) => (tap ? target.tap() : target.click());
  await press(page.getByRole("button", { name: "Open main menu" }));
  await press(page.getByRole("menuitem", { name: "New presentation…" }));
  const dialog = page.getByRole("dialog", { name: "New presentation" });
  await dialog.getByRole("textbox", { name: "Your script" }).fill(script);
  // The card is the control a person presses; the radio under it is what is checked.
  await press(dialog.getByText(shape, { exact: true }));
  await expect(dialog.getByRole("radio", { name: new RegExp(`^${shape}`) })).toBeChecked();
  return dialog;
}

async function makeVideo(page: Page, shape: Shape, tap = false, script = SCRIPT): Promise<void> {
  const dialog = await writeVideo(page, shape, tap, script);
  const make = dialog.getByRole("button", { name: "Make the scenes" });
  await (tap ? make.tap() : make.click());
  await expect(dialog).toBeHidden();
}

const frames = async (page: Page) =>
  (await sceneElements(page)).filter((element) => element.type === "frame");

const plan = (page: Page) => page.evaluate(() => window.__drawEngine!.scenePlan());

/**
 * Where each of `targets` is, all read in one go. Two `boundingBox()` are two moments, and
 * a frame may pass between them: a tablet's popover is placed for a few rows and moved up to
 * its real height as its first frame is laid out, before it is painted. A box read ahead of
 * that and one read after it are on two different popovers.
 */
async function boxesOf(page: Page, targets: Locator[]) {
  const nodes = await Promise.all(targets.map((target) => target.elementHandle()));
  return page.evaluate(
    (all) =>
      all.map((node) => {
        const { x, y, width, height } = node!.getBoundingClientRect();
        return { x, y, width, height };
      }),
    nodes,
  );
}

/** Holds that `rows` are on the screen from the top down, in the order given. */
async function expectTopDown(page: Page, rows: Locator[]): Promise<void> {
  const boxes = await boxesOf(page, rows);
  for (const [index, box] of boxes.entries()) {
    expect(box.height, `row ${index + 1} is drawn`).toBeGreaterThan(0);
    if (index > 0) {
      expect(box.y, `row ${index + 1} is under the one before`).toBeGreaterThan(
        boxes[index - 1]!.y,
      );
    }
  }
}

/** How much ink the canvas has where `element` is, by the engine's own camera. */
async function inkOn(page: Page, element: SceneElement): Promise<number> {
  const view = await camera(page);
  return regionInk(page, {
    left: element.x * view.scale + view.x,
    top: element.y * view.scale + view.y,
    right: (element.x + element.width) * view.scale + view.x,
    bottom: (element.y + element.height) * view.scale + view.y,
  });
}

test("a seven-sentence script and Vertical become seven scenes with their sentences, and one undo takes them away", async ({
  page,
}) => {
  await openBoard(page, "new-video");
  const dialog = await writeVideo(page, "Vertical");

  // Before anything is made, she is shown what it will make: each scene, and the total.
  const preview = dialog.getByRole("list", { name: "The scenes it makes" }).getByRole("listitem");
  await expect(preview).toHaveCount(7);
  await expect(preview.nth(2)).toContainText(SENTENCES[2]!);
  await expect(preview.nth(2)).toContainText("5.6 s");
  await expect(dialog.getByRole("status")).toHaveText("7 scenes, about 0:25");
  await dialog.getByRole("button", { name: "Make the scenes" }).click();
  await expect(dialog).toBeHidden();

  // Seven frames of 1080 by 1920, in the order of the script.
  const made = await frames(page);
  expect(made).toHaveLength(7);
  for (const frame of made) {
    expect([frame.width, frame.height], frame.name ?? "").toEqual([1080, 1920]);
  }
  expect(made.map((frame) => frame.scene?.note)).toEqual(SENTENCES);
  expect(
    made.map((frame) => frame.scene?.target),
    "each lasts what its words come to",
  ).toEqual(TARGETS);
  expect(made.every((frame) => frame.scene?.hold === undefined)).toBe(true);

  // Each holds its sentence as a text of its own, inside it.
  const all = await sceneElements(page);
  expect(all).toHaveLength(14);
  for (const [index, frame] of made.entries()) {
    const held = all.filter((element) => element.frameId === frame.id);
    expect(held.map((element) => element.type)).toEqual(["text"]);
    const caption = held[0]!;
    expect(caption.originalText).toBe(SENTENCES[index]);
    expect(caption.x).toBeGreaterThan(frame.x);
    expect(caption.x + caption.width).toBeLessThan(frame.x + frame.width);
    expect(caption.y).toBeGreaterThan(frame.y + frame.height / 2);
    expect(caption.y + caption.height).toBeLessThan(frame.y + frame.height);
  }

  // And by the engine's own plan each scene is its target long: written in, then held.
  const planned = await plan(page);
  expect(planned.map((scene) => scene.frameId)).toEqual(made.map((frame) => frame.id));
  for (const [index, scene] of planned.entries()) {
    expect(scene.drawMs, "its caption is written in").toBeGreaterThan(0);
    expect(scene.drawMs + scene.holdMs).toBeCloseTo(TARGETS[index]!, 6);
  }

  // The board tab is on its first step: her sentences, each with its length, and the total.
  await expect(steps(page).getByRole("button", { name: "Script" })).toHaveAttribute(
    "aria-current",
    "step",
  );
  for (const [index, sentence] of SENTENCES.entries()) {
    await expect(boardTab(page).getByLabel(`What is said in scene ${index + 1}`)).toHaveValue(
      sentence,
    );
  }
  await expect(boardTab(page).getByText("7 scenes, 0:25 in all")).toBeVisible();

  // All of it was sent to be saved, the sentences and the lengths with it: a field the
  // save path did not know would be gone after a reload.
  await expect
    .poll(async () => {
      // The last copy of each frame that was sent, in the order they were first sent.
      const sent = new Map<string, SceneElement>();
      for (const element of await patchedElements(page)) {
        if (element.type === "frame") sent.set(element.id, element);
      }
      return [...sent.values()].map((frame) => frame.scene);
    })
    .toEqual(SENTENCES.map((note, index) => ({ note, target: TARGETS[index] })));

  // One undo, and none of it is left; one redo, and all of it is back. With the key, from
  // wherever closing the dialog left the focus: nothing on the board has been pressed.
  await page.keyboard.press("Control+z");
  await expect.poll(() => sceneElements(page)).toHaveLength(0);
  await page.keyboard.press("Control+Shift+z");
  await expect
    .poll(async () => (await frames(page)).map((frame) => frame.scene?.note))
    .toEqual(SENTENCES);
});

test("Ctrl+Enter makes the scenes from any answer of the dialog, and a quoted French sentence is one scene", async ({
  page,
}) => {
  await openBoard(page, "new-video");
  const dialog = await writeVideo(page, "Landscape");
  await dialog
    .getByRole("textbox", { name: "Your script" })
    .fill("« C'est une honte ! » écrivaient les artistes de l'époque. Elle est toujours là.");
  // The last thing she chose is where the keys are: a shape, or how it is cut.
  await dialog.getByText("Square", { exact: true }).click();
  await expect(dialog.getByRole("radio", { name: /^Square/ })).toBeChecked();
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(dialog).toBeHidden();
  expect((await frames(page)).map((frame) => frame.scene?.note)).toEqual([
    "« C'est une honte ! » écrivaient les artistes de l'époque.",
    "Elle est toujours là.",
  ]);
});

test("the strip's steps are the ones with a section, and each opens its own and folds the others", async ({
  page,
}) => {
  await openBoard(page, "new-video");
  await makeVideo(page, "Landscape");

  // Four of the five today: Look has no section to open yet.
  await expect(steps(page).getByRole("button")).toHaveText([
    /^1\s*Script$/,
    /^2\s*Pictures$/,
    /^3\s*Voice$/,
    /^4\s*Download$/,
  ]);

  const open = async () => ({
    script: await section(page, "Script").getAttribute("aria-expanded"),
    scenes: await section(page, "Scenes").getAttribute("aria-expanded"),
    voice: await section(page, "Voice").getAttribute("aria-expanded"),
    video: await section(page, "Video").getAttribute("aria-expanded"),
  });
  expect(await open()).toEqual({ script: "true", scenes: "false", voice: "false", video: "false" });

  await steps(page).getByRole("button", { name: "Pictures" }).click();
  expect(await open()).toEqual({ script: "false", scenes: "true", voice: "false", video: "false" });
  await expect(steps(page).getByRole("button", { name: "Pictures" })).toHaveAttribute(
    "aria-current",
    "step",
  );
  await expect(
    steps(page).getByText("Open a scene, then draw or bring in what it shows."),
  ).toBeVisible();
  await expect(boardTab(page).getByRole("button", { name: /^Scene 3:/ })).toBeVisible();

  // The Voice step: every scene with its sentence, and a way to say it.
  await steps(page).getByRole("button", { name: "Voice" }).click();
  expect(await open()).toEqual({ script: "false", scenes: "false", voice: "true", video: "false" });
  await expect(steps(page).getByText("Say each scene's sentence.")).toBeVisible();
  await expect(
    boardTab(page).getByRole("group", { name: "Voice of scene 7", exact: true }),
  ).toBeVisible();

  await steps(page).getByRole("button", { name: "Download" }).click();
  expect(await open()).toEqual({ script: "false", scenes: "false", voice: "false", video: "true" });
  await expect(boardTab(page).getByRole("button", { name: "Download the video" })).toBeVisible();

  // A section opened by hand is hers: no step is the one she is on any more.
  await section(page, "Scenes").click();
  expect(await open()).toEqual({ script: "false", scenes: "true", voice: "false", video: "true" });
  await expect(steps(page).locator("[aria-current]")).toHaveCount(0);

  // And it is still the scenes of a landscape video underneath.
  for (const frame of await frames(page)) expect([frame.width, frame.height]).toEqual([1920, 1080]);
});

test("a sentence reworded in the Script section changes its scene's length, and a typed time can be let go", async ({
  page,
}) => {
  await openBoard(page, "new-video");
  await makeVideo(page, "Square");
  const fourth = (await frames(page))[3]!;
  expect([fourth.width, fourth.height]).toEqual([1080, 1080]);

  const sentence = boardTab(page).getByLabel("What is said in scene 4");
  await sentence.fill("Ensuite, on dessine la carte à la main.");
  await sentence.press("Enter");
  await expect
    .poll(async () => (await frames(page))[3]!.scene)
    .toEqual({ note: "Ensuite, on dessine la carte à la main.", target: 3200 });
  await expect(boardTab(page).getByText("7 scenes, 0:26 in all")).toBeVisible();
  // The caption that said the old sentence says the new one: what she is told to say, and
  // what her video shows, are the same words.
  const captionOf = async () =>
    (await sceneElements(page)).find((element) => element.frameId === fourth.id)!.originalText;
  expect(await captionOf()).toBe("Ensuite, on dessine la carte à la main.");

  // The undo key, straight after Enter: the board's own step, and not the text box's. The
  // browser put the old words back in the field alone, and the scene kept the new ones.
  await page.keyboard.press("ControlOrMeta+z");
  await expect
    .poll(async () => (await frames(page))[3]!.scene)
    .toEqual({ note: "Ensuite, on dessine.", target: 2000 });
  await expect(sentence).toHaveValue("Ensuite, on dessine.");
  expect(await captionOf()).toBe("Ensuite, on dessine.");
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(sentence).toHaveValue("Ensuite, on dessine la carte à la main.");
  await expect.poll(async () => (await frames(page))[3]!.scene?.target).toBe(3200);
  // And in the field, while she writes, it is the field's.
  await sentence.fill("Autre");
  await sentence.press("ControlOrMeta+z");
  await expect(sentence).toHaveValue("Ensuite, on dessine la carte à la main.");
  expect((await frames(page))[3]!.scene?.target, "the board was not undone").toBe(3200);
  await sentence.blur();

  // The scene's own rows say how long it lasts and what that comes from.
  await page.evaluate((id) => window.__drawEngine!.select([id]), fourth.id);
  await page.getByRole("tab", { name: "Frame" }).click();
  const panel = page.getByRole("complementary", { name: "Style inspector" });
  await expect(panel.getByText("Lasts 3.2 s")).toBeVisible();
  await expect(panel.getByText("from the words of its sentence")).toBeVisible();
  await expect(panel.getByRole("button", { name: "Go by its words again" })).toHaveCount(0);

  // A time she types comes first: the drawing, and then that long.
  const hold = panel.getByLabel("How long the finished scene stays, in seconds");
  await hold.fill("5");
  await hold.blur();
  await expect
    .poll(async () => (await frames(page))[3]!.scene)
    .toEqual({ hold: 5000, note: "Ensuite, on dessine la carte à la main.", target: 3200 });
  const drawing = (await plan(page))[3]!.drawMs;
  await expect(panel.getByText(`Lasts ${((drawing + 5000) / 1000).toFixed(1)} s`)).toBeVisible();
  await expect(panel.getByText("its drawing, then the time typed below")).toBeVisible();

  // Let go, the scene goes by its words again, and the estimate was never lost.
  await panel.getByRole("button", { name: "Go by its words again" }).click();
  await expect
    .poll(async () => (await frames(page))[3]!.scene)
    .toEqual({ note: "Ensuite, on dessine la carte à la main.", target: 3200 });
  await expect(panel.getByText("Lasts 3.2 s")).toBeVisible();
});

test("Ctrl+Z after Enter takes a kept sentence back on the board, and before it only the typing", async ({
  page,
}) => {
  await openBoard(page, "new-video");
  await makeVideo(page, "Square");
  const field = boardTab(page).getByLabel("What is said in scene 4");
  const note = async () => (await frames(page))[3]!.scene?.note;
  await field.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type(" Encore.");
  await page.keyboard.press("Enter");
  await expect.poll(note).toBe("Ensuite, on dessine. Encore.");

  await page.keyboard.press("Control+z");
  await expect.poll(note, "the board's own undo").toBe(SENTENCES[3]);
  await expect(field, "and the field says what is kept").toHaveValue(SENTENCES[3]!);
  await expect(field).toBeFocused();
  await page.keyboard.press("Control+Shift+z");
  await expect.poll(note).toBe("Ensuite, on dessine. Encore.");
  await expect(field).toHaveValue("Ensuite, on dessine. Encore.");

  await page.keyboard.press("Control+End");
  await page.keyboard.type(" Oui");
  await page.keyboard.press("Control+z");
  await expect(field, "what was being typed is the field's to undo").not.toHaveValue(/Oui/);
  expect(await note(), "and nothing of the board").toBe("Ensuite, on dessine. Encore.");
});

/** Whether every scene is clear of the panel and on the screen. */
const scenesInSight = (page: Page) =>
  page.evaluate(() => {
    const engine = window.__drawEngine!;
    const canvas = document.querySelector("canvas")!.getBoundingClientRect();
    const panel = document.querySelector(".panel")!.getBoundingClientRect();
    const { x, y, scale } = engine.camera;
    const scenes = (JSON.parse(engine.exportJson()).elements as SceneElement[]).filter(
      (each) => each.type === "frame",
    );
    return scenes.filter((frame) => {
      const left = canvas.left + frame.x * scale + x;
      const top = canvas.top + frame.y * scale + y;
      const right = left + frame.width * scale;
      const bottom = top + frame.height * scale;
      const under =
        left < panel.right && right > panel.left && top < panel.bottom && bottom > panel.top;
      return !under && left >= 0 && right <= innerWidth && top >= 0 && bottom <= innerHeight;
    }).length;
  });

test.describe("laptop 1366×768", () => {
  test.use({ viewport: { width: 1366, height: 768 } });

  test("the scenes New presentation made are beside the panel, and not under it", async ({
    page,
  }) => {
    await openBoard(page, "new-video");
    await makeVideo(page, "Landscape", false, SENTENCES.slice(0, 3).join(" "));
    await waitForCameraLanded(page);
    expect(await scenesInSight(page)).toBe(3);
  });
});

test("a board of frames nobody scripted keeps a quiet Script section, until she writes what a scene says", async ({
  page,
}) => {
  const plain = (id: string, x: number): SceneElement =>
    ({
      ...rectangleElement(id, x, 0),
      type: "frame",
      width: 400,
      height: 300,
      name: id,
    }) as SceneElement;
  await openBoard(page, "new-video", { scene: [plain("Intro", 0), plain("Outro", 600)] });
  await page.getByRole("button", { name: "Board panel", exact: true }).click();

  // Its scenes are listed once, in the Scenes section; the Script section is one line. The
  // panel was opened with the mouse, so the keys are still the board's.
  await expect(boardTab(page).getByRole("button", { name: "Scene 1: Intro" })).toBeVisible();
  await expect(page.getByRole("application")).toBeFocused();
  await expect(boardTab(page).getByText(/^No script yet\./)).toBeVisible();
  await expect(boardTab(page).getByLabel(/^What is said in scene/)).toHaveCount(0);
  await expect(boardTab(page).getByRole("button", { name: "New presentation…" })).toBeVisible();

  // Asked for, there is a field for each scene, and a sentence gives its scene a length.
  await boardTab(page).getByRole("button", { name: "Write what each scene says" }).click();
  const first = boardTab(page).getByLabel("What is said in scene 1");
  await expect(first).toHaveValue("");
  await expect(boardTab(page).getByLabel("What is said in scene 2")).toHaveValue("");
  await first.fill("Bonjour à tous, et bienvenue dans cette vidéo.");
  await first.press("Enter");
  await expect
    .poll(async () => (await frames(page))[0]!.scene)
    .toEqual({ note: "Bonjour à tous, et bienvenue dans cette vidéo.", target: 3200 });
  expect((await frames(page))[1]!.scene, "a scene nobody wrote for says nothing").toBeUndefined();
  expect((await plan(page)).map((scene) => scene.holdMs)).toEqual([3200, 1200]);
});

test("Play and its slider are at the top of a scene's rows: a moment is shown, written nowhere, and let go", async ({
  page,
}) => {
  await openBoard(page, "new-video");
  await makeVideo(page, "Landscape");
  const made = await frames(page);
  const scene = made[3]!; // "Ensuite, on dessine.": two seconds.
  const caption = (await sceneElements(page)).find((element) => element.frameId === scene.id)!;
  await page.evaluate((id) => window.__drawEngine!.select([id]), scene.id);
  await page.getByRole("tab", { name: "Frame" }).click();
  const panel = page.getByRole("complementary", { name: "Style inspector" });

  // At the top: above every row that sets the scene.
  const play = panel.getByRole("button", { name: "Play this scene" });
  const slider = panel.getByRole("slider", { name: "A moment of the scene" });
  const hold = panel.getByLabel("How long the finished scene stays, in seconds");
  await expectTopDown(page, [play, slider, hold]);

  // At rest the slider stands at the end: the scene as it is drawn.
  await expect(slider).toHaveValue("2000");
  await expect(slider).toHaveAttribute("aria-valuetext", "2.0 s of 2.0 s");
  const whole = await inkOn(page, caption);
  expect(whole, "the caption is on the board").toBeGreaterThan(0.01);
  const before = await page.evaluate(() => window.__drawEngine!.exportJson());
  const sent = (await patchedElements(page)).length;

  // Its first moment: nothing of it is written yet. Half-way in: some of it, not all.
  await slider.fill("0");
  await expect.poll(() => inkOn(page, caption), "its first moment is empty").toBe(0);
  await expect(slider).toHaveAttribute("aria-valuetext", "0.0 s of 2.0 s");
  const drawMs = (await plan(page))[3]!.drawMs;
  await slider.fill(String(Math.round(drawMs / 20) * 10));
  await expect
    .poll(() => inkOn(page, caption), "half of its drawing is part of its caption")
    .toBeGreaterThan(0);
  expect(await inkOn(page, caption)).toBeLessThan(whole * 0.8);

  // A way of looking: nothing in the drawing changed, and nothing was sent to be saved.
  expect(await page.evaluate(() => window.__drawEngine!.exportJson())).toBe(before);
  expect((await patchedElements(page)).length).toBe(sent);

  // Escape lets the moment go: the board is as it is drawn, and the slider at its end.
  await page.keyboard.press("Escape");
  await expect(slider).toHaveValue("2000");
  await expect.poll(() => inkOn(page, caption)).toBeCloseTo(whole, 3);
  expect(await page.evaluate(() => window.__drawEngine!.getSelection())).toEqual([scene.id]);

  // Play: the slider follows the scene's clock, and at the end the board is back.
  await play.click();
  const stop = panel.getByRole("button", { name: "Stop" });
  await expect(stop).toBeVisible();
  await expect
    .poll(async () => Number(await slider.inputValue()), "the slider moves with the scene")
    .toBeGreaterThan(100);
  expect(Number(await slider.inputValue())).toBeLessThan(2000);
  await expect(play, "it stops by itself when the scene is over").toBeVisible({ timeout: 15_000 });
  await expect(slider).toHaveValue("2000");
  await expect.poll(() => inkOn(page, caption)).toBeCloseTo(whole, 3);
});

/** How far into `element`'s box its ink begins, in pixels of the page. */
async function inkBegins(page: Page, element: SceneElement): Promise<number> {
  const view = await camera(page);
  const width = Math.round(element.width * view.scale);
  const height = Math.round(element.height * view.scale);
  const pixels = await regionPixels(page, {
    x: Math.round(element.x * view.scale + view.x),
    y: Math.round(element.y * view.scale + view.y),
    width,
    height,
  });
  const across = pixels.length / 4 / height;
  let first = across;
  for (let at = 0; at < pixels.length; at += 4) {
    if (pixels[at]! < 128) first = Math.min(first, (at / 4) % across);
  }
  return (first * width) / across;
}

test("a centred sentence is written in place", async ({ page }) => {
  await openBoard(page, "new-video");
  await makeVideo(page, "Landscape");
  const scene = (await frames(page))[3]!; // "Ensuite, on dessine.": one line, centred.
  const caption = (await sceneElements(page)).find((element) => element.frameId === scene.id)!;
  expect(caption.textAlign).toBe("center");
  await page.evaluate((id) => window.__drawEngine!.select([id]), scene.id);
  await page.getByRole("tab", { name: "Frame" }).click();
  const slider = page
    .getByRole("complementary", { name: "Style inspector" })
    .getByRole("slider", { name: "A moment of the scene" });
  const whole = await inkOn(page, caption);
  const rest = await inkBegins(page, caption);

  await slider.fill(String(Math.round((await plan(page))[3]!.drawMs / 20) * 10));
  await expect.poll(() => inkOn(page, caption), "it is half written").toBeLessThan(whole * 0.8);
  await expect.poll(() => inkOn(page, caption)).toBeGreaterThan(0);
  expect(Math.abs((await inkBegins(page, caption)) - rest)).toBeLessThanOrEqual(2);
});

test("a corrected sentence takes the scene's name with it in one step, and leaves a name and a caption that are hers", async ({
  page,
}) => {
  const board = await openBoard(page, "new-video");
  await makeVideo(page, "Landscape");
  const at = async (index: number) => (await frames(page))[index]!;
  const correct = async (scene: number, note: string) => {
    const field = boardTab(page).getByLabel(`What is said in scene ${scene}`);
    await field.fill(note);
    await field.press("Enter");
  };

  // Scene 4 goes by its sentence. Corrected, both change; one undo and both are back.
  expect((await at(3)).name).toBe("Ensuite, on dessine.");
  await correct(4, "Ensuite, on trace.");
  await expect.poll(async () => (await at(3)).name).toBe("Ensuite, on trace.");
  await expect(page.getByText("Kept. The words in the picture followed.")).toBeVisible();
  await focusBoard(board);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await at(3)).name).toBe("Ensuite, on dessine.");
  expect((await at(3)).scene).toEqual({ note: "Ensuite, on dessine.", target: 2000 });

  // Scene 6 has a name she typed and a caption she reworded: neither is touched, and she
  // is told of the caption.
  const sixth = await at(5);
  const caption = (await sceneElements(page)).find((element) => element.frameId === sixth.id)!;
  await page.evaluate(
    (elements) =>
      window.__drawEngine!.applyRemotePatch(
        JSON.stringify({ type: "osidraw", version: 1, elements }),
      ),
    [
      { ...sixth, name: "The end", version: 90 },
      { ...caption, text: "Très long !", originalText: "Très long !", version: 90 },
    ],
  );
  await correct(6, "C'est très long !");
  await expect(
    page.getByText("Kept. The words in the picture are yours and did not change."),
  ).toBeVisible();
  expect((await at(5)).name).toBe("The end");
  const own = (await sceneElements(page)).find((element) => element.id === caption.id)!;
  expect(own.originalText).toBe("Très long !");
});

test("a thing in a scene has Play and the slider at the top of its Animate rows, and one Play button", async ({
  page,
}) => {
  await openBoard(page, "new-video");
  await makeVideo(page, "Landscape");
  const scene = (await frames(page))[1]!;
  const caption = (await sceneElements(page)).find((element) => element.frameId === scene.id)!;
  await page.evaluate((id) => window.__drawEngine!.select([id]), caption.id);
  await page.getByRole("tab", { name: "Text" }).click();
  const panel = page.getByRole("complementary", { name: "Style inspector" });

  const play = panel.getByRole("button", { name: "Play this scene" });
  await expect(play, "one Play button, not one at each end").toHaveCount(1);
  const slider = panel.getByRole("slider", { name: "A moment of the scene" });
  await expect(slider).toHaveValue("2400");
  const enter = wayRow(panel, "enter");
  await expectTopDown(page, [play, enter]);

  await slider.fill("0");
  await expect.poll(() => inkOn(page, caption)).toBe(0);
  // A row of the panel is an edit, and the engine writes nothing while a moment is
  // looked at: the moment goes first, then the edit is made.
  await wayChoice(enter, "fade").click();
  await expect(slider, "the moment was let go for the edit").toHaveValue("2400");
  expect((await sceneElements(page)).find((element) => element.id === caption.id)!.enter).toEqual({
    kind: "fade",
  });
});

test.describe("phone 390×844", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("New presentation fits the screen, makes the scenes, and a scene's sheet plays it and shows a moment", async ({
    page,
  }) => {
    await openBoard(page, "new-video");
    const dialog = await writeVideo(page, "Square", true);
    const card = (await dialog.boundingBox())!;
    expect(card.x).toBeGreaterThanOrEqual(0);
    expect(card.x + card.width).toBeLessThanOrEqual(390);
    expect(card.y).toBeGreaterThanOrEqual(0);
    expect(card.y + card.height).toBeLessThanOrEqual(844);
    // Nothing in it is wider than it: no row has to be scrolled sideways.
    expect(
      await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth),
      "the dialog does not scroll sideways",
    ).toBe(true);
    for (const name of ["Make the scenes", "Cancel", "Close"]) {
      const { height } = (await dialog.getByRole("button", { name }).first().boundingBox())!;
      expect(height, `${name} is a finger tall`).toBeGreaterThanOrEqual(44);
    }
    await dialog.getByRole("button", { name: "Make the scenes" }).tap();
    await expect(dialog).toBeHidden();

    const made = await frames(page);
    expect(made.map((frame) => frame.scene?.note)).toEqual(SENTENCES);
    for (const frame of made) expect([frame.width, frame.height]).toEqual([1080, 1080]);

    // The board tab, with the strip on its first step and no step cut short.
    await expect(steps(page).getByRole("button")).toHaveCount(4);
    await expect(steps(page).getByRole("button", { name: "Script" })).toHaveAttribute(
      "aria-current",
      "step",
    );
    for (const step of await steps(page).getByRole("button").all()) {
      expect(
        await step.evaluate((node) => node.scrollWidth <= node.clientWidth),
        `${await step.textContent()} is whole`,
      ).toBe(true);
    }
    await steps(page).getByRole("button", { name: "Pictures" }).tap();
    await expect(boardTab(page).getByRole("button", { name: /^Scene 7:/ })).toBeVisible();
    // One step a press: the scenes just made are let go, then the panel is shut.
    await page.keyboard.press("Escape");
    expect(await page.evaluate(() => window.__drawEngine!.getSelection())).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(boardTab(page)).toBeHidden();

    // A scene's sheet: Play and the slider first, then how long it lasts, then its rows.
    const scene = made[3]!;
    await page.evaluate((id) => window.__drawEngine!.select([id]), scene.id);
    await page
      .getByRole("toolbar", { name: "Shape actions" })
      .getByRole("button", { name: "Scene", exact: true })
      .tap();
    const sheet = page.getByRole("dialog", { name: "Scene", exact: true });
    const play = sheet.getByRole("button", { name: "Play this scene" });
    const slider = sheet.getByRole("slider", { name: "A moment of the scene" });
    const hold = sheet.getByLabel("How long the finished scene stays, in seconds");
    await expectTopDown(page, [play, slider, hold]);
    await expect(sheet.getByText("Lasts 2.0 s")).toBeVisible();
    const [box, ...rows] = await boxesOf(page, [sheet, play, slider]);
    for (const at of rows) {
      expect(at.x).toBeGreaterThanOrEqual(box!.x);
      expect(at.x + at.width).toBeLessThanOrEqual(box!.x + box!.width);
    }

    const before = await page.evaluate(() => window.__drawEngine!.exportJson());
    await slider.fill("300");
    await expect(slider).toHaveAttribute("aria-valuetext", "0.3 s of 2.0 s");
    expect(await page.evaluate(() => window.__drawEngine!.exportJson())).toBe(before);
    await play.tap();
    await expect(sheet.getByRole("button", { name: "Stop" })).toBeVisible();
    await expect(play, "it stops by itself").toBeVisible({ timeout: 15_000 });
    await expect(slider).toHaveValue("2000");
  });

  test("a corrected sentence is answered over the board panel, whose undo is there however far it is rolled", async ({
    page,
  }) => {
    await openBoard(page, "new-video");
    await makeVideo(page, "Landscape");
    /** Whether nothing lies over `what`, near each of its corners. */
    const onTop = (what: Locator) =>
      what.evaluate((node: HTMLElement) => {
        const box = node.getBoundingClientRect();
        // A notice lets a finger through, and what lies under one is asked for by touch.
        node.style.pointerEvents = "auto";
        const free = [box.left + 6, box.right - 6].every((x) =>
          [box.top + 6, box.bottom - 6].every((y) =>
            node.contains(document.elementFromPoint(x, y)),
          ),
        );
        node.style.pointerEvents = "";
        return free;
      });

    // Scene 4 has a caption she reworded: the answer is that it stays hers.
    const fourth = (await frames(page))[3]!;
    const caption = (await sceneElements(page)).find((element) => element.frameId === fourth.id)!;
    await page.evaluate(
      (element) =>
        window.__drawEngine!.applyRemotePatch(
          JSON.stringify({ type: "osidraw", version: 1, elements: [element] }),
        ),
      { ...caption, text: "On dessine", originalText: "On dessine", version: 90 },
    );
    const field = boardTab(page).getByLabel("What is said in scene 4");
    await field.fill("Ensuite, on trace.");
    await field.press("Enter");
    const answer = page.getByText("Kept. The words in the picture are yours and did not change.");
    await expect(answer).toBeVisible();
    expect(await onTop(answer), "the panel does not lie over the answer").toBe(true);

    const panel = page.getByRole("complementary", { name: "Style inspector" });
    await panel.evaluate((node) => node.scrollTo(0, node.scrollHeight));
    const undo = panel.getByRole("button", { name: "Undo", exact: true });
    await expect(undo, "rolled to its foot").toBeInViewport({ ratio: 1 });
    expect(await onTop(undo), "and nothing over it").toBe(true);
    await undo.tap();
    await expect.poll(async () => (await frames(page))[3]!.name).toBe("Ensuite, on dessine.");
  });
});

test.describe("tablet 820×1180", () => {
  test.use({ viewport: { width: 820, height: 1180 }, hasTouch: true });

  test("New presentation makes the scenes, the strip is in the board tab, and a scene's popover has Play and the slider", async ({
    page,
  }) => {
    await openBoard(page, "new-video");
    await makeVideo(page, "Vertical", true);
    const made = await frames(page);
    expect(made.map((frame) => frame.scene?.target)).toEqual(TARGETS);
    for (const frame of made) expect([frame.width, frame.height]).toEqual([1080, 1920]);

    await expect(steps(page).getByRole("button")).toHaveCount(4);
    await waitForCameraLanded(page);
    expect(await scenesInSight(page), "beside the panel").toBe(7);
    await steps(page).getByRole("button", { name: "Download" }).tap();
    await expect(section(page, "Video")).toHaveAttribute("aria-expanded", "true");
    await expect(section(page, "Script")).toHaveAttribute("aria-expanded", "false");
    await page.keyboard.press("Escape");

    await page.evaluate((id) => window.__drawEngine!.select([id]), made[5]!.id);
    await page
      .getByRole("complementary", { name: "Style panel" })
      .getByRole("button", { name: "Scene", exact: true })
      .tap();
    const popover = page.getByRole("dialog", { name: "Scene", exact: true });
    const play = popover.getByRole("button", { name: "Play this scene" });
    const slider = popover.getByRole("slider", { name: "A moment of the scene" });
    const hold = popover.getByLabel("How long the finished scene stays, in seconds");
    await expectTopDown(page, [play, slider, hold]);
    await slider.fill("500");
    await expect(slider).toHaveAttribute("aria-valuetext", "0.5 s of 2.0 s");
    await expect(popover.getByText("from the words of its sentence")).toBeVisible();
  });
});
