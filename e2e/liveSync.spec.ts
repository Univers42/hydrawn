import type { Browser, BrowserContext, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { clickTrackWav, sceneSound } from "./voice.ts";
import {
  boardServer,
  clickElement,
  listenForPicker,
  OPEN_CANVAS,
  openBoard,
  patchedElements,
  pickTool,
  regionInk,
  relay,
  sceneElements,
  selection,
  type Board,
  type SceneElement,
} from "./board.ts";
import { drawnPicture, pictureScene, planOf } from "./pictures.ts";

/**
 * What drawing together must not lose, as two people see it.
 *
 * Reported: people who connected saw a board missing what the others had drawn, pictures
 * and videos among it; a text appeared on other screens only when finished; and a photo
 * moved went to everyone whole each time. See `realtimeClient.ts` and `liveBroadcast.ts`.
 *
 * Every page here loads the board from a stubbed server that has nothing saved, so what
 * a page sees of another's work came over the live link or not at all.
 */

const AT = { x: OPEN_CANVAS.left + 100, y: OPEN_CANVAS.top + 80 };
const around = (x: number, y: number, width = 160, height = 110) => ({
  left: x - 10,
  top: y - 10,
  right: x + width,
  bottom: y + height,
});

type Live = ReturnType<typeof relay>;
type Server = ReturnType<typeof boardServer>;

/** What the real relays carry in one frame: a publish over it is dropped, unanswered. */
const RELAY_CAP = 64 * 1024;

/**
 * The first page on the board, with a room another page can join. With a `server`, the
 * room is the real thing for big bytes: a relay that drops what the real ones drop, and a
 * server that keeps what is saved — the only other way a page has to anything.
 */
async function host(
  page: Page,
  server?: Server,
): Promise<{ board: Board; live: Live; hash: string }> {
  const live = relay(server ? { payloadCap: RELAY_CAP } : {});
  const board = await openBoard(page, "e2e", { live: live.join, ...(server ? { server } : {}) });
  return { board, live, hash: new URL(page.url()).hash };
}

/** A second person, in a browser of their own, joining `live`'s room. */
async function colleague(
  browser: Browser,
  live: Live,
  hash: string,
  init?: () => void,
  server?: Server,
): Promise<{ board: Board; context: BrowserContext; done: () => Promise<void> }> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  // The fixture watches the first page only.
  const thrown: string[] = [];
  page.on("pageerror", (error) => thrown.push(error.message));
  const board = await openBoard(page, "e2e", {
    live: live.join,
    hash,
    ...(server ? { server } : {}),
  });
  const done = async () => {
    expect(thrown, "the colleague's page threw").toEqual([]);
    await context.close();
  };
  return { board, context, done };
}

async function drawBox(board: Board, x = AT.x, y = AT.y): Promise<void> {
  const { page, box } = board;
  await pickTool(page, "Rectangle");
  await page.mouse.move(box.x + x, box.y + y);
  await page.mouse.down();
  await page.mouse.move(box.x + x + 140, box.y + y + 90, { steps: 4 });
  await page.mouse.up();
}

test("someone who joins sees what was drawn before they came, saved or not", async ({
  page,
  browser,
}) => {
  const { board, live, hash } = await host(page);
  await drawBox(board);
  await drawBox(board, AT.x + 250, AT.y);
  await expect.poll(async () => (await sceneElements(page)).length).toBe(2);

  // The server has none of it: only the people already here do.
  const other = await colleague(browser, live, hash);
  await expect
    .poll(async () => (await sceneElements(other.board.page)).length, {
      message: "the newcomer was not sent what was on the board",
    })
    .toBe(2);
  await other.done();
});

test("two tabs of one browser session see each other", async ({ page, browser }) => {
  // A duplicated tab carries the session over. Two pages with one id each dropped the
  // other's frames as their own echo.
  const sameSession = () => sessionStorage.setItem("drawnosaurus:clientId", "user_duplicated");
  await page.addInitScript(sameSession);
  const { board, live, hash } = await host(page);
  const other = await colleague(browser, live, hash, sameSession);

  await drawBox(board);

  await expect.poll(async () => (await sceneElements(other.board.page)).length).toBe(1);
  await other.done();
});

test("a word shows on the other screen while it is being typed", async ({ page, browser }) => {
  const { board, live, hash } = await host(page);
  const other = await colleague(browser, live, hash);
  const theirs = other.board.page;
  const where = around(AT.x, AT.y, 260, 60);
  const before = await regionInk(theirs, where);

  await pickTool(page, "Text");
  await page.mouse.click(board.box.x + AT.x, board.box.y + AT.y);
  await page.keyboard.type("Hello there");

  // Not committed — the editor is still open — and yet it is on their screen.
  await expect
    .poll(async () => (await regionInk(theirs, where)) - before, {
      message: "the words did not appear while they were typed",
    })
    .toBeGreaterThan(0.003);
  expect(
    (await sceneElements(theirs)).filter((el) => el.type === "text"),
    "a preview, not an edit",
  ).toEqual([]);

  await page.keyboard.press("Control+Enter");
  await expect
    .poll(async () => (await sceneElements(theirs)).find((el) => el.type === "text")?.text)
    .toBe("Hello there");
  await other.done();
});

// The text being typed goes out as a gesture does, with the shape it grows and nothing
// saved until it is done (`engine/text_session.rs`).
test("a shape grows on the other screen as its label is typed", async ({ page, browser }) => {
  const { board, live, hash } = await host(page);
  const other = await colleague(browser, live, hash);
  const theirs = other.board.page;
  await drawBox(board);
  await expect.poll(async () => (await sceneElements(theirs)).length).toBe(1);
  const drawn = (await sceneElements(theirs))[0]!;
  // Just under the box as drawn, 140 × 90: empty until it grows.
  const below = { left: AT.x + 10, right: AT.x + 130, top: AT.y + 100, bottom: AT.y + 150 };
  const before = await regionInk(theirs, below);

  await page.mouse.dblclick(board.box.x + AT.x + 70, board.box.y + AT.y + 45);
  await expect(page.locator("textarea[aria-label='Text editor']")).toBeFocused();
  await page.keyboard.type("one\ntwo\nthree\nfour\nfive");

  await expect
    .poll(async () => (await regionInk(theirs, below)) - before, {
      message: "the shape did not grow on the other screen while its label was typed",
    })
    .toBeGreaterThan(0.003);
  expect((await sceneElements(theirs))[0]!.height, "a preview, not an edit").toBe(drawn.height);

  await page.keyboard.press("Escape");
  await expect
    .poll(async () => (await sceneElements(theirs)).find((el) => el.type === "rectangle")?.height)
    .toBeGreaterThan(drawn.height);
  await other.done();
});

test("what someone held is theirs no longer the moment their page goes", async ({
  page,
  browser,
}) => {
  const { board, live, hash } = await host(page);
  const other = await colleague(browser, live, hash);
  // Just drawn, so selected — so held.
  await drawBox(other.board);
  await expect.poll(async () => (await sceneElements(page)).length).toBe(1);
  await pickTool(page, "Select");
  await clickElement(board, 0);
  expect(await selection(page), "setup: the colleague holds it").toEqual([]);

  // Gone without a word, as a page reloaded or navigated away is: an unloading page
  // runs no goodbye of its own.
  await other.board.page.goto("about:blank");

  await expect
    .poll(
      async () => {
        await clickElement(board, 0);
        return (await selection(page)).length;
      },
      { message: "still held by someone who had left", timeout: 5_000 },
    )
    .toBe(1);
  await other.done();
});

/** A picture of noise: it does not compress, so its size is measurable in frames. */
async function noisyPng(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 240;
    canvas.height = 160;
    const ctx = canvas.getContext("2d")!;
    const pixels = ctx.createImageData(canvas.width, canvas.height);
    let seed = 7;
    for (let i = 0; i < pixels.data.length; i += 1) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      pixels.data[i] = i % 4 === 3 ? 255 : seed & 0xff;
    }
    ctx.putImageData(pixels, 0, 0);
    return canvas.toDataURL("image/png").split(",")[1]!;
  });
  return Buffer.from(base64, "base64");
}

test("a photo too big for a frame reaches the other screen by the server, once, and is moved without it", async ({
  page,
  browser,
}) => {
  // Measured before this was so: the photo's first patch was a frame of 78,738 characters,
  // the relay dropped it without a word, and the next move reached the other screen as an
  // image with no picture — for good.
  const server = boardServer();
  const { board, live, hash } = await host(page, server);
  const other = await colleague(browser, live, hash, undefined, server);
  const theirs = other.board.page;

  const listening = await listenForPicker(page);
  await pickTool(page, "Insert image");
  const file = await noisyPng(page);
  await (
    await listening.opened
  ).setFiles({ name: "noise.png", mimeType: "image/png", buffer: file });
  const picture = async (target: Page) =>
    (await sceneElements(target)).find((el) => el.type === "image") as
      { x: number; y: number; width: number; height: number; dataUrl?: string } | undefined;
  await expect
    .poll(async () => (await picture(page))?.dataUrl?.length ?? 0)
    .toBeGreaterThan(50_000);
  const pictureSize = (await picture(page))!.dataUrl!.length;
  // It arrives, whole — by the server, since no frame could carry it.
  await expect
    .poll(async () => (await picture(theirs))?.dataUrl?.length ?? 0, {
      message: "the picture never reached the other screen",
    })
    .toBe(pictureSize);
  expect(
    Math.max(...live.frames.map((frame) => frame.length)),
    "a frame the relay would have dropped",
  ).toBeLessThan(RELAY_CAP);
  expect(
    live.frames.reduce((sum, frame) => sum + frame.length, 0),
    "the picture rode the live link",
  ).toBeLessThan(pictureSize / 4);

  const framesBefore = live.frames.length;
  const savesBefore = (await patchedElements(page)).length;
  const placed = (await picture(page))!;
  const { x, y, scale } = await page.evaluate(() => window.__drawEngine!.camera);
  const centre = {
    x: board.box.x + (placed.x + placed.width / 2) * scale + x,
    y: board.box.y + (placed.y + placed.height / 2) * scale + y,
  };
  await pickTool(page, "Select");
  await page.mouse.move(centre.x, centre.y);
  await page.mouse.down();
  await page.mouse.move(centre.x + 120, centre.y + 40, { steps: 6 });
  await page.mouse.up();

  await expect.poll(async () => (await picture(theirs))!.x).toBeCloseTo(placed.x + 120 / scale, 0);
  const theirCopy = (await picture(theirs))!;
  expect(theirCopy.dataUrl?.length, "and it still has its picture").toBe(pictureSize);

  const moveFrames = live.frames.slice(framesBefore).map((frame) => frame.length);
  expect(moveFrames.length, "setup: the move went out").toBeGreaterThan(0);
  expect(Math.max(...moveFrames), "a frame of the move carried the picture").toBeLessThan(
    pictureSize / 4,
  );
  await expect.poll(async () => (await patchedElements(page)).length).toBeGreaterThan(savesBefore);
  const saved = (await patchedElements(page)).slice(savesBefore);
  expect(
    saved.filter((el) => el.type === "image" && "dataUrl" in el),
    "the save of the move carried the picture",
  ).toEqual([]);
  // Let the other screen's own save of the move land, then: one upload in all. Whoever
  // was handed the picture by the server did not hand it back.
  await expect
    .poll(() => server.received.filter((el) => el.type === "image").length)
    .toBeGreaterThan(1);
  expect(
    server.received.filter((el) => "dataUrl" in el).length,
    "the picture crossed to the server more than once",
  ).toBe(1);
  await other.done();
});

test("a sentence typed for a scene somebody else has is written once they let go of it", async ({
  page,
  browser,
}) => {
  const { live, hash } = await host(page);
  const other = await colleague(browser, live, hash);
  const theirs = other.board.page;
  const [first] = await page.evaluate(() =>
    (
      window.__drawEngine as unknown as {
        addScenes(shape: string, script: { note: string; words: number }[]): string[];
      }
    ).addScenes("landscape", [
      { note: "Un.", words: 1 },
      { note: "Deux.", words: 1 },
    ]),
  );
  const noteOf = async (target: Page) =>
    (
      (await sceneElements(target)).find((el) => el.id === first) as
        { scene?: { note?: string } } | undefined
    )?.scene?.note;
  await expect.poll(() => noteOf(theirs)).toBe("Un.");
  // Making them selected them, and a scene selected is a scene held.
  const select = (target: Page, ids: string[]) =>
    target.evaluate((list) => window.__drawEngine!.select(list), ids);
  await select(page, []);
  await expect
    .poll(async () => {
      await select(theirs, [first!]);
      return selection(theirs);
    })
    .toEqual([first]);

  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  const field = page
    .getByRole("dialog", { name: "Board" })
    .getByLabel("What is said in scene 1", { exact: true });
  await expect
    .poll(async () => {
      await select(page, [first!]);
      return selection(page);
    }, "setup: the colleague holds it")
    .toEqual([]);
  await field.fill("Bonjour.");
  await field.press("Enter");
  await expect(page.getByText(/is working on this/)).toBeVisible();
  expect(await noteOf(page), "nobody else writes on a scene that is held").toBe("Un.");
  await expect(field).toHaveValue("Bonjour.");

  await select(theirs, []);
  await expect
    .poll(() => noteOf(theirs), { message: "her words were left in the field and nowhere else" })
    .toBe("Bonjour.");
  expect(await noteOf(page)).toBe("Bonjour.");
  await other.done();
});

/** `target` holds exactly `ids`: selected there, and nobody else able to select them. */
async function holds(target: Page, ids: string[]): Promise<void> {
  await expect
    .poll(async () => {
      await target.evaluate((list) => window.__drawEngine!.select(list), ids);
      return selection(target);
    })
    .toEqual(ids);
}

const SCENE_BOX = { x: 220, y: 140, width: 640, height: 400 };
const PICTURE_BOX = { x: 300, y: 200, width: 400, height: 200 };

test("a picture somebody has is given its lines once they let go of it", async ({
  page,
  browser,
}) => {
  const dataUrl = await drawnPicture(page, { width: 600, height: 300 }, [
    { from: [60, 150], to: [540, 150], width: 10 },
  ]);
  // The scene brings its things in by a fade, so nothing reads the picture yet.
  const [frame, picture] = pictureScene(dataUrl, SCENE_BOX, PICTURE_BOX);
  const live = relay();
  await openBoard(page, "e2e", {
    live: live.join,
    scene: [{ ...frame!, scene: { enter: "fade" } } as typeof frame, picture] as SceneElement[],
  });
  // Theirs is a page that cannot read a picture, or it would read this one itself.
  const other = await colleague(browser, live, new URL(page.url()).hash, () => {
    window.createImageBitmap = () => Promise.reject(new Error("not here"));
  });
  const theirs = other.board.page;
  await expect.poll(async () => (await sceneElements(theirs)).length).toBe(2);
  await holds(theirs, ["picture"]);
  await expect
    .poll(async () => {
      await page.evaluate(() => window.__drawEngine!.select(["picture"]));
      return selection(page);
    }, "setup: the colleague holds it")
    .toEqual([]);

  await page.evaluate(() => {
    const engine = window.__drawEngine! as unknown as {
      select(ids: string[]): void;
      setSceneTiming(patch: { enter: string }): void;
    };
    engine.select(["scene"]);
    engine.setSceneTiming({ enter: "draw" });
  });
  // Longer than the page waits after a change before it looks for pictures to read.
  await page.waitForTimeout(1200);
  const planOn = async (target: Page) =>
    (await sceneElements(target)).find((el) => el.id === "picture")?.drawPlan;
  expect(await planOn(page), "nobody else writes on a picture that is held").toBeUndefined();

  await theirs.evaluate(() => window.__drawEngine!.select([]));
  const plan = await planOf(page);
  await expect.poll(() => planOn(theirs)).toBe(plan);
  await other.done();
});

test("a plan that comes with an older copy does not take her last move out of the save", async ({
  page,
  browser,
}) => {
  const dataUrl = await drawnPicture(page, { width: 600, height: 300 }, [
    { from: [60, 150], to: [540, 150], width: 10 },
  ]);
  const [frame, picture] = pictureScene(dataUrl, SCENE_BOX, PICTURE_BOX);
  const live = relay();
  // What the room sends her is kept back while `late`, and then comes in its order.
  let late = false;
  const waiting: (() => void)[] = [];
  const slow: typeof live.join = (socket) =>
    live.join({
      onMessage: (heard: (message: string | Buffer) => void) => socket.onMessage(heard),
      onClose: (heard: () => void) => socket.onClose(heard),
      send: (message: string) => {
        if (late) waiting.push(() => socket.send(message));
        else socket.send(message);
      },
    } as unknown as typeof socket);
  // Hers is a page that cannot read a picture, so the plan is the colleague's to send.
  await page.addInitScript(() => {
    window.createImageBitmap = () => Promise.reject(new Error("not here"));
  });
  const board = await openBoard(page, "e2e", {
    live: slow,
    scene: [{ ...frame!, scene: { enter: "fade" } } as typeof frame, picture] as SceneElement[],
  });
  const other = await colleague(browser, live, new URL(page.url()).hash);
  const theirs = other.board.page;
  await expect.poll(async () => (await sceneElements(theirs)).length).toBe(2);

  late = true;
  await theirs.evaluate(() => {
    const engine = window.__drawEngine! as unknown as {
      select(ids: string[]): void;
      setSceneTiming(patch: { enter: string }): void;
    };
    engine.select(["scene"]);
    engine.setSceneTiming({ enter: "draw" });
    engine.select([]);
  });
  const plan = await planOf(theirs);
  const here = async () => (await sceneElements(page)).find((el) => el.id === "picture")!;
  const planned = (await sceneElements(theirs)).find((el) => el.id === "picture")!;
  const sent = live.frames.length;
  await page.mouse.click(board.box.x + 500, board.box.y + 300);
  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("Shift+ArrowRight");
  const moved = await here();
  expect(moved.version, "setup: her copy is the newer").toBeGreaterThan(planned.version!);
  expect(live.frames.length, "setup: and she is on the line").toBeGreaterThan(sent);
  const saved = async () =>
    (await patchedElements(page)).filter((el) => el.id === "picture").map((el) => el.x);
  expect(await saved(), "setup: nothing is saved yet").toEqual([]);

  late = false;
  for (const send of waiting.splice(0)) send();
  await expect.poll(async () => (await here()).drawPlan, "the plan is taken").toBe(plan);
  expect((await here()).x, "and the picture stays where she put it").toBe(moved.x);
  await expect.poll(saved, "her move was left out of the save").toContain(moved.x);
  await other.done();
});

test("a name typed for a scene somebody took meanwhile is not written, and that is said", async ({
  page,
  browser,
}) => {
  const live = relay();
  // Clear of the panel, which opens over the board's left 278px once the scene is chosen:
  // the name is pressed twice, and the second press is the name's and not the panel's.
  const clear = { ...SCENE_BOX, x: 300 };
  const [frame] = pictureScene("", clear, PICTURE_BOX);
  const board = await openBoard(page, "e2e", { live: live.join, scene: [frame!] });
  const other = await colleague(browser, live, new URL(page.url()).hash);
  const theirs = other.board.page;
  await expect.poll(async () => (await sceneElements(theirs)).length).toBe(1);
  const nameOf = async (target: Page) => (await sceneElements(target))[0]?.name;
  const typeName = async (name: string) => {
    await page.mouse.dblclick(board.box.x + clear.x + 10, board.box.y + clear.y - 10);
    await page.getByLabel("Frame name", { exact: true }).fill(name);
  };

  await typeName("Mine");
  await page.evaluate(() => window.__drawEngine!.select([]));
  await holds(theirs, ["scene"]);
  await expect
    .poll(async () => {
      await page.evaluate(() => window.__drawEngine!.select(["scene"]));
      return selection(page);
    }, "setup: the colleague holds it")
    .toEqual([]);
  await page.keyboard.press("Enter");
  await expect(page.getByText(/is working on this/)).toBeVisible();
  expect(await nameOf(page)).toBe("One");

  await theirs.evaluate(() => window.__drawEngine!.select([]));
  await expect
    .poll(async () => {
      await page.evaluate(() => window.__drawEngine!.select(["scene"]));
      return selection(page);
    })
    .toEqual(["scene"]);
  await typeName("Ours");
  await page.keyboard.press("Enter");
  await expect.poll(() => nameOf(theirs)).toBe("Ours");
  await other.done();
});

test("a scene's voice reaches the other screen once, and the scene is renamed, resized and reordered without it", async ({
  page,
  browser,
}) => {
  const server = boardServer();
  const { live, hash } = await host(page, server);
  const other = await colleague(browser, live, hash, undefined, server);
  const theirs = other.board.page;

  // Two scenes, drawn by the engine as "New presentation" draws them.
  const [first, second] = await page.evaluate(() =>
    (
      window.__drawEngine as unknown as {
        addScenes(shape: string, script: { note: string; words: number }[]): string[];
      }
    ).addScenes("landscape", [
      { note: "Un.", words: 1 },
      { note: "Deux.", words: 1 },
    ]),
  );
  const frames = async (target: Page) =>
    (await sceneElements(target)).filter((el) => el.type === "frame");
  await expect.poll(async () => (await frames(theirs)).length).toBe(2);

  // A voice brought in on the first scene: two seconds of uncompressed sound, a quarter
  // of a megabyte — four times what the relay carries in a frame.
  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  await page
    .getByRole("navigation", { name: "The steps of a video" })
    .getByRole("button", { name: "Voice" })
    .click();
  const row = page
    .getByRole("dialog", { name: "Board" })
    .getByRole("group", { name: "Voice of scene 1", exact: true });
  const framesBefore = live.frames.length;
  await row
    .locator('input[type="file"]')
    .setInputFiles({ name: "clicks.wav", mimeType: "audio/wav", buffer: clickTrackWav() });
  await expect(row.getByRole("button", { name: "Remove the voice" })).toBeVisible({
    timeout: 15_000,
  });

  const soundOf = sceneSound;
  const sound = (await soundOf(page, first!))!;
  expect(sound.length, "setup: a sound no frame carries").toBeGreaterThan(RELAY_CAP * 3);

  // The other screen has it, whole, and its scene lasts what it lasts here.
  await expect
    .poll(async () => (await soundOf(theirs, first!))?.length ?? 0, {
      message: "the voice never reached the other screen",
      timeout: 15_000,
    })
    .toBe(sound.length);
  expect(await soundOf(theirs, first!)).toBe(sound);
  const lengthOf = async (target: Page) => {
    const plan = await target.evaluate(() => window.__drawEngine!.scenePlan());
    const scene = plan.find((each) => each.frameId === plan[0]!.frameId)!;
    return Math.round(scene.drawMs + scene.holdMs);
  };
  expect(await lengthOf(theirs)).toBe(await lengthOf(page));

  // Renamed, resized and reordered: each reaches the other screen, none carries the sound.
  await page.evaluate(
    ([one, two]) => {
      const engine = window.__drawEngine as unknown as {
        renameFrame(id: string, name: string): void;
        editElements(json: string): unknown;
        setPresentationPath(ids: string[]): void;
      };
      engine.renameFrame(one!, "Opening");
      engine.editElements(JSON.stringify({ edits: [{ id: one, width: 1600, height: 900 }] }));
      engine.setPresentationPath([two!, one!]);
    },
    [first, second],
  );
  await expect
    .poll(async () => {
      const scene = (await frames(theirs)).find((frame) => frame.id === first);
      return [scene?.name, scene?.width, scene?.pathStep];
    })
    .toEqual(["Opening", 1600, 1]);
  expect(await soundOf(theirs, first!), "an edit of the scene lost its voice").toBe(sound);

  const sent = live.frames.slice(framesBefore).map((frame) => frame.length);
  expect(Math.max(...sent), "a frame the relay would have dropped").toBeLessThan(RELAY_CAP);
  expect(
    sent.reduce((sum, length) => sum + length, 0),
    "the voice rode the live link",
  ).toBeLessThan(sound.length / 8);
  // One upload in all, by whoever brought it in; every save after it is without.
  await expect
    .poll(() => server.received.filter((el) => el.id === first && el.name === "Opening").length)
    .toBeGreaterThan(0);
  expect(
    server.received.filter((el) => "sound" in el).length,
    "the voice crossed to the server more than once",
  ).toBe(1);
  await other.done();
});
