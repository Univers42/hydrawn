import type { Locator, Page } from "@playwright/test";
import { GUIDE } from "../../packages/ai-link/src/guide.ts";
import { expect, test } from "../fixtures.ts";
import { activeTool, sceneElements, type SceneElement } from "../board.ts";
import { aiRelay } from "./aiLink.ts";
import { openApp } from "./drawing.ts";

/**
 * "Connect your AI": a person's own AI, in their terminal, drawing on the board they
 * have open — and nothing of the board leaving the browser until they say so.
 *
 * `packages/ai-link` holds the link's own rules (a frame played again, a stranger on the
 * relay, a refusal), `packages/mcp` the protocol an AI client speaks, and
 * `apps/web/src/lib/ai/aiTools.test.ts` each tool against a fake board. This file is what
 * a person sees, with the real page and the real engine at one end and the bridge's own
 * code at the other (`aiLink.ts`).
 */

const dialogOf = (page: Page): Locator => page.getByRole("dialog", { name: "Connect your AI" });

async function openDialog(page: Page): Promise<Locator> {
  await page.getByRole("button", { name: "Open main menu" }).click();
  await page.getByRole("menuitem", { name: /^Connect your AI/ }).click();
  const dialog = dialogOf(page);
  await expect(dialog).toBeVisible();
  return dialog;
}

/** This browser's pairing code, read where a person copies it from. */
async function codeIn(dialog: Locator): Promise<string> {
  const setup = dialog.locator(".cmd code").nth(1);
  await expect(setup).toContainText("hydrawn1-");
  const code = /hydrawn1-[A-Za-z0-9_-]+/.exec((await setup.textContent()) ?? "")?.[0];
  if (!code) throw new Error("no pairing code in the dialog");
  return code;
}

const status = (dialog: Locator): Locator => dialog.getByRole("status");

const TWO_BOXES = {
  elements: [
    { type: "rectangle", id: "a", x: 0, y: 0, width: 160, height: 70, label: { text: "Browser" } },
    { type: "rectangle", id: "b", x: 320, y: 0, width: 160, height: 70, label: { text: "Relay" } },
    { type: "arrow", x: 160, y: 35, width: 160, height: 0, start: { id: "a" }, end: { id: "b" } },
  ],
};

test("the board connects to nothing until the link is turned on, and says so once it is", async ({
  page,
}) => {
  const relay = await aiRelay(page);
  await openApp(page);
  const dialog = await openDialog(page);

  await expect(status(dialog)).toHaveText("Off");
  await expect(page.getByLabel("AI link", { exact: true })).toHaveCount(0);
  // The dialog is open and has shown the code: still no socket.
  await codeIn(dialog);
  expect(relay.pageSockets()).toEqual({ opened: 0, open: 0 });

  await dialog.getByRole("button", { name: "Turn on" }).click();
  await expect(status(dialog)).toHaveText("Waiting for your AI…");
  expect(relay.pageSockets()).toEqual({ opened: 1, open: 1 });

  // The dialog holds the keys while it is open: a tool's key is not the board's.
  await page.keyboard.press("2");
  expect(await activeTool(page)).toBe("select");

  // And with the dialog closed, the board still says the link is on. (Where the focus
  // lands after a dialog opened from the main menu is `docs/reference/shortcuts.md`'s
  // known limit, the same for every such dialog, and not asserted here.)
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByLabel("AI link", { exact: true })).toHaveText("AI link on");
});

test("an AI that asks is put to the person; allowed, it draws in one step and can look at it", async ({
  page,
}) => {
  const relay = await aiRelay(page);
  await openApp(page);
  const dialog = await openDialog(page);
  await dialog.getByRole("button", { name: "Turn on" }).click();
  const code = await codeIn(dialog);
  // Closed: the question has to come and find the person.
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  const bridge = relay.bridge(code, "Spec Client");
  const drawing = bridge.call("add_elements", TWO_BOXES);

  await expect(dialog).toBeVisible();
  await expect(status(dialog)).toHaveText("Spec Client is asking to connect");
  expect(await sceneElements(page), "nothing is drawn while the person is being asked").toEqual([]);

  await dialog.getByRole("button", { name: "Allow" }).click();
  const drawn = await drawing;
  expect(drawn.isError, JSON.stringify(drawn.content)).toBe(false);
  await expect(status(dialog)).toHaveText("Connected: Spec Client");

  // Two boxes, their two labels and the arrow between them — the arrow attached, and the
  // labels laid out by the engine, not by what the AI sent.
  const scene = await sceneElements(page);
  expect(scene.map((element) => element.type).sort()).toEqual(
    ["arrow", "rectangle", "rectangle", "text", "text"].sort(),
  );
  const arrow = scene.find((element) => element.type === "arrow");
  if (!arrow) throw new Error("no arrow on the board");
  const boxes = scene.filter((element) => element.type === "rectangle").map((el) => el.id);
  expect(boxes).toContain(arrow.startBinding);
  expect(boxes).toContain(arrow.endBinding);
  const label = scene.find((element) => element.type === "text");
  expect(label?.width, "the engine measured the label").toBeGreaterThan(0);

  // It can read what it drew, under the board's ids…
  const read = await bridge.call("get_board");
  const text = read.content[0]?.type === "text" ? read.content[0].text : "";
  expect(text).toContain('"label":"Browser"');
  expect(text).toContain(String(arrow.startBinding));

  // …and look at it: a PNG, whole, across the link in parts.
  const shot = await bridge.call("screenshot");
  const image = shot.content.find((item) => item.type === "image");
  if (image?.type !== "image") throw new Error("the screenshot carried no picture");
  const png = Buffer.from(image.data, "base64");
  expect(png.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  expect(png.subarray(-8, -4).toString("latin1"), "its last chunk is there too").toBe("IEND");

  // The whole batch is one step of the person's undo.
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /^Undo/ }).click();
  await expect.poll(() => sceneElements(page)).toEqual([]);
  bridge.stop();
});

/** The JSON a tool's text answer carries after its preface. */
function answer(result: { content: { type: string; text?: string }[] }): Record<string, unknown> {
  const text = result.content.find((item) => item.type === "text")?.text ?? "";
  return JSON.parse(text.slice(text.indexOf("{"))) as Record<string, unknown>;
}

test("it draws scenes that are played, as its guide shows them, and says how what is there comes in", async ({
  page,
}) => {
  const relay = await aiRelay(page);
  await openApp(page);
  const dialog = await openDialog(page);
  await dialog.getByRole("button", { name: "Turn on" }).click();
  const bridge = relay.bridge(await codeIn(dialog));

  // The last document of the guide, the way an AI would come by it: a title that comes in
  // on a beat, and a second scene a hand draws.
  const documents = [...GUIDE.matchAll(/```json\n([\s\S]*?)\n```/g)]
    .map((match) => match[1]!)
    .filter((block) => block.includes('"osidraw"'));
  const { elements } = JSON.parse(documents.at(-1)!) as { elements: SceneElement[] };
  const adding = bridge.call("add_scenes", { elements });
  await dialog.getByRole("button", { name: "Allow" }).click();
  const added = await adding;
  expect(added.isError, JSON.stringify(added.content)).toBe(false);
  await page.keyboard.press("Escape");

  // Every id is the board's own now, and everything still points at what it did.
  const scene = await sceneElements(page);
  const [title, sea] = scene.filter((el) => el.type === "frame");
  expect([title!.name, sea!.name]).toEqual(["1. Home", "2. The sea"]);
  const inTitle = scene.filter((el) => el.frameId === title!.id);
  expect(inTitle.length).toBe(5);
  const piece = inTitle.find((el) => el.enter?.kind === "pieces")!;
  expect(inTitle.filter((el) => el.groupIds?.[0] === piece.groupIds![0]).length).toBe(3);
  const strokes = scene.filter((el) => el.frameId === sea!.id);
  expect(strokes.map((el) => el.pressures?.length)).toEqual([11, 5]);

  // On a beat of three pictures of thirty, a tenth of a second: the house's three pieces a
  // beat each, then the name and the flash — and nothing between two beats.
  const plan = () => page.evaluate(() => window.__drawEngine!.scenePlan());
  const [beat] = await plan();
  expect(beat!.drawMs % 100, `${beat!.drawMs} is a whole number of beats`).toBeCloseTo(0, 5);

  // And it goes on from there by the ids get_board gives: the wave is cut in, not drawn.
  const listed = answer(await bridge.call("get_board")).elements as {
    id: string;
    type: string;
    frame?: string;
    scene?: Record<string, unknown>;
  }[];
  expect(listed.find((el) => el.id === sea!.id)!.scene).toEqual({ pen: "right" });
  const drawn = (await plan())[1]!.drawMs;
  const changed = answer(
    await bridge.call("animate_elements", {
      edits: [
        ...listed
          .filter((el) => el.frame === sea!.id)
          .map(({ id }) => ({ id, enter: { kind: "cut" } })),
        { id: sea!.id, scene: { pen: "none" } },
      ],
    }),
  );
  expect(changed.skipped).toEqual([]);
  expect((await plan())[1]!.drawMs, "nothing is drawn there now").toBeLessThan(drawn / 3);
  expect(
    (await sceneElements(page)).filter((el) => el.type === "frame").map((el) => el.scene?.pen),
    "and no hand in any scene",
  ).toEqual([undefined, undefined]);
});

test("it adds beside what is there, joins it and moves it, and the person's selection is theirs", async ({
  page,
}) => {
  const relay = await aiRelay(page);
  await openApp(page);
  const dialog = await openDialog(page);
  await dialog.getByRole("button", { name: "Turn on" }).click();
  const bridge = relay.bridge(await codeIn(dialog));
  const first = bridge.call("add_elements", TWO_BOXES);
  await dialog.getByRole("button", { name: "Allow" }).click();
  expect((await first).isError).toBe(false);
  await page.keyboard.press("Escape");

  // What the AI reads off the board is what it then builds on.
  const board = answer(await bridge.call("get_board"));
  const listed = board.elements as {
    id: string;
    type: string;
    x: number;
    y: number;
    label?: string;
  }[];
  const browser = listed.find((el) => el.label === "Browser")!;
  const relayBox = listed.find((el) => el.label === "Relay")!;
  const held = await page.evaluate(() => window.__drawEngine!.getSelection().sort());

  // A new shape exactly where it says, joined to one that was already there, and a label
  // for nothing new: an arrow between the two old boxes' neighbour and the newcomer.
  const added = await bridge.call("add_elements", {
    exact: true,
    elements: [
      {
        type: "ellipse",
        id: "db",
        x: browser.x,
        y: browser.y + 300,
        width: 160,
        height: 80,
        label: { text: "Store" },
      },
      {
        type: "arrow",
        x: browser.x + 80,
        y: browser.y + 70,
        width: 0,
        height: 230,
        start: { id: browser.id },
        end: { id: "db" },
      },
      {
        type: "arrow",
        x: relayBox.x,
        y: relayBox.y + 70,
        width: -160,
        height: 230,
        start: { id: relayBox.id },
        end: { id: "db" },
      },
    ],
  });
  expect(added.isError, JSON.stringify(added.content)).toBe(false);
  const made = answer(added);
  const db = (made.ids as Record<string, string>).db!;
  expect(made.warnings).toBeUndefined();

  let scene = await sceneElements(page);
  const store = scene.find((el) => el.id === db)!;
  expect([store.x, store.y], "placed where it said, not centred anywhere").toEqual([
    browser.x,
    browser.y + 300,
  ]);
  const arrows = scene.filter((el) => el.type === "arrow" && el.endBinding === db);
  expect(arrows.map((el) => el.startBinding).sort()).toEqual([browser.id, relayBox.id].sort());
  // The selection was the person's before, and is the same after.
  expect(await page.evaluate(() => window.__drawEngine!.getSelection().sort())).toEqual(held);

  // Moved and recoloured by id, in one step: the label goes with its shape.
  const labelBefore = scene.find((el) => el.containerId === db)!;
  const edited = answer(
    await bridge.call("edit_elements", {
      edits: [
        { id: db, x: store.x + 400, style: { backgroundColor: "#b2f2bb" } },
        { id: relayBox.id, text: "Relay Worker" },
      ],
    }),
  );
  expect(edited).toMatchObject({ edited: [db, relayBox.id], skipped: [] });
  scene = await sceneElements(page);
  const moved = scene.find((el) => el.id === db)!;
  expect(moved.x).toBe(store.x + 400);
  expect(moved.backgroundColor).toBe("#b2f2bb");
  expect(scene.find((el) => el.containerId === db)!.x - labelBefore.x).toBeCloseTo(400, 1);
  expect(scene.find((el) => el.containerId === relayBox.id)!.text).toBe("Relay Worker");
  expect(await page.evaluate(() => window.__drawEngine!.getSelection().sort())).toEqual(held);

  // One Ctrl+Z takes both edits back; a second takes the whole exact batch.
  await page.getByRole("button", { name: /^Undo/ }).click();
  await expect
    .poll(async () => (await sceneElements(page)).find((el) => el.id === db)?.x)
    .toBe(store.x);
  expect((await sceneElements(page)).find((el) => el.containerId === relayBox.id)!.text).toBe(
    "Relay",
  );
  await page.getByRole("button", { name: /^Undo/ }).click();
  await expect.poll(async () => (await sceneElements(page)).some((el) => el.id === db)).toBe(false);
  bridge.stop();
});

test("it sketches freehand: strokes land with every point, and one undo takes the sketch back", async ({
  page,
}) => {
  const relay = await aiRelay(page);
  await openApp(page);
  const dialog = await openDialog(page);
  await dialog.getByRole("button", { name: "Turn on" }).click();
  const bridge = relay.bridge(await codeIn(dialog));

  // A circle and a wave, computed as the guide tells an AI to: two pen strokes.
  const circle = Array.from({ length: 33 }, (_, i) => {
    const turn = (i / 32) * Math.PI * 2;
    return [Math.round(60 - 60 * Math.cos(turn)), Math.round(60 * Math.sin(turn))];
  });
  const wave = Array.from({ length: 40 }, (_, i) => [i * 6, Math.round(Math.sin(i / 3) * 18)]);
  const drawing = bridge.call("add_elements", {
    elements: [
      { type: "freedraw", x: 0, y: 0, points: circle, strokeColor: "#1971c2" },
      { type: "freedraw", x: 160, y: 0, points: wave, strokeColor: "#e03131", strokeWidth: 4 },
    ],
  });
  await dialog.getByRole("button", { name: "Allow" }).click();
  const drawn = await drawing;
  expect(drawn.isError, JSON.stringify(drawn.content)).toBe(false);
  await page.keyboard.press("Escape");

  const strokes = (await sceneElements(page)).filter((element) => element.type === "freedraw");
  expect(strokes.map((stroke) => stroke.points?.length)).toEqual([circle.length, wave.length]);
  expect(strokes.map((stroke) => stroke.strokeColor)).toEqual(["#1971c2", "#e03131"]);
  // The engine sized each stroke by its points: nothing here told it a width.
  expect(strokes[1]!.width).toBeGreaterThan(200);

  await page.getByRole("button", { name: /^Undo/ }).click();
  await expect.poll(() => sceneElements(page)).toEqual([]);
  bridge.stop();
});

test("it resizes and turns what is there by id: the label stays in its shape, and one undo puts it back", async ({
  page,
}) => {
  const relay = await aiRelay(page);
  await openApp(page);
  const dialog = await openDialog(page);
  await dialog.getByRole("button", { name: "Turn on" }).click();
  const bridge = relay.bridge(await codeIn(dialog));
  const drawing = bridge.call("add_elements", { exact: true, ...TWO_BOXES });
  await dialog.getByRole("button", { name: "Allow" }).click();
  const drawn = await drawing;
  expect(drawn.isError, JSON.stringify(drawn.content)).toBe(false);
  await page.keyboard.press("Escape");
  const ids = answer(drawn).ids as Record<string, string>;
  const before = await sceneElements(page);
  const middle = (el: { x: number; y: number; width: number; height: number }): number[] => [
    el.x + el.width / 2,
    el.y + el.height / 2,
  ];

  const edited = answer(
    await bridge.call("edit_elements", {
      edits: [
        { id: ids.a, width: 300, height: 200 },
        { id: ids.b, angle: 90 },
      ],
    }),
  );
  expect(edited).toMatchObject({ edited: [ids.a, ids.b], skipped: [] });
  // What it is told back is what get_board would say: the size it gave, the turn in degrees.
  expect(edited.elements).toMatchObject([
    { id: ids.a, x: 0, y: 0, width: 300, height: 200 },
    { id: ids.b, angle: 90 },
  ]);

  const scene = await sceneElements(page);
  const sized = scene.find((el) => el.id === ids.a)!;
  expect([sized.x, sized.y, sized.width, sized.height]).toEqual([0, 0, 300, 200]);
  const label = scene.find((el) => el.containerId === ids.a)!;
  const [cx, cy] = middle(sized);
  expect(middle(label)[0]).toBeCloseTo(cx!, 1);
  expect(middle(label)[1]).toBeCloseTo(cy!, 1);
  const turned = scene.find((el) => el.id === ids.b)!;
  expect(turned.angle).toBeCloseTo(Math.PI / 2, 6);
  expect(scene.find((el) => el.containerId === ids.b)!.angle).toBeCloseTo(Math.PI / 2, 6);
  // The arrow between them still holds both, and reaches the side that moved.
  const arrow = scene.find((el) => el.type === "arrow")!;
  expect([arrow.startBinding, arrow.endBinding]).toEqual([ids.a, ids.b]);
  expect(arrow.x, "its tail left the right side of the box that grew").toBeGreaterThan(290);

  await page.getByRole("button", { name: /^Undo/ }).click();
  await expect
    .poll(async () => {
      const now = await sceneElements(page);
      const box = now.find((el) => el.id === ids.a)!;
      return [box.width, box.height, now.find((el) => el.id === ids.b)!.angle];
    })
    .toEqual([160, 70, 0]);
  expect((await sceneElements(page)).find((el) => el.type === "arrow")!.x).toBeCloseTo(
    before.find((el) => el.type === "arrow")!.x,
    1,
  );
  bridge.stop();
});

test("the AI has a cursor of its own, with its name on it, where it is working", async ({
  page,
}) => {
  const relay = await aiRelay(page);
  await openApp(page);
  const dialog = await openDialog(page);
  await dialog.getByRole("button", { name: "Turn on" }).click();
  const bridge = relay.bridge(await codeIn(dialog), "Spec Client/1.2");
  const cursor = page.locator(".cursor-tag", { hasText: "Spec Client (AI)" });
  await expect(cursor, "no cursor for an AI that has done nothing").toHaveCount(0);

  const drawing = bridge.call("add_elements", { exact: true, ...TWO_BOXES });
  await dialog.getByRole("button", { name: "Allow" }).click();
  expect((await drawing).isError).toBe(false);
  await page.keyboard.press("Escape");

  // At the first thing it placed: the box it was told to put at the origin.
  await expect(cursor).toBeVisible();
  const at = async (): Promise<{ x: number; y: number }> => {
    const box = (await cursor.locator("..").boundingBox())!;
    return { x: box.x, y: box.y };
  };
  const origin = await page.evaluate(() => {
    const camera = window.__drawEngine!.camera;
    const canvas = document.querySelector("canvas")!.getBoundingClientRect();
    return { x: canvas.x + camera.x, y: canvas.y + camera.y };
  });
  await expect.poll(async () => Math.abs((await at()).x - origin.x)).toBeLessThan(40);
  expect(Math.abs((await at()).y - origin.y)).toBeLessThan(40);

  // It goes where the AI works next: the box it moves four hundred to the right.
  const ids = answer(await drawing).ids as Record<string, string>;
  const before = await at();
  await bridge.call("edit_elements", { edits: [{ id: ids.b, x: 720, y: 0 }] });
  await expect.poll(async () => (await at()).x - before.x).toBeGreaterThan(300);

  // And leaves with it.
  await openDialog(page);
  await dialogOf(page).getByRole("button", { name: "Turn off" }).click();
  await expect(cursor).toHaveCount(0);
  bridge.stop();
});

test("a browser with an agent of its own is offered the board's tools, and only when asked", async ({
  page,
}) => {
  // A stand-in for WebMCP's `window.toolManager`, as its explainer has it: no browser
  // these specs run in ships one. Registered once by name, gone when its signal aborts.
  await page.addInitScript(() => {
    const tools = new Map<string, { execute(input: unknown): Promise<unknown> }>();
    Object.assign(window, {
      __webTools: tools,
      toolManager: {
        registerTool(
          tool: { name: string; execute(input: unknown): Promise<unknown> },
          options?: { signal?: AbortSignal },
        ) {
          if (tools.has(tool.name)) return Promise.reject(new Error("duplicate"));
          tools.set(tool.name, tool);
          options?.signal?.addEventListener("abort", () => tools.delete(tool.name));
          return Promise.resolve();
        },
      },
    });
  });
  const registered = (): Promise<string[]> =>
    page.evaluate(() => [
      ...(window as unknown as { __webTools: Map<string, unknown> }).__webTools.keys(),
    ]);

  await openApp(page);
  expect(await registered(), "nothing is offered before the person says so").toEqual([]);
  const dialog = await openDialog(page);
  const allow = dialog.getByRole("switch", { name: "Let this browser's own AI use the board" });
  await expect(allow).toHaveAttribute("aria-checked", "false");
  expect(await registered()).toEqual([]);

  await allow.click();
  await expect(allow).toHaveAttribute("aria-checked", "true");
  await expect
    .poll(registered)
    .toEqual([
      "read_guide",
      "get_board",
      "add_elements",
      "add_mermaid",
      "edit_elements",
      "add_scenes",
      "animate_elements",
      "screenshot",
      "delete_elements",
    ]);
  await page.keyboard.press("Escape");

  // The agent calls one, and the board is drawn on: the same tool the link runs.
  const said = await page.evaluate(async (elements) => {
    const tools = (
      window as unknown as {
        __webTools: Map<string, { execute(input: unknown): Promise<{ text: string }> }>;
      }
    ).__webTools;
    const guide = await tools.get("read_guide")!.execute({});
    const added = await tools.get("add_elements")!.execute({ exact: true, elements });
    return { guide: guide.text.slice(0, 40), added: added.text };
  }, TWO_BOXES.elements);
  expect(said.guide).toContain("Drawing on Hydrawn");
  expect(said.added).toContain('"ids"');
  expect((await sceneElements(page)).map((element) => element.type).sort()).toEqual([
    "arrow",
    "rectangle",
    "rectangle",
    "text",
    "text",
  ]);
  // No link was turned on for it: the call never left the browser.
  await expect(page.getByRole("status", { name: "AI link" })).toHaveCount(0);

  // The choice is kept across a reload, and taken back the moment it is switched off.
  await page.reload();
  await expect.poll(registered).toHaveLength(9);
  const again = await openDialog(page);
  await again.getByRole("switch", { name: "Let this browser's own AI use the board" }).click();
  await expect.poll(registered).toEqual([]);
});

test("a browser with no agent of its own is offered nothing of the kind", async ({ page }) => {
  await openApp(page);
  const dialog = await openDialog(page);
  await expect(dialog.getByRole("switch")).toHaveCount(0);
  await expect(dialog.getByText("This browser's own AI")).toHaveCount(0);
});

test("a stranger playing the link's frames back changes nothing", async ({ page }) => {
  const relay = await aiRelay(page);
  await openApp(page);
  const dialog = await openDialog(page);
  await dialog.getByRole("button", { name: "Turn on" }).click();
  const bridge = relay.bridge(await codeIn(dialog));
  const drawing = bridge.call("add_elements", TWO_BOXES);
  await dialog.getByRole("button", { name: "Allow" }).click();
  expect((await drawing).isError).toBe(false);
  const before = (await sceneElements(page)).length;

  expect(relay.replayAll()).toBeGreaterThan(3);
  // Long enough for a replayed call to have run, had the page read it.
  await page.waitForTimeout(400);
  expect(await sceneElements(page)).toHaveLength(before);

  // And the link is none the worse: the next real call still lands.
  expect((await bridge.call("add_elements", TWO_BOXES)).isError).toBe(false);
  expect(await sceneElements(page)).toHaveLength(before * 2);
  bridge.stop();
});

test("turning the link off closes the socket, and the AI is told nobody is there", async ({
  page,
}) => {
  const relay = await aiRelay(page);
  await openApp(page);
  const dialog = await openDialog(page);
  await dialog.getByRole("button", { name: "Turn on" }).click();
  const bridge = relay.bridge(await codeIn(dialog));
  const first = bridge.call("get_board");
  await dialog.getByRole("button", { name: "Allow" }).click();
  expect((await first).isError).toBe(false);

  await dialog.getByRole("button", { name: "Turn off" }).click();
  await expect(status(dialog)).toHaveText("Off");
  await expect.poll(() => relay.pageSockets().open).toBe(0);

  const after = await bridge.call("add_elements", TWO_BOXES);
  expect(after.isError).toBe(true);
  const said = after.content[0]?.type === "text" ? after.content[0].text : "";
  // What the AI is given to tell its person: where to turn it back on.
  expect(said).toContain("Connect your AI");
  expect(await sceneElements(page)).toEqual([]);
  bridge.stop();
});

test("a new code replaces the old one, and the old one reaches nothing", async ({ page }) => {
  const relay = await aiRelay(page);
  await openApp(page);
  const dialog = await openDialog(page);
  await dialog.getByRole("button", { name: "Turn on" }).click();
  const old = await codeIn(dialog);

  await dialog.getByRole("button", { name: "New code…" }).click();
  await dialog.getByRole("button", { name: "Make a new code" }).click();
  await expect.poll(() => codeIn(dialog)).not.toBe(old);
  // The link was on, and is on again — for the new code's channel.
  await expect(status(dialog)).toHaveText("Waiting for your AI…");

  const stale = relay.bridge(old);
  const refused = await stale.call("get_board");
  expect(refused.isError).toBe(true);
  await expect(status(dialog)).toHaveText("Waiting for your AI…");
  stale.stop();
});

test("the dialog fits a phone, and copies what it shows", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await openApp(page);
  const dialog = await openDialog(page);

  const card = await dialog.locator(".modal-card").boundingBox();
  expect(card?.height ?? 0).toBeLessThanOrEqual(640);
  expect(card?.width ?? 0).toBeLessThanOrEqual(360);

  // The download line is the site's own file, and Copy puts exactly it on the clipboard.
  const download = (await dialog.locator(".cmd code").first().textContent()) ?? "";
  expect(download).toMatch(/\/connect\/hydrawn-mcp\.mjs$/);
  await dialog.getByRole("button", { name: "Copy", exact: true }).first().click();
  await expect(dialog.getByRole("button", { name: "Copied!" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(download);

  // The code is in the line that pairs this computer, and in no client's settings.
  const pair = (await dialog.locator(".cmd code").nth(1).textContent()) ?? "";
  expect(pair).toMatch(/\.hydrawn-mcp\.mjs pair hydrawn1-[A-Za-z0-9_-]+$/);

  // Each client has its own text; a settings-file client gets a block that parses.
  await dialog.getByRole("button", { name: "Cursor" }).click();
  const block = (await dialog.locator(".cmd code").nth(2).textContent()) ?? "";
  expect(Object.keys(JSON.parse(block) as object)).toEqual(["mcpServers"]);
  expect(block).not.toContain("hydrawn1-");

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});
