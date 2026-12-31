import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { openBoard, rectangleElement, type SceneElement } from "./board.ts";

/**
 * Faint words and the two purple rings (`docs/reference/theme.md` › "What can be read").
 * Purple says "this is the chosen one" and nothing else; where the keys are is a ring in
 * the text's colour. The ratios of the tokens are `board/contrast.test.ts`'s.
 */
const inspector = (page: Page) => page.getByRole("complementary", { name: "Style inspector" });
const canvas = (page: Page) => page.getByRole("application");

const red = (): SceneElement =>
  ({
    ...rectangleElement("box", 500, 300),
    width: 160,
    height: 120,
    strokeColor: "#e03131",
  }) as SceneElement;

const LIGHT = { ink: "rgb(30, 30, 30)", accent: "rgb(105, 101, 219)", text: "rgb(87, 83, 208)" };
const DARK = {
  ink: "rgb(232, 234, 237)",
  accent: "rgb(132, 140, 233)",
  text: "rgb(168, 165, 255)",
};

const look = (at: Locator) =>
  at.evaluate((node) => {
    const { color, borderTopColor, boxShadow, outlineColor, outlineWidth, outlineOffset } =
      getComputedStyle(node);
    return { color, borderTopColor, boxShadow, outlineColor, outlineWidth, outlineOffset };
  });

/** Her keys are the keyboard's, so that a browser shows where they are. */
async function reach(page: Page, target: Locator): Promise<void> {
  await page.keyboard.press("Tab");
  await target.focus();
  await expect(target).toBeFocused();
}

async function open(page: Page): Promise<void> {
  await openBoard(page, "contrast", { scene: [red()] });
  await page.evaluate(() => window.__drawEngine!.select(["box"]));
  await expect(inspector(page)).toBeVisible();
}

for (const [theme, seen] of [
  ["light", LIGHT],
  ["dark", DARK],
] as const) {
  test.describe(`in the ${theme} theme`, () => {
    test.beforeEach(({ page }) =>
      page.addInitScript((mode) => localStorage.setItem("drawnosaurus:theme", mode), theme),
    );

    test("on the chosen colour, where she is and what is chosen are two rings", async ({
      page,
    }) => {
      await open(page);
      // Dark, the quick picks are others: one of them is made the chosen one.
      const dot = inspector(page).locator(".picks .dot").nth(1);
      await dot.click();
      await expect(dot).toHaveAttribute("aria-pressed", "true");
      await reach(page, dot);
      const ring = await look(dot);
      expect(ring.boxShadow, "chosen").toContain(seen.accent);
      expect(ring.outlineColor, "the keys").toBe(seen.ink);
      expect(ring.outlineWidth).toBe("2px");
      expect(parseFloat(ring.outlineOffset), "outside the purple").toBeGreaterThanOrEqual(3);
    });

    test("a chosen word is darker than its purple, and has an edge", async ({ page }) => {
      await open(page);
      const medium = inspector(page).getByRole("button", { name: "M", exact: true });
      await medium.click();
      await page.mouse.move(5, 5);
      await expect.poll(async () => (await look(medium)).color).toBe(seen.text);
      expect((await look(medium)).borderTopColor).toBe(seen.accent);
    });
  });
}

test("a ring is two pixels away from a choice, in the colour of the words", async ({ page }) => {
  await open(page);
  const width = inspector(page).getByRole("button", { name: "L", exact: true });
  await reach(page, width);
  expect(await look(width)).toMatchObject({
    outlineColor: LIGHT.ink,
    outlineWidth: "2px",
    outlineOffset: "2px",
  });
});

test("the board shows that it has the keys to whoever came by Tab, and to nobody else", async ({
  page,
}) => {
  await open(page);
  const ring = () =>
    canvas(page).evaluate((node) => {
      const after = getComputedStyle(node, "::after");
      return after.content === "none" ? null : `${after.borderTopWidth} ${after.borderTopColor}`;
    });
  // With a shape selected, Tab is the board's own: it changes the shape.
  await page.evaluate(() => window.__drawEngine!.select([]));
  await expect(canvas(page)).toBeFocused();
  expect(await ring(), "the page opened with them there").toBeNull();
  await page.keyboard.press("Tab");
  await expect(canvas(page)).not.toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(canvas(page)).toBeFocused();
  expect(await ring()).toBe(`2px ${LIGHT.ink}`);
  // A press is made with a hand that knows where it is.
  await page.mouse.click(1000, 700);
  await expect(canvas(page)).toBeFocused();
  expect(await ring(), "gone with the mouse").toBeNull();
  // And the keys brought home by a press are not brought by Tab.
  await page.evaluate(() => window.__drawEngine!.select(["box"]));
  await inspector(page).getByRole("slider", { name: "Opacity" }).click();
  await expect(canvas(page)).toBeFocused();
  expect(await ring(), "nor after a slider").toBeNull();
});

test("a colour is called by its name, and the hex is still its tip", async ({ page }) => {
  await open(page);
  const stroke = inspector(page).getByRole("button", { name: "Red, shade 5", exact: true });
  await expect(stroke).toHaveAttribute("title", "#e03131");
  await expect(stroke).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("s");
  const picker = page.getByRole("dialog", { name: "Stroke colour picker" });
  for (const shade of [1, 2, 3, 4, 5]) {
    await expect(
      picker.getByRole("button", { name: `Red, shade ${shade}`, exact: true }),
    ).toHaveCount(1);
  }
});

test("a page in high contrast keeps the colours of the swatches, and says which is chosen", async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: "active" });
  await open(page);
  const dots = inspector(page).locator(".picks .dot");
  const seen = await dots.evaluateAll((all) =>
    all.slice(0, 5).map((node) => {
      const style = getComputedStyle(node);
      return { fill: style.backgroundColor, ring: style.outlineStyle };
    }),
  );
  expect(new Set(seen.map((each) => each.fill)).size, "five colours").toBe(5);
  expect(seen.map((each) => each.ring)).toEqual(["none", "solid", "none", "none", "none"]);
});

test("a host's own accent is every purple there is", async ({ page }) => {
  await open(page);
  await page.evaluate(() =>
    document.documentElement.style.setProperty("--hydrawn-accent", "rgb(0, 90, 60)"),
  );
  const share = page.getByRole("button", { name: /^Share/ }).first();
  await expect(share).toHaveCSS("background-color", "rgb(0, 90, 60)");
  const chosen = inspector(page).getByRole("button", { name: "M", exact: true });
  await expect(chosen).toHaveCSS("color", "rgb(0, 90, 60)");
  await expect(chosen).toHaveCSS("border-top-color", "rgb(0, 90, 60)");
});
