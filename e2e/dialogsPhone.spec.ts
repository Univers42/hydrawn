import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { openBoard, rectangleElement, relay } from "./board.ts";

/**
 * The board's windows on a phone, held upright: what a finger has to reach in each.
 *
 * Two things are measured, and both are the window's own: the button a window is for is on
 * the screen as the window opens, whatever is rolled above it, and what a finger presses in
 * a window is a finger tall — the small things too: a row that opens, words that are
 * pressed, the notice that someone presents. That a window is no wider than the screen is
 * `mobile.spec.ts` › "every dialog, the menus and the vectorizer fit inside 360 px", and
 * that New presentation makes its scenes from a phone is `newVideo.spec.ts`'s.
 *
 * `/v1/**` is stubbed (`openBoard`) and so is the live link (`relay`): nothing here depends
 * on a server, and the second person of the last test is a second page.
 */

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

/** What a finger needs of a button in a window, in CSS pixels. */
const FINGER = 40;
/** And of the button a window is for, and of a row of a list. */
const ACTION = 44;

/** Ten sentences: enough scenes that the window holds more than the screen shows. */
const SCRIPT = [
  "The fair opens at dawn.",
  "The baker sets out her bread.",
  "Children run to the swings.",
  "A band tunes up by the fountain.",
  "The mayor cuts a ribbon.",
  "Two dogs chase a paper hat.",
  "Rain comes at noon.",
  "Everyone crowds under the big tent.",
  "The sun is back by three.",
  "At dusk the lanterns are lit.",
];

/** Goes on to the next thing when one is too small: a run says every one of them. */
const softly = expect.configure({ soft: true });

/** A real 2×2 picture: the vectorizer opens on an image and on nothing else. */
const PICTURE =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR4nGP8//8/AzGAiShVowoJAgCCrgEDBXS/PgAAAABJRU5ErkJggg==";

const paletteInput = (page: Page) => page.getByRole("combobox", { name: "Command palette" });

/** Runs a palette command by the start of its label: its name carries its shortcut too. */
async function run(page: Page, label: string): Promise<void> {
  await page.keyboard.press("ControlOrMeta+/");
  await expect(paletteInput(page)).toBeVisible();
  await paletteInput(page).fill(label);
  const pattern = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  await page
    .getByRole("option", { name: new RegExp(`^${pattern}`) })
    .first()
    .click();
  await expect(paletteInput(page)).toBeHidden();
}

/**
 * A side of a button is at least `least`, asked until it is: a window that pops in is drawn
 * a little smaller for its first frames, and a size read then is the animation's.
 */
async function expectSide(
  target: Locator,
  side: "height" | "width",
  least: number,
  what: string,
  check: typeof expect = expect,
): Promise<void> {
  await check
    .poll(async () => (await target.boundingBox())?.[side] ?? 0, what)
    .toBeGreaterThanOrEqual(least);
}

/**
 * One of several small things is there, and a finger tall. There, or the test stops: a
 * thing that is not on the page has no size to wait for. Too small, and the test goes on
 * to the next one.
 */
async function expectTall(target: Locator, least: number, what: string): Promise<void> {
  await expect(target, `${what}: it is there`).toBeVisible();
  await expectSide(target, "height", least, what, softly);
}

/**
 * What the share window asks the server, answered whole as `share.spec.ts` answers it: the
 * window reads `info.tunnel.state`, and `openBoard`'s `200 {}` has no tunnel in it.
 */
async function answerShare(page: Page, answer: Record<string, unknown> = {}): Promise<void> {
  await page.route("**/v1/share", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        lan: [],
        public: null,
        tunnel: { state: "off" },
        canManage: true,
        ...answer,
      }),
    }),
  );
}

/** Puts a picture on the board and opens the vectorizer on it. */
async function openVectorizer(page: Page): Promise<Locator> {
  await page.evaluate((picture) => {
    const canvas = document.querySelector("canvas")!.getBoundingClientRect();
    window.__drawEngine!.insertImage(
      picture,
      2,
      2,
      canvas.left + canvas.width / 2,
      canvas.top + canvas.height / 3,
    );
  }, PICTURE);
  await run(page, "Vectorize image");
  const dialog = page.getByRole("dialog", { name: "Vectorize image" });
  await expect(dialog).toBeVisible();
  return dialog;
}

test("the button a window is for is on the screen as the window opens", async ({ page }) => {
  await openBoard(page);

  // Each is longer than a phone is tall: two panels, or a picture and its dials.
  for (const [command, name, action] of [
    ["Mermaid to diagram", "Mermaid to diagram", /^Insert/],
    ["Draw with your AI", "Draw with your AI", /^Insert/],
  ] as const) {
    await run(page, command);
    const dialog = page.getByRole("dialog", { name });
    await expect(dialog, `${name} opened`).toBeVisible();
    const button = dialog.getByRole("button", { name: action });
    // Whole, and not under the fold of the window's own scroll: nothing was rolled to it.
    await expect(button, `${name}: its button is whole on the screen`).toBeInViewport({
      ratio: 1,
    });
    await expectSide(button, "height", ACTION, `${name}: its button is a finger tall`);
    await page.keyboard.press("Escape");
    await expect(dialog, `${name} closed again`).toBeHidden();
  }

  const vectorizer = await openVectorizer(page);
  for (const name of ["Insert", "Cancel"]) {
    const button = vectorizer.getByRole("button", { name, exact: true });
    await expect(button, `Vectorize: ${name} is whole on the screen`).toBeInViewport({ ratio: 1 });
    await expectSide(button, "height", ACTION, `Vectorize: ${name} is a finger tall`);
  }
});

test("what a finger presses in a window is a finger tall", async ({ page }) => {
  await openBoard(page);
  await answerShare(page);

  // The way out of each window: a round button, as wide as it is tall.
  for (const [command, name] of [
    ["Keyboard shortcuts", "Keyboard Shortcuts"],
    ["Export", "Export Drawing"],
    ["Mermaid to diagram", "Mermaid to diagram"],
    ["Draw with your AI", "Draw with your AI"],
    ["Connect your AI", "Connect your AI"],
    ["Live collaboration", "Live Collaboration"],
  ] as const) {
    await run(page, command);
    const dialog = page.getByRole("dialog", { name });
    await expect(dialog, `${name} opened`).toBeVisible();
    const close = dialog.getByRole("button", { name: "Close dialog" });
    await expectSide(close, "height", FINGER, `${name}: Close is a finger tall`);
    await expectSide(close, "width", FINGER, `${name}: Close is a finger wide`);
    await page.keyboard.press("Escape");
    await expect(dialog, `${name} closed again`).toBeHidden();
  }

  // A row of the palette.
  await page.keyboard.press("ControlOrMeta+/");
  await expect(paletteInput(page)).toBeVisible();
  const option = page.getByRole("option").first();
  await expectSide(option, "height", ACTION, "a command of the palette");
  await page.keyboard.press("Escape");
  await expect(paletteInput(page)).toBeHidden();

  // A choice of a few, in the export window and in the vectorizer.
  await run(page, "Export");
  const exporter = page.getByRole("dialog", { name: "Export Drawing" });
  for (const scale of ["1x", "2x", "3x"]) {
    const chip = exporter.getByRole("button", { name: scale, exact: true });
    await expectSide(chip, "height", FINGER, `the export's ${scale}`);
  }
  await page.keyboard.press("Escape");
  await expect(exporter).toBeHidden();

  const vectorizer = await openVectorizer(page);
  for (const preset of ["Poster", "Photo", "Line art"]) {
    const choice = vectorizer
      .getByRole("group", { name: "Preset" })
      .getByRole("button", { name: preset, exact: true });
    await expectSide(choice, "height", FINGER, `the vectorizer's ${preset}`);
  }
  await page.keyboard.press("Escape");
  await expect(vectorizer).toBeHidden();

  // The two answers of a question, and neither the smaller.
  await run(page, "Reset the canvas");
  const question = page.getByRole("alertdialog", { name: "Clear canvas" });
  await expect(question).toBeVisible();
  for (const name of ["Cancel", "Confirm"]) {
    const answer = question.getByRole("button", { name, exact: true });
    await expectSide(answer, "height", ACTION, `the question's ${name}`);
  }
  await question.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(question).toBeHidden();
});

test("New presentation keeps the button that makes the scenes on the screen, whatever is rolled", async ({
  page,
}) => {
  await openBoard(page);
  await run(page, "New presentation");
  const dialog = page.getByRole("dialog", { name: "New presentation" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("textbox", { name: "Your script" }).fill(SCRIPT.join(" "));
  await expect(
    dialog.getByRole("list", { name: "The scenes it makes" }).getByRole("listitem"),
    "a scene for each sentence, listed",
  ).toHaveCount(SCRIPT.length);

  // The window is what scrolls, and it holds more than the screen shows: were it to fit,
  // its last row would be on the screen whatever held it there, and this would say nothing.
  const rolled = () => dialog.evaluate((card) => card.scrollTop);
  const room = await dialog.evaluate((card) => card.scrollHeight - card.clientHeight);
  expect(room, "the window holds more than the screen shows").toBeGreaterThan(ACTION);
  expect(await rolled(), "and none of it is rolled as it opens").toBe(0);

  const make = dialog.getByRole("button", { name: "Make the scenes" });
  const cancel = dialog.getByRole("button", { name: "Cancel", exact: true });
  for (const [top, where] of [
    [0, "as it opens"],
    [Math.round(room / 2), "rolled half way"],
    [room, "rolled to its end"],
  ] as const) {
    await dialog.evaluate((card, to) => card.scrollTo(0, to), top);
    await expect.poll(rolled, `the window, ${where}`).toBeGreaterThanOrEqual(top - 1);
    // Whole, and not under the fold of the window's own scroll.
    await expect(make, `${where}: Make the scenes is whole on the screen`).toBeInViewport({
      ratio: 1,
    });
    await expect(cancel, `${where}: Cancel is whole on the screen`).toBeInViewport({ ratio: 1 });
  }
  await expectSide(make, "height", ACTION, "Make the scenes is a finger tall");
  await expectSide(cancel, "height", ACTION, "Cancel is a finger tall");
});

test("the small things of a window are a finger tall too", async ({ page }) => {
  // Each of them may wait its whole time when none is tall enough.
  test.slow();
  await openBoard(page);
  // A computer on a network, with its link on the internet open: the share window then has
  // its other links to open, and the words that close the one on the internet.
  await answerShare(page, {
    lan: [
      { origin: "http://c2r19s1.42madrid.com:5273", over: "wired" },
      { origin: "http://10.12.19.1:5273", over: "wired" },
    ],
    public: "https://keen-lamp-rise.trycloudflare.com",
    tunnel: { state: "on" },
  });

  // An answer of a few, in New presentation. The card is what a finger presses; the radio under
  // it is what is checked, and has no size of its own.
  await run(page, "New presentation");
  const video = page.getByRole("dialog", { name: "New presentation" });
  await expect(video).toBeVisible();
  for (const answer of ["Landscape", "Vertical", "Square", "Sentence", "Line"]) {
    const card = video
      .locator("label")
      .filter({ has: page.getByRole("radio", { name: new RegExp(`^${answer}`) }) });
    await expectTall(card, ACTION, `New presentation: the answer ${answer}`);
  }
  await page.keyboard.press("Escape");
  await expect(video).toBeHidden();

  // A row that opens what is under it.
  await run(page, "Draw with your AI");
  const ai = page.getByRole("dialog", { name: "Draw with your AI" });
  await expect(ai).toBeVisible();
  await expectTall(
    ai.locator("summary", { hasText: "Using an AI in your terminal" }),
    FINGER,
    "Draw with your AI: the row that opens",
  );
  await page.keyboard.press("Escape");
  await expect(ai).toBeHidden();

  await run(page, "Live collaboration");
  const share = page.getByRole("dialog", { name: "Live Collaboration" });
  await expect(share).toBeVisible();
  for (const row of ["Other links", "How does this work?"]) {
    await expectTall(share.locator("summary", { hasText: row }), FINGER, `Share: the row ${row}`);
  }
  // Words that are pressed, in a sentence.
  await expectTall(
    share.getByRole("button", { name: "Stop sharing on the internet" }),
    FINGER,
    "Share: Stop sharing on the internet",
  );
  // Nobody has said who they are on this page, so their row asks: the form is open.
  const form = share.getByRole("form", { name: "Your name and cursor" });
  for (const name of ["Cancel", "Save"]) {
    await expectTall(form.getByRole("button", { name, exact: true }), FINGER, `Share: ${name}`);
  }
  await form.getByRole("button", { name: "Save", exact: true }).click();
  await expect(form).toBeHidden();
  await expectTall(
    share.getByRole("button", { name: "Change name and cursor" }),
    FINGER,
    "Share: Change name and cursor",
  );
});

test("with someone else on the board, what is pressed about them is a finger tall", async ({
  page,
  browser,
}) => {
  // The one who presents is at a computer; this page is the phone that is told of it.
  const live = relay();
  const scene = [rectangleElement("shown")];
  const computer = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const presenter = await computer.newPage();
  await openBoard(presenter, "e2e", { live: live.join, scene });
  await openBoard(page, "e2e", { live: live.join, hash: new URL(presenter.url()).hash, scene });
  await answerShare(page);

  await presenter.keyboard.press("Control+Alt+p");
  const notice = page.getByRole("status").filter({ hasText: "is presenting" });
  await expectTall(notice.getByRole("button", { name: "Follow" }), FINGER, "Follow");
  const box = (await notice.boundingBox())!;
  expect(box.x, "the notice starts on the screen").toBeGreaterThanOrEqual(0);
  expect(box.x + box.width, "and ends on it").toBeLessThanOrEqual(390);

  await presenter.keyboard.press("Escape");
  await expect(notice).toBeHidden();

  // Beside the other person, in the share window: the words that write to them alone.
  await run(page, "Live collaboration");
  const share = page.getByRole("dialog", { name: "Live Collaboration" });
  await expect(share).toBeVisible();
  await expectTall(
    share.getByRole("button", { name: /^Message .+ privately$/ }),
    FINGER,
    "Share: Message privately",
  );
});
