import { expect, type Locator, type Page } from "@playwright/test";

/** What a spec passes the fixture's `__mount`. */
export interface MountOptions {
  theme: "light" | "dark";
  oneInk?: boolean;
  keptInk?: string[];
}

/** A scene element with every field the contract asks for, in the light sheet's ink. */
export const element = (
  id: string,
  type: string,
  box: [number, number, number, number],
  extra: Record<string, unknown> = {},
): Record<string, unknown> => ({
  id,
  type,
  x: box[0],
  y: box[1],
  width: box[2],
  height: box[3],
  angle: 0,
  strokeColor: "#1e1e1e",
  backgroundColor: "transparent",
  fillStyle: "solid",
  strokeWidth: 4,
  strokeStyle: "solid",
  roughness: 0,
  opacity: 100,
  roundness: null,
  seed: 1,
  groupIds: [],
  version: 1,
  versionNonce: 1,
  updated: 0,
  isDeleted: false,
  ...extra,
});

/**
 * Opens the fixture with `scene` already in its store and `tokens` on the host, then
 * mounts the board. Returns the board's canvas.
 */
export async function openSeeded(
  page: Page,
  scene: Record<string, unknown>[],
  mount: MountOptions,
  tokens: Record<string, string> = {},
): Promise<Locator> {
  await page.goto("/");
  await page.waitForFunction(() => "__fixtureReady" in window);
  await page.evaluate(
    ({ scene, mount, tokens }) => {
      const host = document.getElementById("host");
      for (const [name, value] of Object.entries(tokens)) host?.style.setProperty(name, value);
      const fixture = window as never as {
        __store: { boards: Map<string, unknown> };
        __mount: (options: unknown) => void;
      };
      const now = new Date().toISOString();
      fixture.__store.boards.set("fixture", {
        slug: "fixture",
        title: "Fixture board",
        rev: 1,
        bounds: null,
        createdAt: now,
        updatedAt: now,
        thumbnailAt: null,
        scene: { type: "osidraw", version: 1, elements: scene },
      });
      fixture.__mount(mount);
    },
    { scene, mount, tokens },
  );
  await expect(page.getByRole("application")).toBeVisible();
  const canvas = page.locator("canvas").first();
  await expect(canvas).toBeVisible();
  return canvas;
}
