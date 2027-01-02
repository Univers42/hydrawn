import { expect, test } from "./fixtures.ts";
import { openBoard } from "./board.ts";
import { boardPanel, downloadFilm, played } from "./film.ts";
import { CLICK_GAPS, FILE_MICROPHONE, fakeMicrophoneArgs, tonesOfSound } from "./voice.ts";

/**
 * A first video, start to finish, by the buttons a person presses and nothing else: a
 * script pasted, a sentence said over each scene, something drawn in each, and a vertical
 * file with her voice in it — on a laptop and on a phone. Each step has a spec of its own;
 * this is that one leads to the next with nothing in the way.
 */

if (FILE_MICROPHONE) test.use({ launchOptions: { args: fakeMicrophoneArgs() } });

const SCRIPT = "Bonjour, voici ma carte. Elle montre le chemin de la maison.";

for (const { on, viewport, phone } of [
  { on: "a laptop", viewport: { width: 1440, height: 900 }, phone: false },
  { on: "a phone", viewport: { width: 390, height: 844 }, phone: true },
]) {
  test.describe(on, () => {
    test.use({ viewport, hasTouch: phone });

    test("a script becomes a vertical video with her voice and her drawings in it", async ({
      page,
    }) => {
      test.skip(!FILE_MICROPHONE, "only Chromium of the image records a voice");
      test.setTimeout(120_000);
      const panel = boardPanel(page);
      const step = (name: string) => panel.getByRole("button", { name: new RegExp(`${name}$`) });
      const openPanel = async () => {
        if (!(await panel.isVisible())) {
          await page.getByRole("button", { name: "Board panel", exact: true }).click();
        }
      };
      await openBoard(page, "first");
      await page.getByRole("button", { name: "Open main menu" }).click();
      await page.getByRole("menuitem", { name: "New presentation…" }).click();
      const dialog = page.getByRole("dialog", { name: "New presentation" });
      await dialog.getByRole("textbox").fill(SCRIPT);
      await dialog.getByText("Vertical", { exact: true }).click();
      await dialog.getByRole("button", { name: "Make the scenes" }).click();

      await step("Voice").first().click();
      for (const scene of [1, 2]) {
        const row = panel.getByRole("group", { name: `Voice of scene ${scene}`, exact: true });
        await row.getByRole("button", { name: "Record", exact: true }).click();
        const bar = page.getByRole("status", { name: /^Recording/ });
        // Long enough to hold a whole turn of the click track's four tones.
        await expect(bar).toHaveAccessibleName("Recording 0:03", { timeout: 15_000 });
        await bar.getByRole("button", { name: "Stop and keep" }).click();
        await expect(row.getByRole("button", { name: "Listen" })).toBeVisible();
      }

      for (const scene of [1, 2]) {
        await openPanel();
        await step("Pictures").first().click();
        await panel.getByRole("button", { name: new RegExp(`^Scene ${scene}:`) }).click();
        // The camera has flown there: the scene is in the middle of the window.
        await expect
          .poll(() =>
            page.evaluate(() => {
              const { camera, cameraTarget } = window.__drawEngine!;
              return (
                Math.abs(camera.x - cameraTarget.x) + Math.abs(camera.scale - cameraTarget.scale)
              );
            }),
          )
          .toBe(0);
        await page.waitForTimeout(700);
        if (phone) {
          await expect(panel, "it was over the scene she asked to see").toBeHidden();
          await page.getByRole("button", { name: /^Shapes \(/ }).click();
          await page.getByRole("menuitemradio", { name: "Rectangle" }).click();
        } else {
          await page.getByRole("button", { name: /^Rectangle/ }).click();
        }
        const [x, y] = [viewport.width / 2, viewport.height / 2];
        await page.mouse.move(x - 50, y - 80);
        await page.mouse.down();
        await page.mouse.move(x, y, { steps: 4 });
        await page.mouse.move(x + 50, y + 20, { steps: 4 });
        await page.mouse.up();
        // Let go of, it gives the panel back to the video.
        await page.keyboard.press("Escape");
      }
      const drawn = await page.evaluate(() => {
        const { elements } = JSON.parse(window.__drawEngine!.exportJson()) as {
          elements: { id: string; type: string; frameId?: string; isDeleted: boolean }[];
        };
        const live = elements.filter((element) => !element.isDeleted);
        const scenes = live.filter(({ type }) => type === "frame").map(({ id }) => id);
        return live
          .filter(({ type }) => type === "rectangle")
          .map(({ frameId }) => scenes.indexOf(frameId ?? ""));
      });
      expect(drawn, "a drawing in each scene").toEqual([0, 1]);

      await openPanel();
      await step("Download").first().click();
      await expect(panel.locator(".facts")).toHaveText(/^1080 × 1920, 0:\d\d, with your voice$/, {
        timeout: 20_000,
      });
      const { bytes } = await downloadFilm(page);
      const film = await played(page, bytes, "video/webm");
      expect([film.width, film.height]).toEqual([1080, 1920]);
      const sound = `data:video/webm;base64,${bytes.toString("base64")}`;
      const tones = await tonesOfSound(page, sound);
      const gaps = tones.slice(1).map((tone, at) => tone - tones[at]!);
      const own = gaps.filter((gap) => CLICK_GAPS.some((each) => Math.abs(gap - each) < 30));
      expect(own.length, `the click track, in both scenes: ${gaps}`).toBeGreaterThanOrEqual(6);
    });
  });
}
