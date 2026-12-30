import type { Browser } from "@playwright/test";
import { expect, test } from "../fixtures.ts";
import { acceptInvite, invitation, relay } from "../board.ts";
import {
  FILE_MICROPHONE,
  fakeMicrophone,
  fakeMicrophoneArgs,
  leastTakeMs,
  sceneSound,
  sceneVoices,
} from "../voice.ts";
import { drawingReady, openApp } from "./drawing.ts";

/**
 * A narrated drawing, shared: the public build, where a shared drawing's online copy
 * holds 10 MB in all and the relay 65,536 bytes a frame.
 *
 * The roadmap's proof: a narrated board of 36 scenes shares without a 413 and its online
 * copy is under 2 MB — which it is because a voice is recorded at 32 kbit/s and stored
 * once, as its bytes, beside the scene and not inside it. And whoever opens the link has
 * the voices, each the sharer's own.
 *
 * Nothing is stubbed but the relay (`relay`, capped as the real ones are): the store is
 * the app's own handlers behind the dev server (`packages/store` › `devMiddleware`).
 */

if (FILE_MICROPHONE) test.use({ launchOptions: { args: fakeMicrophoneArgs() } });

const SCENES = 36;
/** A sentence a scene takes about six seconds to say. */
const TAKE_SECONDS = 6;

const voices = sceneVoices;
const soundOf = sceneSound;

async function openLink(browser: Browser, link: string, live: ReturnType<typeof relay>) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const thrown: string[] = [];
  page.on("pageerror", (error) => thrown.push(error.message));
  await page.routeWebSocket(/\/ws$/, live.join);
  await page.goto(link);
  await drawingReady(page);
  await expect(invitation(page), "the newcomer was not invited").toBeVisible();
  await acceptInvite(page, "Newcomer");
  return { page, context, thrown };
}

test("a narrated drawing of 36 scenes is shared whole: no 413, under 2 MB, and the newcomer has every voice", async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  if (!FILE_MICROPHONE) await fakeMicrophone(page);
  const live = relay({ payloadCap: 64 * 1024 });
  await page.routeWebSocket(/\/ws$/, live.join);
  await openApp(page);

  const frames = await page.evaluate(
    (count) =>
      (
        window.__drawEngine as unknown as {
          addScenes(shape: string, script: { note: string; words: number }[]): string[];
        }
      ).addScenes(
        "landscape",
        Array.from({ length: count }, (_, at) => ({ note: `Scène ${at + 1}.`, words: 2 })),
      ),
    SCENES,
  );
  expect(frames).toHaveLength(SCENES);

  // One take recorded as a person records it: six seconds, from the scene's row.
  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  await page
    .getByRole("navigation", { name: "The steps of a video" })
    .getByRole("button", { name: "Voice" })
    .click();
  const row = page
    .getByRole("dialog", { name: "Board" })
    .getByRole("group", { name: "Voice of scene 1", exact: true });
  await row.getByRole("button", { name: "Record" }).click();
  const prompter = page.getByRole("status", { name: /^Recording/ });
  await expect(prompter.getByText(`Recording 0:0${TAKE_SECONDS}`)).toBeVisible({ timeout: 30_000 });
  await prompter.getByRole("button", { name: "Stop and keep" }).click();
  await expect(row.getByRole("button", { name: "Record again" })).toBeVisible({ timeout: 15_000 });
  const [recorded] = await voices(page);
  expect(recorded!.ms).toBeGreaterThan(leastTakeMs(TAKE_SECONDS));

  // The other thirty-five: a take of that very weight each, and each its own bytes — the
  // recorded one with three bytes of its own at the end — so none is stored as a copy of
  // another. They are never decoded here; what is measured is what they weigh.
  await page.evaluate(
    ({ ids, first }) => {
      const engine = window.__drawEngine as unknown as {
        sceneSound(id: string): string | null;
        sceneVoices(): { id: string; ms: number; env?: string }[];
        setSceneVoice(id: string, sound: string, voice: object): boolean;
      };
      const sound = engine.sceneSound(first)!;
      const [head, body] = sound.split(",") as [string, string];
      const bytes = atob(body);
      const voice = engine.sceneVoices()[0]!;
      ids.forEach((id, at) => {
        const own = bytes + String.fromCharCode(at & 0xff, 0x5a, 0xa5);
        engine.setSceneVoice(id, `${head},${btoa(own)}`, {
          id: `take-${at}`,
          ms: voice.ms,
          env: voice.env,
        });
      });
    },
    { ids: frames.slice(1), first: frames[0]! },
  );
  const mine = await voices(page);
  expect(mine.filter((voice) => voice.hasSound)).toHaveLength(SCENES);
  // What the panel says they weigh.
  await expect(
    page.getByRole("dialog", { name: "Board" }).getByText(/^36 of 36 scenes have a voice, /),
  ).toBeVisible();
  await expect(
    page
      .getByRole("dialog", { name: "Board" })
      .getByText(/^A shared drawing holds 10\.0 MB in all/),
  ).toBeVisible();

  // Everything sent to the store from here on, and what it answered.
  const sent: { method: string; path: string; bytes: number; status: number }[] = [];
  page.on("response", (response) => {
    const request = response.request();
    const { pathname } = new URL(request.url());
    if (!pathname.startsWith("/store/v1/")) return;
    sent.push({
      method: request.method(),
      path: pathname,
      bytes: request.postDataBuffer()?.byteLength ?? 0,
      status: response.status(),
    });
  });

  await page.getByRole("button", { name: "Share & collaborate" }).click();
  await page.getByRole("button", { name: "Share live" }).click();
  const link = await page.getByLabel("Share link").inputValue();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await expect(page.getByLabel("Shared copy")).toHaveText("Shared copy saved", { timeout: 60_000 });

  expect(
    sent.filter((request) => request.status >= 400 && request.status !== 404),
    "the store refused something",
  ).toEqual([]);
  const writes = sent.filter((request) => request.method !== "GET");
  const sounds = writes.filter((request) => request.path.includes("/pictures/"));
  expect(sounds, "each voice is stored once").toHaveLength(SCENES);
  const copyBytes = writes.reduce((sum, request) => sum + request.bytes, 0);
  expect(copyBytes, "the online copy of a narrated film").toBeLessThan(2 * 1024 * 1024);
  // And the scene itself is small: the voices are beside it, not in it.
  const scene = writes.filter((request) => !request.path.includes("/pictures/"));
  expect(Math.max(...scene.map((request) => request.bytes))).toBeLessThan(64 * 1024);

  // A scene renamed after the share: saved without a voice being sent again.
  const before = sent.length;
  await page.evaluate(
    (id) =>
      (
        window.__drawEngine as unknown as { renameFrame(id: string, name: string): void }
      ).renameFrame(id, "Renamed"),
    frames[4]!,
  );

  // Someone opens the link: the sharer's copy is written with the rename, and they read it.
  const other = await openLink(browser, link, live);
  await expect
    .poll(async () => (await voices(other.page)).filter((voice) => voice.hasSound).length, {
      timeout: 60_000,
      message: "the newcomer does not have every voice",
    })
    .toBe(SCENES);
  for (const frameId of [frames[0]!, frames[17]!, frames[35]!]) {
    expect(await soundOf(other.page, frameId), `the voice of ${frameId}`).toBe(
      await soundOf(page, frameId),
    );
  }
  expect(
    sent
      .slice(before)
      .filter((request) => request.method !== "GET" && request.path.includes("/pictures/")),
    "a rename sent a voice again",
  ).toEqual([]);
  expect(Math.max(...live.frames.map((frame) => frame.length))).toBeLessThan(64 * 1024);
  expect(other.thrown, "the newcomer's page threw").toEqual([]);
  await other.context.close();
});

test("a drawing too large to share says so in her words, makes no link, and is not said to be saved online", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.routeWebSocket(/\/ws$/, relay({ payloadCap: 64 * 1024 }).join);
  await openApp(page);
  // Five voices of 2.6 MB: a shared drawing holds 10.
  await page.evaluate(() => {
    const engine = window.__drawEngine as unknown as {
      addScenes(shape: string, script: { note: string; words: number }[]): string[];
      setSceneVoice(id: string, sound: string, voice: object): boolean;
    };
    const ids = engine.addScenes(
      "landscape",
      Array.from({ length: 5 }, (_, at) => ({ note: `Scène ${at + 1}.`, words: 2 })),
    );
    ids.forEach((id, at) => {
      const bytes = new Uint8Array(2_600_000).map((_, i) => (i * 31 + at * 7 + (i >> 8)) & 0xff);
      let text = "";
      for (let i = 0; i < bytes.length; i += 8192) {
        text += String.fromCharCode(...bytes.subarray(i, i + 8192));
      }
      engine.setSceneVoice(id, `data:audio/webm;base64,${btoa(text)}`, { id: `t${at}`, ms: 4000 });
    });
  });
  // What the header ever said of an online copy, from before the first press.
  await page.evaluate(() => {
    const said = new Set<string>();
    Object.assign(window, { __said: said });
    const look = (): void => {
      const line = document.querySelector('[aria-label="Shared copy"]')?.textContent?.trim();
      if (line) said.add(line);
    };
    new MutationObserver(look).observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  });
  await page.getByRole("button", { name: "Share & collaborate" }).click();
  const dialog = page.getByRole("dialog", { name: "Live collaboration" });
  await dialog.getByRole("button", { name: "Share live" }).click();
  await expect(dialog.getByRole("alert")).toContainText(
    "This drawing is over the 10 MB a shared drawing holds, so it was not shared.",
    { timeout: 60_000 },
  );
  await expect(dialog.getByRole("alert")).toContainText("Its voices come to");
  await expect(page.getByLabel("Share link")).toHaveCount(0);
  expect(page.url()).not.toContain("#room=");
  await dialog.getByRole("button", { name: "Close dialog" }).click();
  await page.waitForTimeout(1500);
  await expect(page.getByLabel("Shared copy"), "nothing of it is online").toHaveCount(0);
  const said = await page.evaluate(() => [
    ...(window as unknown as { __said: Set<string> }).__said,
  ]);
  expect(said, "what the header said meanwhile").not.toContain("Shared copy saved");

  // With what is too much taken away it is shared, by the same button.
  await page.evaluate(() => {
    const engine = window.__drawEngine as unknown as {
      sceneVoices(): { frameId: string }[];
      clearSceneVoice(id: string): boolean;
    };
    for (const { frameId } of engine.sceneVoices().slice(1)) engine.clearSceneVoice(frameId);
  });
  await page.getByRole("button", { name: "Share & collaborate" }).click();
  await dialog.getByRole("button", { name: "Share live" }).click();
  await expect(page.getByLabel("Share link")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByLabel("Shared copy")).toHaveText("Shared copy saved", { timeout: 60_000 });
});
