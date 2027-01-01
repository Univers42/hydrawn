import type { Page, Route } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { openBoard, rectangleElement, sceneElements, type SceneElement } from "./board.ts";

/**
 * A text is laid out the moment it is written, and a typeface is fetched when something is first
 * written in it: until it is there the words are as wide as in the one that stands in for it, and
 * then they are laid out again (`draw-chrome/fonts.ts` › `watchFonts`). In WebKit as well, which
 * Safari is made of and which never says `loadingdone`: run with `-b webkit,chromium`.
 */

const text = (id: string, y: number): SceneElement =>
  ({
    ...rectangleElement(id, 300, y),
    type: "text",
    width: 280,
    height: 60,
    text: "WIDE WORDS",
    fontSize: 48,
    fontFamily: 2,
    lineHeight: 1.15,
    textAlign: "left",
    verticalAlign: "top",
    backgroundColor: "transparent",
  }) as SceneElement;

const width = async (page: Page, id: string): Promise<number> =>
  (await sceneElements(page)).find((one) => one.id === id)!.width;

/** How many times the texts of the board were laid out again since this was first asked. */
async function countLayouts(page: Page): Promise<() => Promise<number>> {
  await page.evaluate(() => {
    const engine = window.__drawEngine! as unknown as { fontsLoaded(): void; layouts: number };
    const lay = engine.fontsLoaded.bind(engine);
    engine.layouts = 0;
    engine.fontsLoaded = () => {
      engine.layouts += 1;
      lay();
    };
  });
  return () =>
    page.evaluate(() => (window.__drawEngine! as unknown as { layouts: number }).layouts);
}

const write = (page: Page, id: string, family: number) =>
  page.evaluate(
    ([id, family]) => {
      const engine = window.__drawEngine! as unknown as {
        select(ids: string[]): void;
        setFontFamily(id: number): void;
      };
      engine.select([id as string]);
      engine.setFontFamily(family as number);
    },
    [id, family] as const,
  );

/** How wide the words are in the face that is there now. */
const told = (page: Page, id: string): Promise<number> =>
  page
    .evaluate(() => (window.__drawEngine! as unknown as { fontsLoaded(): void }).fontsLoaded())
    .then(() => width(page, id));

const OSWALD = 60;
const LEAGUE = 61;

/** Holds back a family's files until they are let go, or for good. */
async function hold(page: Page, family: string, then: (route: Route) => Promise<void>) {
  let go = (): void => {};
  const gone = new Promise<void>((done) => (go = done));
  const asked: string[] = [];
  await page.route(`**/fonts/${family}/*.woff2`, async (route) => {
    asked.push(route.request().url());
    await gone;
    await then(route);
  });
  return { go, asked };
}

test("a text is as wide as its own letters once their typeface has come, laid out once", async ({
  page,
}) => {
  const { go, asked } = await hold(page, "Oswald", (route) => route.continue());
  await openBoard(page, "e2e", { scene: [text("one", 200)] });
  const layouts = await countLayouts(page);
  await write(page, "one", OSWALD);
  await expect.poll(() => asked.length).toBeGreaterThan(0);
  const standIn = await width(page, "one");
  await page.waitForTimeout(500);
  expect(await layouts(), "not before it is there").toBe(0);

  go();
  await expect
    .poll(() => width(page, "one"), { message: `it was ${standIn} in the stand-in` })
    .toBeLessThan(standIn - 20);
  await page.waitForTimeout(1000);
  expect(await layouts(), "once").toBe(1);
  const settled = await width(page, "one");
  expect(await told(page, "one"), "and there is nothing left to do").toBeCloseTo(settled, 1);
});

test("two texts in two typefaces, one after the other, are each laid out", async ({ page }) => {
  const oswald = await hold(page, "Oswald", (route) => route.continue());
  const league = await hold(page, "LeagueGothic", (route) => route.continue());
  await openBoard(page, "e2e", { scene: [text("one", 200), text("two", 400)] });
  const layouts = await countLayouts(page);
  await write(page, "one", OSWALD);
  await write(page, "two", LEAGUE);
  await expect.poll(() => oswald.asked.length + league.asked.length).toBeGreaterThan(1);
  const [one, two] = [await width(page, "one"), await width(page, "two")];
  oswald.go();
  await page.waitForTimeout(600);
  league.go();
  await expect.poll(() => width(page, "one")).toBeLessThan(one - 20);
  await expect.poll(() => width(page, "two")).toBeLessThan(two - 20);
  await page.waitForTimeout(600);
  expect(await layouts(), "no more than once a typeface").toBeLessThanOrEqual(2);
});

test("a typeface that never comes lays nothing out, and one that comes after it does", async ({
  page,
}) => {
  const never = await hold(page, "Oswald", (route) => route.abort());
  await openBoard(page, "e2e", { scene: [text("one", 200), text("two", 400)] });
  const layouts = await countLayouts(page);
  await write(page, "one", OSWALD);
  await expect.poll(() => never.asked.length).toBeGreaterThan(0);
  never.go();
  await page.waitForTimeout(1000);
  expect(await layouts()).toBe(0);
  const before = await width(page, "two");
  await write(page, "two", LEAGUE);
  await expect.poll(() => width(page, "two")).toBeLessThan(before - 20);
  await page.waitForTimeout(600);
  expect(await layouts()).toBeLessThanOrEqual(1);
});

test("a name typed in the header brings typefaces of its own, and the board's texts stay as they are", async ({
  page,
}) => {
  await openBoard(page, "e2e", { scene: [text("one", 200)] });
  const layouts = await countLayouts(page);
  const loaded = () =>
    page.evaluate(() => [...document.fonts].filter(({ status }) => status === "loaded").length);
  const before = await loaded();
  await page.getByTitle("Click to rename").click();
  // Letters the interface had no use for until now: each alphabet is a file of its own.
  const name = "Żółte łódki Синие лодки";
  await page.getByRole("textbox", { name: "Edit board title" }).fill(name);
  await page.keyboard.press("Enter");
  await expect(page).toHaveTitle(`${name} · Hydrawn`);
  await expect.poll(loaded, "faces came for it").toBeGreaterThan(before);
  await page.waitForTimeout(600);
  expect(await layouts()).toBe(0);
});
