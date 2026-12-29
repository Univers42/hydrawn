import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";

/**
 * `/bench`: what this browser can record and export, and how fast this device draws
 * (`docs/reference/bench.md`). The page is for a person's own phone or tablet, where no
 * test of ours runs; this holds that it opens, asks the browser, measures, and fits a
 * phone. The numbers it prints are the device's and are not held here.
 */

const rows = (page: Page) => page.getByRole("row");
/** The row of the table with exactly this name. */
const row = (page: Page, name: string) =>
  rows(page).filter({ has: page.getByRole("rowheader", { name, exact: true }) });

test("the page says what this browser can do, and prints a measurement of each kind", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.goto("/bench");
  await expect(page.getByRole("heading", { name: "What this device can do" })).toBeVisible();
  // Asked of the browser, not guessed: the test browser encodes VP9 (the export relies on
  // it) and, on Linux, has no H.264 encoder.
  await expect(row(page, "Video for WebM (VP9)")).toContainText("yes");
  await expect(row(page, "Sound for WebM (Opus)")).toContainText(/yes|no/);
  await expect(row(page, "Screen")).toContainText("1280 × 800, ×1");
  await expect(rows(page)).toHaveCount(16);

  await page.getByRole("button", { name: "Measure this device" }).click();
  await expect(page.getByRole("button", { name: "Measuring…" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Measure again" })).toBeVisible({
    timeout: 150_000,
  });
  await expect(page.getByRole("alert")).toHaveCount(0);
  const results = page.getByRole("definition");
  const said = (await results.allTextContents()).join("\n");
  console.log(said.replace(/^/gm, "  "));
  expect(said).toMatch(/[\d.]+ frames a second; the longest wait for a frame [\d.]+ ms/);
  expect(said).toMatch(/13\.7 MB of pictures ready in [\d.]+ s, [\d.]+ ms each/);
  expect(said).toMatch(/made in \d+ steps over [\d.]+ ms, the longest [\d.]+ ms; \d+ kB/);
  expect(said, "no picture was an empty box while the six scenes played").toContain(
    "pictures shown as an empty box: 0",
  );
  expect(said).toMatch(/a minute of video would take about [\d.]+ s to export here/);
  await expect(page.getByRole("term")).toHaveText([
    "5,000 shapes on screen, moved and zoomed",
    "84 pictures made ready",
    "The gallery's small picture",
    "Six scenes of pictures played",
    "Three seconds of video exported",
  ]);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("the page fits the screen: nothing to scroll sideways, and a button a thumb can press", async ({
    page,
  }) => {
    await page.goto("/bench");
    const button = page.getByRole("button", { name: "Measure this device" });
    await expect(button).toBeEnabled({ timeout: 30_000 });
    const size = await button.boundingBox();
    expect(size!.height).toBeGreaterThanOrEqual(44);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, "the page is wider than the phone").toBeLessThanOrEqual(0);
    // A row's name is over its answer, not squeezed beside it.
    const browser = row(page, "Browser");
    const name = await browser.getByRole("rowheader").boundingBox();
    const value = await browser.getByRole("cell").boundingBox();
    expect(value!.y).toBeGreaterThanOrEqual(name!.y + name!.height - 1);
  });
});
