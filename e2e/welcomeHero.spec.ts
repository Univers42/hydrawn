import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { openBoard } from "./board.ts";

/**
 * The welcome as Hydrawn sets it: its name and a line about it in the chrome's own type, the
 * ways to start as rows under them, and the door to the templates at the bottom. When it is
 * there, and that it takes no clicks, is `welcome.spec.ts`; where the button stands in a low
 * window is `templates.spec.ts`. This is about what is read, by whom, and where it lies.
 *
 * It lies over nothing: not the header, not the bars, not a phone's dock or the chip with
 * her name, and no piece of it is cut by the screen. A piece the board has no room for is
 * not there at all.
 */

interface Laid {
  /** Whole on the screen, by their words. */
  shown: string[];
  /** Cut by the screen or lying over something, each as a sentence. */
  faults: string[];
}

/**
 * Every piece of the welcome, as the browser paints it: an `IntersectionObserver` says how
 * much of each is on the screen, clipped as its ancestors clip it. All of it read in one go.
 */
async function laidOut(page: Page): Promise<Laid> {
  return page.evaluate(async () => {
    // The chrome learns its size from an observer, and is drawn anew in the frame after.
    for (let frame = 0; frame < 3; frame += 1) await new Promise(requestAnimationFrame);
    const words = (one: Element) =>
      (one.getAttribute("aria-label") ?? one.textContent ?? "").replace(/\s+/g, " ").trim();
    const pieces = [
      ...document.querySelectorAll(
        ".welcome .wordmark, .welcome .tagline, .welcome .tips li, .welcome .hint",
      ),
      ...[...document.querySelectorAll("button")].filter(
        (one) => one.textContent === "Start from a template",
      ),
    ];
    const chrome = [
      ...document.querySelectorAll(
        '[data-viewport-ui], .draw-header .left-group, .draw-header .right-group, .collab-profile, [aria-label="Hydrawn on GitHub"]',
      ),
    ].filter((one) => one.getBoundingClientRect().width > 0);

    const onScreen = await new Promise<Map<Element, number>>((resolve) => {
      const seen = new Map<Element, number>();
      const watcher = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) seen.set(entry.target, entry.intersectionRatio);
          if (seen.size < pieces.length) return;
          watcher.disconnect();
          resolve(seen);
        },
        { threshold: [0, 1] },
      );
      for (const piece of pieces) watcher.observe(piece);
    });

    const shown: Element[] = [];
    const faults: string[] = [];
    for (const piece of pieces) {
      const share = onScreen.get(piece) ?? 0;
      if (share === 0 || piece.getBoundingClientRect().width === 0) continue;
      if (share < 0.99) faults.push(`cut: ${words(piece)}`);
      else shown.push(piece);
    }
    for (const piece of shown) {
      const at = piece.getBoundingClientRect();
      for (const other of [...chrome, ...shown]) {
        if (other === piece || other.contains(piece) || piece.contains(other)) continue;
        const { left, right, top, bottom } = other.getBoundingClientRect();
        if (at.left < right && at.right > left && at.top < bottom && at.bottom > top)
          faults.push(`${words(piece)} over ${words(other).slice(0, 40)}`);
      }
    }
    return { shown: shown.map(words), faults };
  });
}

test("is set in the chrome's own type, and a key in it is drawn as a key", async ({ page }) => {
  await openBoard(page, "hero");
  const welcome = page.getByTestId("welcome");
  await expect(welcome).toBeVisible();

  const face = await welcome
    .locator(".wordmark")
    .evaluate((name) => getComputedStyle(name).fontFamily);
  expect(face, "the name is hand-written").not.toMatch(/Excalifont|Comic|cursive/i);
  await expect(welcome.locator(".tagline")).toHaveText("A hand-drawn style whiteboard");

  // The key that zooms with the wheel, as this machine prints it, and alone on its cap.
  const key = welcome.locator(".tips li kbd");
  await expect(key).toHaveCount(1);
  await expect(key).toHaveText(/^(Ctrl|⌘)$/);
  await expect(key).toBeVisible();

  const { shown, faults } = await laidOut(page);
  expect(faults).toEqual([]);
  // A mouse is told of a mouse.
  expect(shown).toContain("Double-click anywhere to write");
  expect(shown.join("\n")).not.toMatch(/tap|finger|pinch/i);
});

// The welcome was once written in the face the board's own words are drawn in, and that is
// what fetched it. Typeset, it has to ask: or the first words of a new board are laid out in
// a fallback, and a shape that grew round them keeps the growth (`fonts.ts`).
test("the face a new board's first words are written in is there before they are", async ({
  page,
}) => {
  await openBoard(page, "hero");
  await expect(page.getByTestId("welcome")).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.fonts.check("20px Excalifont")), {
      message: "nothing has been written yet",
    })
    .toBe(true);
});

for (const [width, height, rows, door] of [
  [390, 844, true, true],
  [320, 640, true, true],
  [375, 553, true, false],
  [844, 390, false, false],
  [820, 1180, true, true],
  [1024, 768, true, true],
  [1280, 800, true, true],
  [1280, 600, true, true],
  [1100, 380, false, false],
] as const) {
  test.describe(`on ${width} by ${height}`, () => {
    const touch = width < 1100;
    test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });

    test("lies over nothing of the chrome, and none of it is cut", async ({ page }) => {
      await openBoard(page, "hero");
      await expect(page.getByTestId("welcome")).toBeVisible();
      const { shown, faults } = await laidOut(page);
      expect(faults).toEqual([]);
      expect(shown, "the name is what is left when nothing else has room").toContain("Hydrawn");
      expect(shown).toContain("A hand-drawn style whiteboard");
      const row = "Pick a tool, then drag on the board";
      if (rows) expect(shown, "there is room for the rows here").toContain(row);
      else expect(shown, "too low for the rows: they are not there").not.toContain(row);
      // Found by its words and nothing else, as `templates.spec.ts` finds it.
      const button = "Start from a template";
      if (door) expect(shown, "there is room for the button here").toContain(button);
      else expect(shown, "too low for the button as well").not.toContain(button);
    });
  });
}

test.describe("with a finger", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("speaks of fingers, and a double tap writes as it says", async ({ page }) => {
    const { box } = await openBoard(page, "hero");
    await expect(page.getByTestId("welcome")).toBeVisible();
    const { shown } = await laidOut(page);
    expect(shown).toContain("Double-tap anywhere to write");
    expect(shown).toContain("Drag with two fingers to move, pinch to zoom");
    expect(shown.join("\n"), "a phone is told of a mouse").not.toMatch(/click|scroll|Ctrl|⌘/i);

    // Through the words in the middle: they take no taps.
    const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await page.touchscreen.tap(at.x, at.y);
    await page.touchscreen.tap(at.x, at.y);
    await expect(page.locator("textarea[aria-label='Text editor']")).toBeVisible();
  });
});
