import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { expect, type Page } from "@playwright/test";
import type { SceneElement } from "./board.ts";

/** What the specs of the templates' window share: its places on the page, and a new drawing. */

export const NAME = "Flowchart: something is found";

/** What is on a template's board, as its file has it. */
export const sceneOf = async (id: string): Promise<SceneElement[]> =>
  (
    JSON.parse(
      await readFile(
        fileURLToPath(new URL(`../apps/web/src/lib/templates/${id}.osidraw.json`, import.meta.url)),
        "utf8",
      ),
    ) as { elements: SceneElement[] }
  ).elements;

export const dialog = (page: Page) => page.getByRole("dialog", { name: "Templates" });
export const card = (page: Page, name = NAME) => dialog(page).getByRole("button", { name });
export const openNew = (page: Page) => page.getByRole("button", { name: "Open as a new drawing" });
export const add = (page: Page) => page.getByRole("button", { name: "Add to this drawing" });

export async function openTemplates(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Open main menu" }).click();
  await page.getByRole("menuitem", { name: "Templates…" }).click();
  await expect(dialog(page)).toBeVisible();
}

/** Answers what makes a drawing as the API does, and serves back the one that was made. */
export async function newDrawings(
  page: Page,
  held: Promise<void> = Promise.resolve(),
): Promise<{ titles: string[]; filled: SceneElement[] }> {
  const made: { titles: string[]; filled: SceneElement[] } = { titles: [], filled: [] };
  const answer = (rev: number, more: object = {}) => ({
    status: 200,
    contentType: "application/json",
    headers: { etag: `"${rev}"` },
    body: JSON.stringify({ slug: "new-board", title: made.titles[0], rev, ...more }),
  });
  await page.route("**/v1/boards", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    made.titles.push((route.request().postDataJSON() as { title: string }).title);
    await held;
    await route.fulfill({ ...answer(0), status: 201 });
  });
  await page.route("**/v1/boards/new-board", async (route) => {
    const method = route.request().method();
    if (method !== "PUT" && method !== "GET") return route.fallback();
    if (method === "PUT") {
      made.filled = (route.request().postDataJSON() as { elements: SceneElement[] }).elements;
    }
    await route.fulfill(
      answer(1, { scene: { type: "osidraw", version: 1, elements: made.filled } }),
    );
  });
  return made;
}
