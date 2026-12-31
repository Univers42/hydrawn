import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { openBoard, patchedElements, sceneElements, type SceneElement } from "./board.ts";
import {
  CLICKS,
  CLICK_GAPS,
  FILE_MICROPHONE,
  clickTrackWav,
  fakeMicrophone,
  fakeMicrophoneArgs,
  heardTones,
  leastTakeMs,
  sceneSound,
  sceneVoices,
  startListening,
  tonesOfSound,
} from "./voice.ts";

/**
 * A voice on each scene (`docs/reference/recording.md` › "A voice on each scene").
 *
 * Through the rows a person uses: a take is recorded in two presses with the scene's
 * sentence in front of her, or a sound file is brought in; the scene then lasts as long
 * as its voice; the voice is heard with the scene, where the scene's clock is; an undo
 * takes it back and it can be put back — on a desktop, a phone and a tablet.
 *
 * **What is said is measured, not assumed.** The microphone is a click track
 * (`voice.ts`): four tones at known, uneven times. A take is decoded and its tones found —
 * silence, or any other sound, fails. And what the page plays is read off the audio
 * thread against the scene's clock, tone by tone.
 *
 * `/v1/**` is stubbed (`openBoard`): nothing here depends on a server.
 */

if (FILE_MICROPHONE) test.use({ launchOptions: { args: fakeMicrophoneArgs() } });

/**
 * The Playwright image's WebKit has no `MediaRecorder` at all (`/bench` there says so): a
 * take cannot be recorded in it, by the rig and not by the app. The tests that record are
 * skipped there, by name; what the app says and does without a recorder is a test of its
 * own below, and runs in every browser.
 */
const NO_RECORDER = process.env.E2E_BROWSER === "webkit";
const WHY = "the image's WebKit has no MediaRecorder";

/** How far a tone may be from where it should be: a block of sound, a frame, and slack. */
const NEAR_MS = 60;

const SENTENCES = [
  "Comment fait-on une carte de géographie ?",
  "D'abord, il faut mesurer le terrain.",
];

const frame = (id: string, x: number, name: string, note: string): SceneElement =>
  ({
    id,
    type: "frame",
    x,
    y: 0,
    width: 960,
    height: 540,
    angle: 0,
    strokeColor: "#bbb",
    backgroundColor: "transparent",
    fillStyle: "solid",
    strokeWidth: 2,
    strokeStyle: "solid",
    roughness: 0,
    opacity: 100,
    roundness: null,
    seed: 1,
    version: 1,
    versionNonce: 1,
    updated: 0,
    isDeleted: false,
    name,
    scene: { note, target: 2400 },
  }) as SceneElement;

/** Two scenes with a sentence each and nothing drawn in them: a scene is then its voice. */
async function twoScenes(page: Page): Promise<void> {
  if (!FILE_MICROPHONE) await fakeMicrophone(page);
  await openBoard(page, "voice");
  await page.evaluate(
    (elements) => {
      window.__drawEngine!.loadScene(
        JSON.stringify({ type: "osidraw", version: 1, source: "e2e", elements }),
      );
      window.__drawEngine!.zoomToFit();
    },
    [frame("one", 0, "Opening", SENTENCES[0]!), frame("two", 1100, "Measure", SENTENCES[1]!)],
  );
}

const voices = sceneVoices;
const soundOf = sceneSound;
const lengthOf = async (page: Page, frameId: string): Promise<number> => {
  const plan = await page.evaluate(() => window.__drawEngine!.scenePlan());
  const scene = plan.find((each) => each.frameId === frameId)!;
  return scene.drawMs + scene.holdMs;
};

const boardTab = (page: Page) => page.getByRole("dialog", { name: "Board" });
const row = (page: Page, scene: number) =>
  boardTab(page).getByRole("group", { name: `Voice of scene ${scene}`, exact: true });
const prompter = (page: Page) => page.getByRole("status", { name: /^Recording/ });

/** Opens the board tab on its Voice step. */
async function openVoices(page: Page, tap = false): Promise<void> {
  const press = (target: Locator) => (tap ? target.tap() : target.click());
  await press(page.getByRole("button", { name: "Board panel" }));
  await press(
    page
      .getByRole("navigation", { name: "The steps of a video" })
      .getByRole("button", { name: "Voice" }),
  );
  await expect(row(page, 1)).toBeVisible();
}

/** Records a take for `scene` from its row: Record, wait `seconds`, Stop and keep. */
async function record(page: Page, scene: number, seconds = 2, tap = false): Promise<void> {
  const press = (target: Locator) => (tap ? target.tap() : target.click());
  await press(row(page, scene).getByRole("button", { name: /^Record/ }));
  const clock = `0:0${seconds}`;
  await expect(prompter(page).getByText(`Recording ${clock}`), "the take's clock").toBeVisible({
    timeout: 15_000,
  });
  await press(prompter(page).getByRole("button", { name: "Stop and keep" }));
  await expect(prompter(page)).toBeHidden({ timeout: 15_000 });
  await expect(row(page, scene).getByRole("button", { name: "Record again" })).toBeVisible({
    timeout: 15_000,
  });
}

/** The gaps between the tones found in a take: each must be one of the track's. */
function expectTheTrack(tones: number[]): void {
  expect(tones.length, "tones in the take").toBeGreaterThanOrEqual(3);
  for (let at = 1; at < tones.length; at++) {
    const gap = tones[at]! - tones[at - 1]!;
    const nearest = CLICK_GAPS.reduce((best, each) =>
      Math.abs(each - gap) < Math.abs(best - gap) ? each : best,
    );
    expect(
      Math.abs(gap - nearest),
      `a gap of ${Math.round(gap)} ms is not the track's`,
    ).toBeLessThan(10);
  }
}

test("a voice is recorded on a scene in two presses, and the scene lasts as long as it", async ({
  page,
}) => {
  test.skip(NO_RECORDER, WHY);
  await twoScenes(page);
  await openVoices(page);
  // Each scene with what is said over it, and nothing recorded yet.
  await expect(boardTab(page).getByText(SENTENCES[0]!)).toBeVisible();
  await expect(row(page, 1).getByText("No voice yet")).toBeVisible();
  expect(await voices(page)).toEqual([]);
  expect(await lengthOf(page, "one"), "from the words of its sentence").toBe(2400);

  await row(page, 1).getByRole("button", { name: "Record" }).click();
  // The prompter: her sentence, the take's clock, and the two ways to end it.
  await expect(prompter(page).getByText(SENTENCES[0]!)).toBeVisible({ timeout: 15_000 });
  await expect(prompter(page).getByText("Scene 1: Opening")).toBeVisible();
  await expect(prompter(page).getByRole("button", { name: "Cancel" })).toBeVisible();
  // Nothing else can be recorded meanwhile.
  await expect(row(page, 2).getByRole("button", { name: "Record" })).toBeDisabled();
  await expect(prompter(page).getByText("Recording 0:02")).toBeVisible({ timeout: 15_000 });
  await prompter(page).getByRole("button", { name: "Stop and keep" }).click();
  await expect(row(page, 1).getByRole("button", { name: "Record again" })).toBeVisible({
    timeout: 15_000,
  });

  const [voice] = await voices(page);
  expect(voice).toMatchObject({ frameId: "one", hasSound: true });
  expect(voice!.ms).toBeGreaterThan(leastTakeMs(2));
  expect(voice!.ms).toBeLessThan(4000);
  const sound = (await soundOf(page, "one"))!;
  expect(sound).toMatch(/^data:audio\/[a-z0-9.+-]+;base64,/);
  // 32 kbit/s of speech: a take of two or three seconds is a few kilobytes, not hundreds.
  expect(sound.length).toBeLessThan(25_000);

  // It is the microphone's sound and no other: the track's tones, at the track's gaps.
  expectTheTrack(await tonesOfSound(page, sound));

  // The scene lasts as long as its voice is heard, and a breath more.
  expect(await lengthOf(page, "one")).toBe(voice!.playedMs + 300);
  expect(await lengthOf(page, "two"), "another scene's length is not touched").toBe(2400);
  await expect(row(page, 1).getByRole("img", { name: /^Voice, \d\.\d s$/ })).toBeVisible();
  await expect(boardTab(page).getByText(/^1 of 2 scenes have a voice, \d+ KB$/)).toBeVisible();

  // And it is sent to be saved with its scene: the small part and the bytes.
  await expect
    .poll(async () => (await patchedElements(page)).filter((el) => "sound" in el).length)
    .toBe(1);
  const saved = (await patchedElements(page)).find((el) => "sound" in el) as SceneElement & {
    sound: string;
    scene: { voice: { id: string; ms: number; env: string } };
  };
  expect(saved.sound).toBe(sound);
  expect(saved.scene.voice).toMatchObject({ id: voice!.id, ms: voice!.ms });
  expect(saved.scene.voice.env.length).toBeGreaterThan(100);
});

test("the end of a take is kept when the page was busy as Stop was pressed", async ({ page }) => {
  test.skip(NO_RECORDER, WHY);
  await twoScenes(page);
  await openVoices(page);
  await row(page, 1).getByRole("button", { name: "Record" }).click();
  await expect(prompter(page).getByText("Recording 0:02")).toBeVisible({ timeout: 15_000 });
  // A page that does nothing else for a second and a half, and then answers the press: the
  // sound of that time waits its turn behind it. A heavy board does this for less long.
  await prompter(page)
    .getByRole("button", { name: "Stop and keep" })
    .evaluate((stop: HTMLButtonElement) => {
      const from = performance.now();
      while (performance.now() - from < 1500);
      stop.click();
    });
  await expect(row(page, 1).getByRole("button", { name: "Record again" })).toBeVisible({
    timeout: 15_000,
  });
  const [voice] = await voices(page);
  expect(voice!.ms, "what was said while the page was busy").toBeGreaterThan(leastTakeMs(3.5));
  expectTheTrack(await tonesOfSound(page, (await soundOf(page, "one"))!));
});

test("a scene's voice is heard with the scene, where the scene's clock is", async ({ page }) => {
  test.skip(NO_RECORDER, WHY);
  await twoScenes(page);
  await openVoices(page);
  await record(page, 1, 3);
  const [voice] = await voices(page);
  const inTake = await tonesOfSound(page, (await soundOf(page, "one"))!);
  const from = voice!.from ?? 0;
  const to = voice!.to ?? voice!.ms;
  // What should be heard, by the scene's clock: each tone of the part between its ends.
  const expected = inTake.filter((tone) => tone >= from && tone < to).map((tone) => tone - from);
  expect(expected.length, "setup: tones inside the part that is played").toBeGreaterThanOrEqual(3);

  await startListening(page);
  await row(page, 1).getByRole("button", { name: "Listen" }).click();
  await expect(row(page, 1).getByRole("button", { name: "Stop" })).toBeVisible();
  // It plays to its end and stops by itself.
  await expect(row(page, 1).getByRole("button", { name: "Listen" })).toBeVisible({
    timeout: 20_000,
  });

  const heard = await heardTones(page);
  expect(heard.length, "every tone was heard, once").toBe(expected.length);
  const off = heard.map((at, index) => Math.round(at - expected[index]!));
  for (const each of off) {
    expect(
      Math.abs(each),
      `tones were heard ${JSON.stringify(off)} ms from the scene's clock`,
    ).toBeLessThan(NEAR_MS);
  }

  // The scene with no voice is silent.
  const before = (await page.evaluate(() => window.__heard!.blocks.length)) as number;
  await page.evaluate(() => window.__drawEngine!.select(["two"]));
  await page.locator("#panel-tab-selection").click();
  await page.getByRole("button", { name: "Play this scene" }).click();
  await expect(page.getByRole("button", { name: "Play this scene" })).toBeVisible({
    timeout: 20_000,
  });
  const after = await page.evaluate(
    (start) => Math.max(0, ...window.__heard!.blocks.slice(start).map(([, peak]) => peak)),
    before,
  );
  expect(after, "a scene with no voice made a sound").toBeLessThan(0.01);
});

test("a sound brought in is a scene's voice, and its two ends can be moved", async ({ page }) => {
  await twoScenes(page);
  await openVoices(page);
  // The row's own picker: any sound the browser decodes.
  await row(page, 2)
    .locator('input[type="file"]')
    .setInputFiles({ name: "clicks.wav", mimeType: "audio/wav", buffer: clickTrackWav() });
  await expect(row(page, 2).getByRole("button", { name: "Remove the voice" })).toBeVisible({
    timeout: 15_000,
  });

  const [voice] = await voices(page);
  expect(voice).toMatchObject({ frameId: "two", ms: CLICKS.loopMs, hasSound: true });
  // Its level is brought to every other take's: 0.6 of full scale, played at 0.89.
  expect(voice!.gain).toBe(148);
  // Trimmed to its speech: the track ends 340 ms after its last tone.
  expect(voice!.from).toBeUndefined();
  expect(voice!.to).toBe(1760);
  const tones = await tonesOfSound(page, (await soundOf(page, "two"))!);
  expect(tones.map((tone) => Math.round(tone / 2) * 2)).toEqual([...CLICKS.atMs]);
  expect(await lengthOf(page, "two")).toBe(1760 + 300);

  // Its start moved in, from the keyboard: the scene follows, the take is not cut.
  const sound = await soundOf(page, "two");
  const start = row(page, 2).getByRole("slider", { name: "Where the voice starts" });
  await start.fill("300");
  await expect.poll(async () => (await voices(page))[0]?.from).toBe(300);
  expect(await lengthOf(page, "two")).toBe(1760 - 300 + 300);
  await expect(row(page, 2).getByText("From 0.3 s to 1.8 s")).toBeVisible();
  expect(await soundOf(page, "two"), "a trim is two numbers").toBe(sound);

  // Heard from its new start: the first tone, at 100 ms of the take, is not played.
  await startListening(page);
  await row(page, 2).getByRole("button", { name: "Listen" }).click();
  await expect(row(page, 2).getByRole("button", { name: "Listen" })).toBeVisible({
    timeout: 20_000,
  });
  const heard = await heardTones(page);
  const expected = CLICKS.atMs.filter((at) => at >= 300).map((at) => at - 300);
  expect(heard.length).toBe(expected.length);
  heard.forEach((at, index) =>
    expect(Math.abs(at - expected[index]!), `tone ${index + 1}`).toBeLessThan(NEAR_MS),
  );

  // One undo takes the trim back, the next the voice.
  await page.getByRole("button", { name: /^Undo/ }).click();
  await expect.poll(async () => (await voices(page))[0]?.from).toBeUndefined();
  await page.getByRole("button", { name: /^Undo/ }).click();
  await expect.poll(() => voices(page)).toEqual([]);
  expect(await lengthOf(page, "two")).toBe(2400);
  // This browser kept the take: it is offered back, and nothing is done until she says.
  const putBack = row(page, 2).getByRole("button", { name: "Put back the last recording" });
  await expect(putBack).toBeVisible();
  await putBack.click();
  await expect.poll(async () => (await voices(page))[0]?.ms).toBe(CLICKS.loopMs);
  expect(await soundOf(page, "two")).toBe(sound);
});

test("a file that is no sound says so, a voice can be taken away, and a take can be cancelled", async ({
  page,
}) => {
  test.skip(NO_RECORDER, WHY);
  await twoScenes(page);
  await openVoices(page);
  const before = await page.evaluate(() => window.__drawEngine!.exportJson());

  await row(page, 1)
    .locator('input[type="file"]')
    .setInputFiles({
      name: "notes.mp3",
      mimeType: "audio/mpeg",
      buffer: Buffer.from("not a sound"),
    });
  await expect(
    boardTab(page)
      .getByRole("alert")
      .getByText(/cannot read that file as a sound/),
  ).toBeVisible({ timeout: 15_000 });
  expect(await page.evaluate(() => window.__drawEngine!.exportJson())).toBe(before);
  await boardTab(page).getByRole("alert").getByRole("button", { name: "OK" }).click();
  await expect(boardTab(page).getByRole("alert")).toHaveCount(0);

  // A take cancelled writes nothing, and the microphone is let go.
  await row(page, 1).getByRole("button", { name: "Record" }).click();
  await expect(prompter(page).getByText("Recording 0:01")).toBeVisible({ timeout: 15_000 });
  await prompter(page).getByRole("button", { name: "Cancel" }).click();
  await expect(prompter(page)).toBeHidden();
  expect(await page.evaluate(() => window.__drawEngine!.exportJson())).toBe(before);
  await expect(row(page, 1).getByRole("button", { name: "Record" })).toBeEnabled();

  // Taken away, it leaves the frame as it was written before — and no offer to put it back.
  await record(page, 1);
  expect(await voices(page)).toHaveLength(1);
  await row(page, 1).getByRole("button", { name: "Remove the voice" }).click();
  await expect.poll(() => voices(page)).toEqual([]);
  // The undo key gives it back, and again takes it away, with nothing on the board pressed.
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => voices(page), "the undo key reached nothing").toHaveLength(1);
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect.poll(() => voices(page)).toEqual([]);
  const frames = (await sceneElements(page)).filter((el) => el.type === "frame");
  for (const each of frames) {
    expect(each).not.toHaveProperty("sound");
    expect(each.scene).toEqual({ note: expect.any(String), target: 2400 });
  }
  await expect(
    row(page, 1).getByRole("button", { name: "Put back the last recording" }),
  ).toHaveCount(0);
});

test("a selected scene's own rows have its voice, under how long it lasts", async ({ page }) => {
  await twoScenes(page);
  await page.evaluate(() => window.__drawEngine!.select(["one"]));
  const panel = page.getByRole("tabpanel");
  const voice = panel.getByRole("group", { name: "Voice", exact: true });
  await expect(voice.getByRole("button", { name: "Bring in a sound…" })).toBeVisible();
  const lasts = panel.getByText(/^Lasts /);
  const hold = panel.getByLabel("How long the finished scene stays, in seconds");
  expect((await lasts.boundingBox())!.y).toBeLessThan((await voice.boundingBox())!.y);
  expect((await voice.boundingBox())!.y).toBeLessThan((await hold.boundingBox())!.y);

  await voice
    .locator('input[type="file"]')
    .setInputFiles({ name: "clicks.wav", mimeType: "audio/wav", buffer: clickTrackWav() });
  await expect(voice.getByRole("button", { name: "Remove the voice" })).toBeVisible({
    timeout: 15_000,
  });
  await expect(panel.getByText("Lasts 2.1 s")).toBeVisible();
  await expect(panel.getByText("as long as its voice")).toBeVisible();
  // Play this scene is the same play: it has the voice now.
  await expect(panel.getByRole("button", { name: "Play this scene" })).toBeVisible();
});

test("a microphone refused says how to go on without it", async ({ page }) => {
  test.skip(NO_RECORDER, WHY);
  await fakeMicrophone(page, { refuse: true });
  await openBoard(page, "voice");
  await page.evaluate(
    (elements) =>
      window.__drawEngine!.loadScene(
        JSON.stringify({ type: "osidraw", version: 1, source: "e2e", elements }),
      ),
    [frame("one", 0, "Opening", SENTENCES[0]!)],
  );
  await openVoices(page);
  await row(page, 1).getByRole("button", { name: "Record" }).click();
  await expect(boardTab(page).getByRole("alert")).toContainText(
    "The microphone was not allowed. Allow it for this page in the browser, or bring in a sound file.",
  );
  await expect(prompter(page)).toBeHidden();
  // And the other way is still there.
  await expect(row(page, 1).getByRole("button", { name: "Bring in a sound…" })).toBeEnabled();
});

/** Whether `target` is whole on the screen, with nothing over its middle. */
const inView = (target: Locator): Promise<boolean> =>
  target.evaluate((node) => {
    const { x, y, width, height } = node.getBoundingClientRect();
    const over = document.elementFromPoint(x + width / 2, y + height / 2);
    return y >= 0 && y + height <= innerHeight && over !== null && node.contains(over);
  });

/** A page whose microphone always fails as the browser fails with `name`. */
async function failingMicrophone(page: Page, name: string): Promise<void> {
  await page.addInitScript((why) => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("no", why));
  }, name);
}

const manyScenes = (page: Page, count: number): Promise<void> =>
  page.evaluate(
    (elements) => {
      window.__drawEngine!.loadScene(
        JSON.stringify({ type: "osidraw", version: 1, source: "e2e", elements }),
      );
    },
    Array.from({ length: count }, (_, at) =>
      frame(`s${at + 1}`, at * 1100, `Part ${at + 1}`, SENTENCES[at % 2]!),
    ),
  );

for (const { on, viewport, tap } of [
  { on: "a desktop", viewport: { width: 1280, height: 800 }, tap: false },
  { on: "a phone", viewport: { width: 390, height: 844 }, tap: true },
]) {
  test.describe(`what went wrong, on ${on}`, () => {
    test.use({ viewport, hasTouch: tap });

    test("is said on the scene she pressed, however far down the list, and on a scene's own row", async ({
      page,
    }) => {
      test.skip(NO_RECORDER, WHY);
      await failingMicrophone(page, "NotFoundError");
      await openBoard(page, "voice");
      await manyScenes(page, 6);
      await openVoices(page, tap);
      const record = row(page, 6).getByRole("button", { name: "Record" });
      // The worst place it can be pressed from: at the very foot of the panel.
      await record.evaluate((node) => node.scrollIntoView({ block: "end" }));
      await (tap ? record.tap() : record.click());
      // There is no microphone, so there is nothing to allow.
      const said = row(page, 6).getByRole("alert");
      await expect(said).toContainText("No microphone was found.");
      expect(await inView(said), "it is said where she is looking").toBe(true);
      await expect(boardTab(page).getByRole("alert"), "once").toHaveCount(1);
      const bad = { name: "photo.jpg", mimeType: "image/jpeg", buffer: Buffer.from("no sound") };
      await row(page, 3).locator('input[type="file"]').setInputFiles(bad);
      await expect(row(page, 3).getByRole("alert")).toContainText("cannot read that file");
      await expect(row(page, 6).getByRole("alert")).toHaveCount(0);

      // The same row, among the scene's own.
      if (tap) await page.getByRole("button", { name: "Board panel", exact: true }).tap();
      await page.evaluate(() => window.__drawEngine!.select(["s2"]));
      if (tap) {
        await page
          .getByRole("toolbar", { name: "Shape actions" })
          .getByRole("button", { name: "Scene", exact: true })
          .tap();
      } else {
        await page.locator("#panel-tab-selection").click();
      }
      const own = page.getByRole("group", { name: "Voice", exact: true });
      await expect(own.getByRole("alert"), "another scene's news is not this one's").toHaveCount(0);
      const again = own.getByRole("button", { name: "Record" });
      await (tap ? again.tap() : again.click());
      await expect(own.getByRole("alert")).toContainText("No microphone was found.");
      expect(await inView(own.getByRole("alert"))).toBe(true);
      const ok = own.getByRole("alert").getByRole("button", { name: "OK" });
      await (tap ? ok.tap() : ok.click());
      await expect(own.getByRole("alert")).toHaveCount(0);
      await own.locator('input[type="file"]').setInputFiles(bad);
      await expect(own.getByRole("alert")).toContainText("cannot read that file");
    });
  });
}

test("a take whose scene is undone while she records is kept, and she is told how to have it back", async ({
  page,
}) => {
  test.skip(NO_RECORDER, WHY);
  await openBoard(page, "voice");
  await page.evaluate(() =>
    (
      window.__drawEngine as unknown as {
        addScenes(shape: string, script: { note: string; words: number }[]): string[];
      }
    ).addScenes("landscape", [{ note: "Bonjour.", words: 1 }]),
  );
  await openVoices(page);
  await row(page, 1).getByRole("button", { name: "Record" }).click();
  await expect(prompter(page).getByText("Recording 0:01")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: /^Undo/ }).click();
  await expect.poll(async () => (await sceneElements(page)).length).toBe(0);
  await prompter(page).getByRole("button", { name: "Stop and keep" }).click();
  await expect(prompter(page)).toBeHidden({ timeout: 15_000 });
  await expect(boardTab(page).getByRole("alert")).toContainText(
    "The scene this was for is gone. The recording is kept",
  );
  await page.getByRole("button", { name: /^Redo/ }).click();
  await row(page, 1).getByRole("button", { name: "Put back the last recording" }).click();
  await expect.poll(async () => (await voices(page))[0]?.hasSound).toBe(true);
});

test("a narrated scene deleted is saved as deleted, and its voice is not sent again", async ({
  page,
}) => {
  await twoScenes(page);
  await openVoices(page);
  await row(page, 1)
    .locator('input[type="file"]')
    .setInputFiles({ name: "clicks.wav", mimeType: "audio/wav", buffer: clickTrackWav() });
  await expect(row(page, 1).getByRole("button", { name: "Listen" })).toBeVisible({
    timeout: 15_000,
  });
  const sent = async () => (await patchedElements(page)).filter((element) => element.id === "one");
  await expect.poll(async () => (await sent()).filter((each) => each.sound).length).toBe(1);
  await page.evaluate(() => {
    window.__drawEngine!.select(["one"]);
    (window.__drawEngine as unknown as { deleteSelection(): void }).deleteSelection();
  });
  await expect.poll(async () => (await sent()).at(-1)?.isDeleted).toBe(true);
  expect(
    (await sent()).filter((each) => each.sound),
    "the voice was sent once",
  ).toHaveLength(1);
});

test("a browser that cannot record says so, offers no button that would do nothing, and still takes a file", async ({
  page,
}) => {
  // Safari before 14.1, and any browser where recording is switched off: no recorder.
  await page.addInitScript(() => {
    delete (window as { MediaRecorder?: unknown }).MediaRecorder;
  });
  await twoScenes(page);
  await openVoices(page);
  await expect(
    boardTab(page).getByText(
      "This browser cannot record sound here. Bring in a sound file instead.",
    ),
  ).toHaveCount(1);
  await expect(boardTab(page).getByRole("button", { name: "Record" })).toHaveCount(0);
  await row(page, 1)
    .locator('input[type="file"]')
    .setInputFiles({ name: "clicks.wav", mimeType: "audio/wav", buffer: clickTrackWav() });
  await expect(row(page, 1).getByRole("img", { name: "Voice, 1.8 s" })).toBeVisible({
    timeout: 15_000,
  });
  expect((await voices(page))[0]).toMatchObject({ frameId: "one", ms: CLICKS.loopMs });
  await expect(row(page, 1).getByRole("button", { name: "Record again" })).toHaveCount(0);
  await expect(row(page, 1).getByRole("button", { name: "Listen" })).toBeVisible();
});

test.describe("phone 390×844", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("the Voice step records a take with the prompter inside the screen, and a scene's sheet has its voice", async ({
    page,
  }) => {
    test.skip(NO_RECORDER, WHY);
    await twoScenes(page);
    await openVoices(page, true);
    await row(page, 1).getByRole("button", { name: "Record" }).tap();
    await expect(prompter(page).getByText(SENTENCES[0]!)).toBeVisible({ timeout: 15_000 });
    // The prompter is whole on the screen, and its buttons are a finger tall.
    const bar = (await prompter(page).boundingBox())!;
    expect(bar.x).toBeGreaterThanOrEqual(0);
    expect(bar.x + bar.width).toBeLessThanOrEqual(390);
    const keep = prompter(page).getByRole("button", { name: "Stop and keep" });
    expect((await keep.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await expect(prompter(page).getByText("Recording 0:02")).toBeVisible({ timeout: 15_000 });
    await keep.tap();
    await expect(row(page, 1).getByRole("button", { name: "Record again" })).toBeVisible({
      timeout: 15_000,
    });
    expectTheTrack(await tonesOfSound(page, (await soundOf(page, "one"))!));
    const badge = boardTab(page).getByRole("button", { name: /^Show scene 1/ });
    expect((await badge.boundingBox())!.height).toBeGreaterThanOrEqual(36);
    // No row of the list is wider than the panel.
    expect(
      await boardTab(page).evaluate((node) => node.scrollWidth <= node.clientWidth),
      "the board tab does not scroll sideways",
    ).toBe(true);
    // Closed the way a finger closes it: the button that opened it.
    await page.getByRole("button", { name: "Board panel", exact: true }).tap();
    await expect(boardTab(page)).toBeHidden();

    // The scene's own sheet: its voice, between how long it lasts and its timing.
    await page.evaluate(() => window.__drawEngine!.select(["one"]));
    await page
      .getByRole("toolbar", { name: "Shape actions" })
      .getByRole("button", { name: "Scene", exact: true })
      .tap();
    const sheet = page.getByRole("dialog", { name: "Scene", exact: true });
    const voice = sheet.getByRole("group", { name: "Voice", exact: true });
    await expect(voice.getByRole("button", { name: "Record again" })).toBeVisible();
    await expect(sheet.getByText("as long as its voice")).toBeVisible();
    const box = (await sheet.boundingBox())!;
    for (const button of await voice.getByRole("button").all()) {
      const at = (await button.boundingBox())!;
      expect(at.x).toBeGreaterThanOrEqual(box.x);
      expect(at.x + at.width).toBeLessThanOrEqual(box.x + box.width);
      expect(at.height, "a finger tall").toBeGreaterThanOrEqual(36);
    }
    for (const slider of await voice.getByRole("slider").all()) {
      expect((await slider.boundingBox())!.height, "and so are its ends").toBeGreaterThanOrEqual(
        36,
      );
    }
  });
});

test.describe("tablet 820×1180", () => {
  test.use({ viewport: { width: 820, height: 1180 }, hasTouch: true });

  test("a scene's popover has its voice, and the Voice step lists every scene", async ({
    page,
  }) => {
    await twoScenes(page);
    await openVoices(page, true);
    await row(page, 2)
      .locator('input[type="file"]')
      .setInputFiles({ name: "clicks.wav", mimeType: "audio/wav", buffer: clickTrackWav() });
    await expect(row(page, 2).getByRole("button", { name: "Remove the voice" })).toBeVisible({
      timeout: 15_000,
    });
    await page.keyboard.press("Escape");

    await page.evaluate(() => window.__drawEngine!.select(["two"]));
    await page
      .getByRole("complementary", { name: "Style panel" })
      .getByRole("button", { name: "Scene", exact: true })
      .tap();
    const popover = page.getByRole("dialog", { name: "Scene", exact: true });
    const voice = popover.getByRole("group", { name: "Voice", exact: true });
    await expect(voice.getByRole("img", { name: "Voice, 1.8 s" })).toBeVisible();
    await expect(voice.getByRole("button", { name: "Listen" })).toBeVisible();
    await expect(popover.getByText("as long as its voice")).toBeVisible();
  });
});
