import type { Page } from "@playwright/test";
import { acceptInvite, invitation, sceneElements } from "../board.ts";
import { expect, test } from "../fixtures.ts";
import { draw, drawingReady, openApp, shareLive } from "./drawing.ts";
import { RemoteRelay } from "./remoteRelay.ts";

/**
 * A room on a drawing of thousands of shapes, over the relay as it is deployed: it drops a
 * publish over 65,536 bytes and says nothing (`packages/relay/src/relay.ts`). The list of
 * what a newcomer has rode their `join`, so on such a drawing the join itself was dropped:
 * nobody heard them come, and nobody wrote or announced the copy for them.
 */

const SHAPES = 3_000;
/** What the relay carries of one publish. */
const RELAY_PAYLOAD_BYTES = 65_536;

/** `SHAPES` rectangles, with ids and stamps as long as the ones the engine mints. */
async function loadMany(page: Page): Promise<void> {
  await page.evaluate((shapes) => {
    const elements = Array.from({ length: shapes }, (_, i) => ({
      id: `shape-${1_000_000_000 + i}`,
      type: "rectangle",
      x: (i % 60) * 60,
      y: Math.floor(i / 60) * 60,
      width: 50,
      height: 40,
      angle: 0,
      strokeColor: "#1e1e1e",
      backgroundColor: "transparent",
      fillStyle: "solid",
      strokeWidth: 2,
      strokeStyle: "solid",
      roughness: 0,
      opacity: 100,
      roundness: null,
      seed: 1_500_000_000 + i,
      version: 3,
      versionNonce: 1_200_000_000 + i,
      updated: 0,
      isDeleted: false,
    }));
    window.__drawEngine!.loadScene(
      JSON.stringify({ type: "osidraw", version: 1, source: "e2e", elements }),
    );
  }, SHAPES);
  await expect.poll(() => count(page)).toBe(SHAPES);
}

const count = async (page: Page): Promise<number> => (await sceneElements(page)).length;

/** What `from` has sent, by kind: the relay is told the kind, and nothing else it can read. */
const sent = (relay: RemoteRelay, from: string): string[] =>
  relay.published
    .filter((frame) => frame.from === from)
    .map((frame) => (JSON.parse(frame.text) as { event_type: string }).event_type);

const payloadBytes = (text: string): number =>
  Buffer.byteLength(JSON.stringify((JSON.parse(text) as { payload: unknown }).payload));

/**
 * From here on, each answer the store gives `page` about the drawing itself: its status, in
 * order. As the page's own `fetch` has it: Playwright's `response.status()` is 200 in WebKit
 * for a question the server answered 304.
 */
async function readsOf(page: Page, slug: string): Promise<number[]> {
  const reads: number[] = [];
  await page.exposeFunction("__readAnswered", (status: number) => void reads.push(status));
  await page.addInitScript((path) => {
    const ask = window.fetch;
    window.fetch = async (input, init) => {
      const answer = await ask(input, init);
      if ((init?.method ?? "GET") === "GET" && new URL(answer.url).pathname === path) {
        (window as unknown as { __readAnswered(status: number): void }).__readAnswered(
          answer.status,
        );
      }
      return answer;
    };
  }, `/store/v1/drawings/${slug}`);
  return reads;
}

async function openLink(page: Page, link: string): Promise<void> {
  await page.goto(link);
  await drawingReady(page);
  await expect(invitation(page)).toBeVisible();
  await acceptInvite(page, "Newcomer");
  await expect.poll(() => count(page), { timeout: 30_000 }).toBeGreaterThanOrEqual(SHAPES);
}

test("with a real relay and 3,000 elements, a join reaches the peer and runs its join listener", async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const relay = new RemoteRelay();
  await relay.join(page, "sharer");
  const { slug } = await openApp(page);
  await loadMany(page);
  const link = await shareLive(page);

  const theirs = await (await browser.newContext()).newPage();
  await relay.join(theirs, "newcomer");
  const reads = await readsOf(theirs, slug);
  await openLink(theirs, link);

  // `stored` is what the join listener ends with: the copy is written, go and read it.
  await expect
    .poll(() => sent(relay, "sharer"), { message: "the sharer never heard the join" })
    .toContain("stored");
  // The copy had not moved since the newcomer opened it: asked about, and not read again.
  await expect.poll(() => reads, { timeout: 15_000 }).toEqual([200, 304]);

  // Live, both ways.
  await draw(theirs, "Diamond", 80);
  await expect.poll(() => count(page)).toBe(SHAPES + 1);
  await draw(page, "Ellipse", 200);
  await expect.poll(() => count(theirs)).toBe(SHAPES + 2);

  // The newcomer's link goes, both draw, and it comes back: each gets what the other did.
  relay.cut("newcomer");
  await draw(page, "Diamond", 320);
  await draw(theirs, "Ellipse", 440);
  await expect.poll(() => count(theirs)).toBe(SHAPES + 3);
  const heard = sent(relay, "sharer").filter((kind) => kind === "stored").length;
  relay.mend("newcomer");
  await expect.poll(() => count(page), { timeout: 40_000 }).toBe(SHAPES + 4);
  await expect.poll(() => count(theirs), { timeout: 40_000 }).toBe(SHAPES + 4);
  expect(
    sent(relay, "sharer").filter((kind) => kind === "stored").length,
    "the sharer did not hear the newcomer come back",
  ).toBeGreaterThan(heard);
  // What was on its way as its link went is in no list they can ask for: once the newcomer's
  // own work is next in the copy, the room is told to read it.
  await expect
    .poll(() => sent(relay, "newcomer"), { timeout: 40_000, message: "the room was not told" })
    .toContain("stored");
  await expect.poll(() => count(page)).toBe(SHAPES + 4);

  const heaviest = Math.max(...relay.published.map((frame) => payloadBytes(frame.text)));
  expect(heaviest, "a frame the relay drops was sent").toBeLessThanOrEqual(RELAY_PAYLOAD_BYTES);
  await theirs.context().close();
});

test("everything selected and dragged on a large board sends nothing the relay drops", async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const relay = new RemoteRelay();
  await relay.join(page, "sharer");
  await openApp(page);
  await loadMany(page);
  const link = await shareLive(page);
  const theirs = await (await browser.newContext()).newPage();
  await relay.join(theirs, "newcomer");
  await openLink(theirs, link);

  const before = (await sceneElements(theirs))[0]!.x;
  await page.keyboard.press("ControlOrMeta+a");
  const box = (await page.locator("canvas").first().boundingBox())!;
  await page.mouse.move(box.x + 615, box.y + 400);
  await page.mouse.down();
  await page.mouse.move(box.x + 675, box.y + 460, { steps: 12 });
  await page.mouse.up();
  // The move itself is patches, and arrives whole.
  await expect
    .poll(async () => (await sceneElements(theirs)).filter(({ x }) => x < before + 10).length, {
      timeout: 60_000,
    })
    .toBe(0);

  const heaviest = Math.max(...relay.published.map((frame) => payloadBytes(frame.text)));
  expect(heaviest, "a frame the relay drops was sent").toBeLessThanOrEqual(RELAY_PAYLOAD_BYTES);
  await theirs.context().close();
});

test("a stroke no frame carries, saved while the link was down, reaches the room when it is back", async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  const relay = new RemoteRelay();
  await relay.join(page, "sharer");
  await openApp(page);
  await draw(page, "Ellipse", 80);
  const link = await shareLive(page);
  const theirs = await (await browser.newContext()).newPage();
  await relay.join(theirs, "newcomer");
  await theirs.goto(link);
  await drawingReady(theirs);
  await acceptInvite(theirs, "Newcomer");
  await draw(theirs, "Diamond", 200);
  await expect.poll(() => count(page)).toBe(2);

  relay.cut("sharer");
  await page.evaluate(() => {
    const scene = JSON.parse(window.__drawEngine!.exportJson()) as {
      elements: Record<string, unknown>[];
    };
    const points = Array.from({ length: 6_000 }, (_, i) => [i / 20, 40 * Math.sin(i / 90)]);
    scene.elements.push({
      ...scene.elements[0],
      id: "long-stroke",
      type: "freedraw",
      x: 200,
      y: 400,
      width: 300,
      height: 80,
      points,
      index: undefined,
    });
    window.__drawEngine!.loadScene(JSON.stringify(scene));
  });
  await expect.poll(() => count(page)).toBe(3);
  const stroke = (await sceneElements(page)).find(({ id }) => id === "long-stroke");
  expect(JSON.stringify(stroke).length, "a frame carries it").toBeGreaterThan(RELAY_PAYLOAD_BYTES);
  // Saved before the link is back: nothing is left for a later save to tell the room of.
  const copy = page.getByLabel("Shared copy", { exact: true });
  await expect(copy).toHaveText("Shared copy: unsaved changes");
  await expect(copy).toHaveText("Shared copy saved", { timeout: 40_000 });
  expect(await count(theirs)).toBe(2);

  relay.mend("sharer");
  await expect
    .poll(() => count(theirs), { timeout: 40_000, message: "the room was not told" })
    .toBe(3);
  await theirs.context().close();
});
