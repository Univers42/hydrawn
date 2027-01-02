import { isDeepStrictEqual } from "node:util";
import type { Locator, Page } from "@playwright/test";
import { drawElementSchema } from "../../packages/contract/src/element.ts";
import { expect, test } from "../fixtures.ts";
import { sceneElements, type SceneElement } from "../board.ts";
import { aiRelay, type Bridge, type McpToolResult } from "./aiLink.ts";
import { openApp } from "./drawing.ts";

/**
 * A film put on a board by its owner's AI, one scene at a call: where each scene plays is
 * what the AI said, whatever order the calls came in, and the board's four ways of saying it
 * agree — `get_board`, the saved document, the Scenes list and the show.
 * `ci_scene_places.rs` holds the engine's rule; here it is the real bridge and the real page.
 */

/** A scene as `add_scenes` takes one: every field the guide asks for, and where it plays. */
const scene = (name: string, more: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: name,
  type: "frame",
  name,
  x: 0,
  y: 0,
  width: 320,
  height: 180,
  angle: 0,
  strokeColor: "#1e1e1e",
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
  updated: 1,
  isDeleted: false,
  ...more,
});

async function connected(page: Page): Promise<Bridge> {
  const relay = await aiRelay(page);
  await openApp(page);
  await page.getByRole("button", { name: "Open main menu" }).click();
  await page.getByRole("menuitem", { name: /^Connect your AI/ }).click();
  const dialog = page.getByRole("dialog", { name: "Connect your AI" });
  await dialog.getByRole("button", { name: "Turn on" }).click();
  const setup = dialog.locator(".cmd code").nth(1);
  await expect(setup).toContainText("hydrawn1-");
  const code = /hydrawn1-[A-Za-z0-9_-]+/.exec((await setup.textContent()) ?? "")![0];
  const bridge = relay.bridge(code);
  const first = bridge.call("get_board");
  await dialog.getByRole("button", { name: "Allow" }).click();
  expect((await first).isError).toBe(false);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  return bridge;
}

const said = (result: McpToolResult): string =>
  result.content.map((item) => (item.type === "text" ? item.text : "")).join("");

function answer(result: McpToolResult): Record<string, unknown> {
  expect(result.isError, said(result)).toBe(false);
  return JSON.parse(said(result).slice(said(result).indexOf("{"))) as Record<string, unknown>;
}

interface Listed {
  id: string;
  type: string;
  pathStep?: number;
  scene?: { place?: number; step?: number };
}

const listed = async (bridge: Bridge): Promise<Listed[]> =>
  (answer(await bridge.call("get_board")).elements as Listed[]).filter((el) => el.type === "frame");

const panel = (page: Page): Locator => page.getByRole("dialog", { name: "Board" });

/** The order of play as each of the four says it, by the scenes' names. */
async function orders(page: Page, bridge: Bridge): Promise<Record<string, string[]>> {
  const frames = (await sceneElements(page)).filter((el) => el.type === "frame");
  const nameOf = new Map(frames.map((frame) => [frame.id, String(frame.name)]));
  const board = await listed(bridge);
  board.sort((a, b) => (a.scene?.place ?? 0) - (b.scene?.place ?? 0));
  const steps = frames as (SceneElement & { pathStep?: number })[];
  steps.sort((a, b) => (a.pathStep ?? Infinity) - (b.pathStep ?? Infinity));
  const list = await panel(page).locator(".stop .name").allTextContents();
  return {
    board: board.map((frame) => nameOf.get(frame.id)!),
    places: board.map((frame) => String(frame.scene?.place)),
    document: steps.map((frame) => String(frame.name)),
    list: list.map((name) => name.trim()),
  };
}

async function expectOrder(page: Page, bridge: Bridge, names: string[]): Promise<void> {
  await expect
    .poll(() => orders(page, bridge))
    .toEqual({
      board: names,
      places: names.map((_, index) => String(index + 1)),
      document: names,
      list: names,
    });
}

/** What the show goes through, scene by scene, read off where the camera lands. */
async function shown(page: Page, count: number): Promise<string[]> {
  await panel(page).getByRole("button", { name: "Present", exact: true }).click();
  const names: string[] = [];
  for (let at = 1; at <= count; at += 1) {
    await expect(page.getByText(`${at} / ${count}`, { exact: true })).toBeVisible();
    names.push(
      await page.evaluate(() => {
        const engine = window.__drawEngine!;
        const middle = engine.screenToWorld(window.innerWidth / 2, window.innerHeight / 2);
        const frame = (JSON.parse(engine.exportJson()).elements as SceneElementLike[]).find(
          (el) =>
            el.type === "frame" &&
            middle.x > el.x &&
            middle.x < el.x + el.width &&
            middle.y > el.y &&
            middle.y < el.y + el.height,
        );
        return frame?.name ?? "nowhere";
      }),
    );
    await page.keyboard.press("ArrowRight");
  }
  await page.keyboard.press("Escape");
  return names;
}
type SceneElementLike = { type: string; name: string } & Record<
  "x" | "y" | "width" | "height",
  number
>;

const openScenes = async (page: Page): Promise<void> => {
  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  await expect(panel(page)).toBeVisible();
};

test("scenes added one call at a time, in any order, play where they say; one taken off and added again has its place back", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const bridge = await connected(page);
  // 5 shares no factor with 12: each step once, shuffled. Apart, so a camera is in one only.
  for (let turn = 0; turn < 12; turn += 1) {
    const at = ((turn * 5) % 12) + 1;
    answer(
      await bridge.call("add_scenes", {
        elements: [scene(`S${at}`, { pathStep: at })],
        at: { x: at * 800, y: 0 },
      }),
    );
  }
  await openScenes(page);
  const names = Array.from({ length: 12 }, (_, index) => `S${index + 1}`);
  await expectOrder(page, bridge, names);
  expect((await listed(bridge)).map((frame) => frame.pathStep).sort((a, b) => a! - b!)).toEqual(
    names.map((_, index) => index + 1),
  );

  const fifth = (await sceneElements(page)).find((el) => el.name === "S5")!;
  answer(await bridge.call("delete_elements", { ids: [fifth.id] }));
  answer(
    await bridge.call("add_scenes", {
      elements: [scene("again", { pathStep: 5 })],
      at: { x: 4000, y: 0 },
    }),
  );
  const mended = names.map((name) => (name === "S5" ? "again" : name));
  await expectOrder(page, bridge, mended);
  expect(await shown(page, 12)).toEqual(mended);

  // A place that is taken is the newcomer's, and one undo gives it back.
  answer(
    await bridge.call("add_scenes", {
      elements: [scene("between", { pathStep: 3 })],
      at: { x: 0, y: 900 },
    }),
  );
  await expectOrder(page, bridge, [...mended.slice(0, 2), "between", ...mended.slice(2)]);
  await page.evaluate(() => window.__drawEngine!.undo());
  await expectOrder(page, bridge, mended);
  bridge.stop();
});

test("a scene that is there is moved by its place, as the Scenes list moves it, and a wrong place is refused by name", async ({
  page,
}) => {
  const bridge = await connected(page);
  const made = answer(
    await bridge.call("add_scenes", {
      elements: ["A", "B", "C", "D"].map((name, index) => scene(name, { x: index * 800 })),
    }),
  ).added as Listed[];
  await openScenes(page);
  // Nobody has ordered this board, and its order can be read all the same.
  await expectOrder(page, bridge, ["A", "B", "C", "D"]);

  const id = (name: string): string => made["ABCD".indexOf(name)]!.id;
  const move = (...edits: [string, unknown][]) =>
    bridge.call("animate_elements", {
      edits: edits.map(([name, place]) => ({ id: id(name), scene: { place } })),
    });
  const moved = answer(await move(["D", 2]));
  expect((moved.elements as Listed[])[0]!.scene?.place).toBe(2);
  await expectOrder(page, bridge, ["A", "D", "B", "C"]);

  // The same move by the list's own button, from the same board, writes the same steps.
  const steps = async (): Promise<unknown[]> =>
    (await sceneElements(page)).map((el) => (el as { pathStep?: number }).pathStep);
  const byId = await steps();
  await page.evaluate(() => window.__drawEngine!.undo());
  await expectOrder(page, bridge, ["A", "B", "C", "D"]);
  await panel(page).getByRole("button", { name: "Move D earlier" }).click();
  await panel(page).getByRole("button", { name: "Move D earlier" }).click();
  expect(await steps()).toEqual(byId);

  // Several in one call, one undo.
  answer(await move(["C", 1], ["A", 4]));
  await expectOrder(page, bridge, ["C", "D", "B", "A"]);
  await page.evaluate(() => window.__drawEngine!.undo());
  await expectOrder(page, bridge, ["A", "D", "B", "C"]);

  for (const wrong of [0, -1, 5, 1.5, "first"]) {
    const refused = await move(["A", wrong]);
    expect(refused.isError, String(wrong)).toBe(true);
    expect(said(refused)).toMatch(/scene\.place must be a whole number from 1 to 4/);
  }
  await expectOrder(page, bridge, ["A", "D", "B", "C"]);
  bridge.stop();
});

/**
 * A value for every field of the contract, each one a scene is sent with by itself. The list
 * of fields is the schema's: one it gains has no value here, and the test says so. `other` is
 * a shape sent with the scene, for what names something.
 */
const SAMPLES: Record<keyof typeof drawElementSchema.shape, unknown> = {
  id: "it",
  type: "frame",
  film: "Launch",
  x: 40,
  y: 50,
  width: 400,
  height: 300,
  angle: 0.25,
  strokeColor: "#e03131",
  backgroundColor: "#a5d8ff",
  fillStyle: "hachure",
  strokeWidth: 4,
  strokeStyle: "dashed",
  roughness: 1,
  opacity: 80,
  roundness: 3,
  cornerRadius: 12,
  seed: 77,
  points: [
    [0, 0],
    [9, 9],
  ],
  pressures: [0.5, 1],
  simulatePressure: true,
  strokeOptions: { variability: "constant" },
  polygon: true,
  startBinding: "other",
  endBinding: "other",
  startFixedPoint: [0.5, 0.25],
  endFixedPoint: [0.5, 0.25],
  startBindMode: "inside",
  endBindMode: "inside",
  startArrowhead: "bar",
  endArrowhead: "bar",
  elbowed: true,
  fixedSegments: [{ start: [0, 0], end: [9, 0], index: 1 }],
  startIsSpecial: true,
  endIsSpecial: true,
  text: "What it shows.",
  originalText: "What it shows.",
  fontFamily: 2,
  lineHeight: 1.5,
  wrap: false,
  fontWeight: 700,
  letterSpacing: 0.1,
  squeeze: 0.9,
  fontSize: 28,
  textAlign: "right",
  verticalAlign: "bottom",
  autoResize: false,
  labelPosition: 0.25,
  containerId: "other",
  boundTextId: "other",
  groupIds: ["g"],
  groupId: "g",
  locked: true,
  underlay: true,
  frameId: "other",
  name: "A name",
  pathStep: 7,
  enter: { kind: "cut" },
  leave: { kind: "cut", stay: 800 },
  scene: { hold: 700, transition: "cut", step: 2, enter: "cut", note: "Said.", target: 4_000 },
  motion: [{ kind: "bob" }],
  joint: { x: 1, y: 2, to: "other" },
  acts: [{ at: 100, over: 300, dx: 30 }],
  actsEvery: 2_000,
  cut: { before: [[1, 2]] },
  dataUrl: "data:image/png;base64,iVBORw0KGgo=",
  drawPlan: "p1:AAAA",
  sound: "data:audio/webm;base64,AAAA",
  embedUrl: "https://example.com/",
  baseHeight: 90,
  created: 1_700_000_000_000,
  baseFontSize: 20,
  figure: { kind: "star", sides: 5, ratio: 0.5 },
  sizeScale: 0.5,
  version: 9,
  versionNonce: 9,
  updated: 9,
  isDeleted: true,
};
/** The board's own to give, and said to be: a new id, a new stamp, and where the call put it. */
const THE_BOARDS: readonly string[] = ["id", "version", "versionNonce", "updated", "x", "y"];
/** An id, or a group's: what it names has a new one. */
const NAMES: readonly string[] = [
  ...["startBinding", "endBinding", "containerId", "boundTextId", "frameId"],
  ...["groupIds", "groupId", "joint"],
];

test("every field a scene is sent with is kept, or refused by its name", async ({ page }) => {
  test.setTimeout(90_000);
  expect(
    Object.keys(drawElementSchema.shape).filter((field) => !Object.hasOwn(SAMPLES, field)),
    "a field the contract has and this test has no value for",
  ).toEqual([]);
  const bridge = await connected(page);
  const lost: string[] = [];
  for (const [field, value] of Object.entries(SAMPLES)) {
    const marked = field === "name" ? "A name" : `with ${field}`;
    const result = await bridge.call("add_scenes", {
      elements: [
        scene("it", { name: marked, [field]: value }),
        scene("other", { type: field === "boundTextId" ? "text" : "rectangle", text: "x" }),
      ],
    });
    if (result.isError) {
      if (!said(result).includes(field)) lost.push(`${field}: refused, and not by name`);
      continue;
    }
    if (THE_BOARDS.includes(field)) continue;
    const kept = (await sceneElements(page)).find((el) => el.name === marked) as
      Record<string, unknown> | undefined;
    // The old spelling of a group is folded into the list of them.
    const now = field === "groupId" ? kept?.groupIds : kept?.[field];
    const same = NAMES.includes(field)
      ? now !== undefined && now !== null
      : isDeepStrictEqual(now, value);
    if (!same) lost.push(`${field}: ${JSON.stringify(value)} became ${JSON.stringify(now)}`);
  }
  expect(lost).toEqual([]);

  // And of what a scene says, each part by itself.
  const timing = drawElementSchema.shape.scene.unwrap().shape;
  const parts: Record<keyof typeof timing, unknown> = {
    hold: 700,
    transition: "cut",
    instant: true,
    after: "other",
    step: 2,
    enter: "cut",
    note: "What is said.",
    target: 4_000,
    voice: { id: "t1", ms: 900 },
    rate: 25,
    paper: "#fff3bf",
    pen: "right",
  };
  expect(Object.keys(timing).filter((part) => !Object.hasOwn(parts, part))).toEqual([]);
  for (const [part, value] of Object.entries(parts)) {
    await page.evaluate(() => window.__drawEngine!.clear());
    const result = await bridge.call("add_scenes", {
      elements: [
        scene("it", { name: "it", scene: { [part]: value } }),
        scene("other", { name: "other" }),
      ],
    });
    if (result.isError) {
      if (!said(result).includes(part)) lost.push(`scene.${part}: refused, and not by name`);
      continue;
    }
    const frames = (await sceneElements(page)) as unknown as Record<string, unknown>[];
    const now = (frames.find((el) => el.name === "it")?.scene as Record<string, unknown>)?.[part];
    const other = frames.find((el) => el.name === "other")?.id;
    const want = part === "after" ? other : value;
    if (!isDeepStrictEqual(now, want)) {
      lost.push(`scene.${part}: ${JSON.stringify(want)} became ${JSON.stringify(now)}`);
    }
  }
  expect(lost).toEqual([]);
  bridge.stop();
});
