import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  openBoard,
  rectangleElement,
  sceneElements,
  waitForCameraLanded,
  type SceneElement,
} from "./board.ts";

/**
 * The number fields of the panel, one of each group: a comma is as good as a point, the
 * arrow keys step, and what is no number is put back (`numberField.ts`). They were number
 * fields of the browser's, which drop a comma they were not told of: 12,5 was 125.
 */

const BOARD = [
  {
    ...rectangleElement("title", 0, 0),
    type: "text",
    text: "Wide open water",
    originalText: "Wide open water",
    fontSize: 40,
    fontFamily: 6,
    width: 300,
    height: 50,
  },
  { ...rectangleElement("arm", 0, 100), width: 60, height: 12, acts: [{ at: 0, turn: 10 }] },
  { ...rectangleElement("scene", 0, 200), type: "frame", width: 160, height: 90, name: "One" },
] as unknown as SceneElement[];

const panel = (page: Page) => page.getByRole("complementary", { name: "Style inspector" });

async function open(page: Page): Promise<void> {
  await openBoard(page, "number-fields", { scene: BOARD });
  await page.evaluate(() => window.__drawEngine!.zoomToFit());
  await waitForCameraLanded(page);
}

/** The element as it is stored, for the fields `SceneElement` does not name. */
const stored = async (page: Page, id: string) =>
  (await sceneElements(page)).find((element) => element.id === id) as unknown as {
    angle: number;
    fontSize: number;
    letterSpacing?: number;
    acts?: { turn: number }[];
    scene?: { hold: number };
  };

const FIELDS: readonly {
  name: string;
  on: string;
  kept: (page: Page) => Promise<number | undefined>;
  is: number;
}[] = [
  {
    name: "Angle, in degrees",
    on: "title",
    kept: async (page) => ((await stored(page, "title")).angle * 180) / Math.PI,
    is: 12.5,
  },
  {
    name: "Font size, as a number",
    on: "title",
    kept: async (page) => (await stored(page, "title")).fontSize,
    is: 12.5,
  },
  {
    name: "Letter spacing, in percent of the size",
    on: "title",
    kept: async (page) => (await stored(page, "title")).letterSpacing,
    is: 0.125,
  },
  {
    name: "Turn, in degrees",
    on: "arm",
    kept: async (page) => (await stored(page, "arm")).acts?.[0]?.turn,
    is: 12.5,
  },
  {
    name: "How long the finished scene stays, in seconds",
    on: "scene",
    kept: async (page) => (await stored(page, "scene")).scene?.hold,
    is: 12_500,
  },
];

for (const { name, on, kept, is } of FIELDS) {
  test(`${name}: 12,5 is twelve and a half, and a word is put back`, async ({ page }) => {
    await open(page);
    await page.evaluate((id) => window.__drawEngine!.select([id]), on);
    const field = panel(page).getByRole("spinbutton", { name, exact: true });
    // Typed key by key, as a person does: it is the browser that dropped the comma.
    await field.click();
    await field.press("ControlOrMeta+a");
    await field.pressSequentially("12,5");
    await field.press("Enter");
    expect(await kept(page)).toBeCloseTo(is, 6);
    await expect(field).toHaveValue("12.5");
    await field.click();
    await field.press("ControlOrMeta+a");
    await field.pressSequentially("wide");
    await field.press("Enter");
    await expect(field, "no number is none").toHaveValue("12.5");
    expect(await kept(page)).toBeCloseTo(is, 6);
    await field.click();
    await field.press("ArrowUp");
    const up = Number(await field.inputValue());
    expect(up, "an arrow steps it").toBeGreaterThan(12.5);
    await field.press("ArrowDown");
    await expect(field).toHaveValue("12.5");
    // Left by Tab and not by Enter: the browser itself moves the focus, and the value put
    // back in the field must not be the one the row then reads.
    await field.press("ControlOrMeta+a");
    await field.pressSequentially("7,5");
    await field.press("Tab");
    expect(await kept(page), "and a Tab out of it takes it").toBeCloseTo((is * 7.5) / 12.5, 6);
  });
}

test("what is typed before the field is put back to its value is left as typed", async ({
  page,
}) => {
  await open(page);
  await page.evaluate(() => window.__drawEngine!.select(["title"]));
  const field = panel(page).getByLabel("Angle, in degrees");
  const shows = await field.evaluate(async (node: HTMLInputElement) => {
    node.value = "12";
    node.dispatchEvent(new Event("change", { bubbles: true }));
    // The row has shown it by now, and the field has still to be put back.
    for (let i = 0; i < 20; i += 1) await Promise.resolve();
    node.value = "34";
    await new Promise((done) => setTimeout(done, 50));
    return node.value;
  });
  expect(shows).toBe("34");
});
