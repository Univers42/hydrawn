import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures.ts";
import { sceneElements } from "../board.ts";
import { drawingReady } from "./drawing.ts";

/**
 * The gallery's "Skills from Hydrawn" (`docs/reference/skills.md`): a person chooses what
 * their AI should be good at, says what they want, and takes the prompt away. And the film
 * that was made that way opens as a story.
 */

const skills = (page: Page) => page.getByRole("region", { name: "Skills from Hydrawn" });

/** The copy is caught in the page: it never reaches the real clipboard. */
async function catchCopies(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const kept: string[] = [];
    Object.assign(window, { copies: kept });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: (text: string) => Promise.resolve(void kept.push(text)) },
    });
  });
  return () => page.evaluate(() => (window as unknown as { copies: string[] }).copies);
}

test("a skill is chosen, a wish is written, and the prompt that is copied says both", async ({
  page,
}) => {
  const copies = await catchCopies(page);
  await page.goto("/gallery");
  const cards = skills(page).getByRole("group", { name: "The skills" }).getByRole("button");
  await expect(cards).toHaveCount(5);

  // The pictures are real files, and load when they are reached.
  for (const card of await cards.all()) {
    await card.scrollIntoViewIfNeeded();
    await expect
      .poll(() => card.locator("img").evaluate((image: HTMLImageElement) => image.naturalWidth))
      .toBe(480);
  }

  const drawing = cards.filter({ hasText: "Draw like a professional" });
  await expect(drawing).toHaveAttribute("aria-pressed", "false");
  await drawing.click();
  await expect(drawing).toHaveAttribute("aria-pressed", "true");
  await expect(cards.and(page.locator('[aria-pressed="true"]'))).toHaveCount(1);

  await skills(page).getByLabel("What do you want to make?").fill("A whale above a sleeping city.");
  await skills(page).getByRole("button", { name: "Copy the prompt" }).click();
  await expect(skills(page).getByRole("status")).toContainText("Paste it into your AI");
  const [prompt] = await copies();
  expect(prompt).toContain("/main/skills/hydrawn-drawing/SKILL.md");
  expect(prompt).toContain("A whale above a sleeping city.");
});

test("a link to the skills lands on them, after the drawings above have come in", async ({
  page,
}) => {
  await page.goto("/gallery#skills");
  await expect(skills(page).getByRole("heading", { name: "Skills from Hydrawn" })).toBeInViewport();
});

test("the cards stay inside a phone's width", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/gallery");
  await expect(skills(page)).toBeVisible();
  await skills(page).getByText("Install all five in your AI").click();
  await expect(
    skills(page).getByText("/plugin install hydrawn-studio@skills-hydrawn"),
  ).toBeVisible();
  const wide = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(wide, "the page does not scroll sideways").toBeLessThanOrEqual(360);
});

test("the film the skills made opens as a story, whole", async ({ page }) => {
  await page.goto("/gallery");
  await page
    .getByRole("region", { name: "Stories" })
    .getByRole("button", { name: /The last light/ })
    .click();
  await expect(page).toHaveURL(/\/boards\/[a-z0-9]+$/);
  await drawingReady(page);
  const frames = (await sceneElements(page)).filter((element) => element.type === "frame");
  expect(frames).toHaveLength(8);
});
