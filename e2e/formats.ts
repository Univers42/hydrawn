import type { Locator, Page } from "@playwright/test";
import { FORMAT } from "../packages/contract/src/limits.ts";

/**
 * Two builds of the app, for the specs about a tab older than the site
 * (`reloadGate.spec.ts`, here and in `public/`).
 *
 * A build's number is one constant, `FORMAT` (`packages/contract/src/limits.ts`), and the
 * site's is `format.json`. So the site gets ahead of a tab by answering that file, and a
 * page is a newer build when it is served that module with a higher number: everything
 * else about it is the app as it is.
 */

/** This build's number, and the next one's: what is newer than us moves as we do. */
export const OURS = FORMAT;
export const NEWER = FORMAT + 1;

/** The site now serves the build that writes `format`: what `format.json` answers. */
export async function siteServes(page: Page, format: number): Promise<void> {
  await page.route("**/format.json", (route) => route.fulfill({ json: { format } }));
}

/** This page, opened after this call, runs the build that writes `format`. */
export async function buildAt(page: Page, format: number): Promise<void> {
  await siteServes(page, format);
  await page.route(/\/contract\/src\/limits\.ts/, async (route) => {
    const response = await route.fetch();
    const source = await response.text();
    const other = source.replace(/export const FORMAT = \d+/, `export const FORMAT = ${format}`);
    if (other === source && !source.includes(`export const FORMAT = ${format}`)) {
      throw new Error("no `export const FORMAT` in limits.ts to change");
    }
    await route.fulfill({ response, body: other });
  });
}

/**
 * This page, opened after this call, is a tab from before builds had a number: it says none
 * in a room, asks the site for none, and stops for nobody.
 */
export async function buildBeforeTheNumber(page: Page): Promise<void> {
  await siteServes(page, 1);
  await page.route(/\/realtime\/realtimeClient\.ts/, async (route) => {
    const response = await route.fetch();
    const source = await response.text();
    const other = source.replaceAll("NUMBERED.has(msg.type)", "false");
    if (other === source) throw new Error("realtimeClient.ts numbers its frames another way");
    await route.fulfill({ response, body: other });
  });
}

/** The person comes back to this window. */
export async function comeBack(page: Page): Promise<void> {
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
}

export const BEHIND = "This tab is older than the app. Reload to edit.";

/** The bar of a tab that has stopped, whichever sentence it says: it has the one Reload. */
export const stoppedNotice = (page: Page): Locator =>
  page.getByRole("alert").filter({ has: page.getByRole("button", { name: "Reload" }) });

/** What a tab that goes on says of someone whose version is not out yet. */
export const aheadNotice = (page: Page): Locator =>
  page.getByText("Someone here is using a version of the app that is not out yet.", {
    exact: false,
  });

/** The sentence a tab behind the site shows, with its button. */
export const behindNotice = (page: Page): Locator =>
  page.getByRole("alert").filter({ hasText: BEHIND });
