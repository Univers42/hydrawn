import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { openBoard, OPEN_CANVAS, pickTool, rectangleElement, type SceneElement } from "./board.ts";

/**
 * Liquid glass (`docs/reference/glass.md`).
 *
 * Where the chrome has it, a bar is a shape of an optical field: the field draws the bar's
 * body over what it lets through, and the bar keeps nothing but what it holds. What decides
 * whether the chrome has it is `apps/web/src/lib/glass/liquid.ts` › `liquidOn`, proven in
 * `liquid.test.ts`; that a page is wired to it, that the glass does no work while the board
 * is drawn on, and what is seen through a bar, only a page shows.
 *
 * Every test here says what this browser was told (`hydrawn:glass`), so that none of them
 * depends on how many cores the machine that runs it has.
 */
const KEY = "hydrawn:glass";

async function told(page: Page, word: "on" | "off"): Promise<void> {
  await page.addInitScript(([key, value]) => localStorage.setItem(key!, value!), [KEY, word]);
}

/** A machine of this size, whatever the one the browser runs on. */
async function machine(page: Page, cores: number, gigabytes: number): Promise<void> {
  await page.addInitScript(
    ([c, g]) => {
      Object.defineProperty(Navigator.prototype, "hardwareConcurrency", { get: () => c });
      Object.defineProperty(Navigator.prototype, "deviceMemory", { get: () => g });
    },
    [cores, gigabytes],
  );
}

/** A slab of one colour under everything along the top of the board, tool bar included. */
const slab = (colour: string): SceneElement =>
  ({
    ...rectangleElement("slab", -80, -80),
    width: 1600,
    height: 300,
    strokeColor: colour,
    backgroundColor: colour,
  }) as SceneElement;

interface Glass {
  liquid: boolean;
  fields: { name: string; backend: string; moving: string; rebuilds: number; filter: string }[];
  hosts: { id: string; background: string; backdrop: string; shadow: string }[];
}

/** What the chrome's glass is made of, read in one go. */
function glass(page: Page): Promise<Glass> {
  return page.evaluate(() => {
    const chrome = document.querySelector<HTMLElement>(".draw-chrome")!;
    return {
      liquid: chrome.classList.contains("liquid"),
      fields: [...chrome.querySelectorAll<HTMLElement>("[data-meniscus-field]")].map((field) => ({
        name: field.dataset.meniscusField ?? "",
        backend: field.dataset.backend ?? "",
        moving: field.dataset.moving ?? "",
        rebuilds: Number(field.dataset.rebuilds),
        filter: getComputedStyle(field.querySelector(":scope > div")!).backdropFilter,
      })),
      hosts: [...chrome.querySelectorAll<HTMLElement>("[data-meniscus-host]")].map((host) => {
        const style = getComputedStyle(host);
        return {
          id: host.dataset.meniscusHost ?? "",
          background: style.backgroundColor,
          backdrop: style.backdropFilter,
          shadow: style.boxShadow,
        };
      }),
    };
  });
}

/** Every spring has come to rest: nothing of the glass is moving. */
async function atRest(page: Page): Promise<void> {
  await expect
    .poll(async () => (await glass(page)).fields.map((field) => field.moving))
    .not.toContain("true");
}

/** The colour the page shows at a point, as the mean of the few pixels round it. */
async function shown(page: Page, x: number, y: number): Promise<[number, number, number]> {
  const png = await page.screenshot({ clip: { x: x - 2, y: y - 2, width: 4, height: 4 } });
  return page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, image.width, image.height);
    const sum = [0, 0, 0];
    for (let i = 0; i < data.length; i += 4) {
      sum[0]! += data[i]!;
      sum[1]! += data[i + 1]!;
      sum[2]! += data[i + 2]!;
    }
    const count = data.length / 4;
    return [sum[0]! / count, sum[1]! / count, sum[2]! / count] as [number, number, number];
  }, png.toString("base64"));
}

/** The tool in hand and the drop under it, both read in one go. */
function handAndDrop(page: Page, bar: string) {
  return page.evaluate((selector) => {
    const box = (node: Element) => {
      const { x, y, width, height } = node.getBoundingClientRect();
      return { x, y, width, height };
    };
    const row = document.querySelector(selector)!;
    const held = row.querySelector(".active[data-tool]")!;
    const drops = [...row.querySelectorAll('[data-meniscus-host="held"]')];
    const field = document.querySelector<HTMLElement>('[data-meniscus-field="held"]')!;
    const around = box(field);
    return {
      tool: held.getAttribute("data-tool"),
      hand: box(held),
      fill: getComputedStyle(held).backgroundColor,
      drops: drops.map(box),
      // The field is its shape and the room of its shadow all round it: same middle.
      glass: {
        x: around.x + around.width / 2,
        y: around.y + around.height / 2,
        width: Number(field.dataset.width),
        height: Number(field.dataset.height),
        rebuilds: Number(field.dataset.rebuilds),
      },
    };
  }, bar);
}

const TOOL_BAR = '[role="toolbar"][aria-label="Drawing tools"]';

test.describe("where the chrome's glass is liquid", () => {
  test.beforeEach(({ page }) => told(page, "on"));

  test("a bar is a shape of glass, and has no body of its own", async ({ page }) => {
    await openBoard(page);
    await atRest(page);
    const made = await glass(page);
    expect(made.liquid, "the chrome says so, for its styles").toBe(true);

    const ids = made.hosts.map((host) => host.id);
    for (const id of ["tools", "held", "zoom", "menu", "help", "me"]) {
      expect(ids, `${id} is a shape of a field`).toContain(id);
    }
    for (const host of made.hosts) {
      expect(host.background, `${host.id} has no ground of its own`).toBe("rgba(0, 0, 0, 0)");
      expect(host.backdrop, `${host.id} blurs nothing itself`).toBe("none");
      expect(host.shadow, `${host.id} throws no shadow of its own`).toBe("none");
    }

    expect(made.fields.length).toBeGreaterThan(0);
    for (const field of made.fields) {
      expect(field.backend, `${field.name} is of the kind that bends`).toBe("live");
      if (field.name === "held") continue;
      expect(field.filter, `${field.name} scatters what is under it`).toContain("blur(");
      expect(field.filter, `${field.name} bends it at its rim`).toContain("url(");
    }
    // The drop lies on the bar's glass: the bar is what sees the board, and glass is never
    // seen through glass twice.
    const drop = made.fields.find((field) => field.name === "held");
    expect(drop?.filter, "the drop takes nothing from under the bar itself").toBe("none");
  });

  test("a drawing under the tool bar is seen through it, through the bar's own tint", async ({
    page,
  }) => {
    await openBoard(page, "e2e", { scene: [slab("#e03131")] });
    await atRest(page);
    const bar = (await page.locator(TOOL_BAR).boundingBox())!;
    const middle = bar.y + bar.height / 2;
    // In the bar's round end, before its first icon; and the same slab beside the bar.
    const [r, g, b] = await shown(page, bar.x + 9, middle);
    const [rawR, rawG] = await shown(page, bar.x - 30, middle);

    expect(rawR - rawG, "beside the bar the slab is as it was drawn").toBeGreaterThan(150);
    expect(r - Math.max(g, b), "the slab's red is seen through the bar").toBeGreaterThan(30);
    expect(g - rawG, "through the bar's own tint, not as it is").toBeGreaterThan(40);
  });

  /*
    The ink of an icon against the glass it lies on, over the two drawings that are hardest
    on it in each theme: 3 to 1 is what a sign that is not words is owed (WCAG 1.4.11). How
    thick the glass is (`liquid.ts` › `body`) is what holds it.
  */
  for (const theme of ["light", "dark"] as const) {
    for (const colour of ["#1e1e1e", "#ffffff"] as const) {
      test(`an icon is read on the glass, in the ${theme} theme over ${colour}`, async ({
        page,
      }) => {
        await page.addInitScript((mode) => localStorage.setItem("drawnosaurus:theme", mode), theme);
        await openBoard(page, "e2e", { scene: [slab(colour)] });
        await atRest(page);
        const lock = (await page.locator(`${TOOL_BAR} button`).first().boundingBox())!;
        const ink = await page.evaluate(
          (selector) => getComputedStyle(document.querySelector(selector)!).color,
          `${TOOL_BAR} button`,
        );
        const luminance = ([red, green, blue]: readonly number[]): number => {
          const linear = (value: number): number => {
            const c = value / 255;
            return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
          };
          return 0.2126 * linear(red!) + 0.7152 * linear(green!) + 0.0722 * linear(blue!);
        };
        // A corner of the button, where its icon is not.
        const body = luminance(await shown(page, lock.x + 5, lock.y + 5));
        const sign = luminance(ink.match(/\d+/g)!.map(Number));
        const ratio = (Math.max(body, sign) + 0.05) / (Math.min(body, sign) + 0.05);
        expect(ratio, `ink ${ink} on a body of luminance ${body.toFixed(3)}`).toBeGreaterThan(3);
      });
    }
  }

  test("the tool in hand lies on one drop, which goes to the next tool", async ({ page }) => {
    await openBoard(page);
    await atRest(page);
    const first = await handAndDrop(page, TOOL_BAR);
    expect(first.tool).toBe("select");
    expect(first.drops, "one drop for the whole bar").toHaveLength(1);
    expect(first.fill, "the button gives up its own fill to it").toBe("rgba(0, 0, 0, 0)");

    await pickTool(page, "Rectangle");
    await atRest(page);
    const next = await handAndDrop(page, TOOL_BAR);
    expect(next.tool).toBe("rectangle");
    expect(next.drops).toHaveLength(1);
    const [drop] = next.drops;
    expect(drop!.x, "the drop is where the tool is").toBeCloseTo(next.hand.x, 0);
    expect(drop!.y).toBeCloseTo(next.hand.y, 0);
    expect(drop!.width).toBeCloseTo(next.hand.width, 0);
    expect(next.hand.x, "and that is not where it was").toBeGreaterThan(first.hand.x + 20);
    expect(next.glass.x, "and the glass itself has come to the tool").toBeCloseTo(
      next.hand.x + next.hand.width / 2,
      0,
    );
    expect(next.glass.y).toBeCloseTo(next.hand.y + next.hand.height / 2, 0);
    expect(next.glass.width).toBeCloseTo(next.hand.width, 0);
    expect(next.glass.height).toBeCloseTo(next.hand.height, 0);
    // What the test below counts is counted: a shape that moved was worked out again.
    expect(next.glass.rebuilds, "its map was made again on the way").toBeGreaterThan(
      first.glass.rebuilds,
    );
  });

  test("at rest the glass works nothing out, whatever is done on the board", async ({ page }) => {
    const board = await openBoard(page, "e2e", { scene: [slab("#1971c2")] });
    await atRest(page);
    const before = await glass(page);
    expect(before.fields.length).toBeGreaterThan(0);

    // The board is moved under the bars, drawn nearer and drawn on.
    const x = board.box.x + (OPEN_CANVAS.left + OPEN_CANVAS.right) / 2;
    const y = board.box.y + (OPEN_CANVAS.top + OPEN_CANVAS.bottom) / 2;
    await page.mouse.move(x, y);
    const moving: string[] = [];
    for (let step = 0; step < 12; step += 1) {
      await page.mouse.wheel(step % 2 === 0 ? 40 : -25, -30);
      moving.push(...(await glass(page)).fields.map((field) => field.moving));
    }
    await page.keyboard.down("Control");
    for (let step = 0; step < 6; step += 1) await page.mouse.wheel(0, step < 3 ? -60 : 60);
    await page.keyboard.up("Control");
    await page.mouse.down({ button: "middle" });
    await page.mouse.move(x + 120, y + 60, { steps: 8 });
    await page.mouse.up({ button: "middle" });

    const after = await glass(page);
    expect(moving, "no spring was woken by the board moving").not.toContain("true");
    expect(
      after.fields.map((field) => [field.name, field.rebuilds]),
      "and no field worked its map out again",
    ).toEqual(before.fields.map((field) => [field.name, field.rebuilds]));
  });

  test("a host's own colour is the drop's, as soon as the host says it", async ({ page }) => {
    await openBoard(page);
    await atRest(page);
    const hand = (await handAndDrop(page, TOOL_BAR)).hand;
    const at = [hand.x + 4, hand.y + hand.height / 2] as const;
    const [, green, blue] = await shown(page, ...at);
    expect(green - blue, "the board's own green").toBeGreaterThan(30);

    await page.evaluate(() =>
      document.documentElement.style.setProperty("--hydrawn-accent", "rgb(20, 60, 200)"),
    );
    await expect
      .poll(async () => {
        const [, g, b] = await shown(page, ...at);
        return b - g;
      })
      .toBeGreaterThan(60);
  });
});

test.describe("where the glass gives way", () => {
  test("to a person who asked their system for more contrast, whatever this browser was told", async ({
    page,
  }) => {
    await told(page, "on");
    await page.emulateMedia({ contrast: "more" });
    await openBoard(page);
    const made = await glass(page);
    expect(made.liquid).toBe(false);
    expect(made.fields).toEqual([]);
    expect(made.hosts).toEqual([]);
    const bar = await page.evaluate((selector) => {
      const style = getComputedStyle(document.querySelector(selector)!);
      return { background: style.backgroundColor, backdrop: style.backdropFilter };
    }, TOOL_BAR);
    expect(bar.background, "the bar is a sheet: its own, opaque ground").toBe("rgb(255, 255, 255)");
    expect(bar.backdrop).toBe("none");
  });

  test("to the word off", async ({ page }) => {
    await told(page, "off");
    await machine(page, 8, 8);
    await openBoard(page);
    const made = await glass(page);
    expect(made.liquid).toBe(false);
    expect(made.fields).toEqual([]);
    // The tool in hand keeps its own fill where there is no drop to lie on.
    const fill = await page.evaluate(
      (selector) =>
        getComputedStyle(document.querySelector(`${selector} .active[data-tool]`)!).backgroundColor,
      TOOL_BAR,
    );
    expect(fill).not.toBe("rgba(0, 0, 0, 0)");
  });

  test("on a machine that is spared it, unless this browser was told to have it", async ({
    page,
    browser,
  }) => {
    await machine(page, 2, 2);
    await openBoard(page);
    expect((await glass(page)).liquid, "two cores and nothing said").toBe(false);

    const other = await (await browser.newContext()).newPage();
    await machine(other, 2, 2);
    await told(other, "on");
    await openBoard(other);
    expect((await glass(other)).liquid, "two cores, and told on").toBe(true);

    const able = await (await browser.newContext()).newPage();
    await machine(able, 8, 8);
    await openBoard(able);
    expect((await glass(able)).liquid, "eight cores and nothing said").toBe(true);
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  const DOCK = ".mobile-bar-row";

  test("the dock is glass too, and the tool in hand lies on its drop", async ({ page }) => {
    await told(page, "on");
    await openBoard(page);
    await atRest(page);
    const made = await glass(page);
    expect(made.liquid).toBe(true);
    const ids = made.hosts.map((host) => host.id);
    for (const id of ["dock", "held", "strip", "menu", "me"]) {
      expect(ids, `${id} is a shape of a field`).toContain(id);
    }
    for (const host of made.hosts) {
      expect(host.background, `${host.id} has no ground of its own`).toBe("rgba(0, 0, 0, 0)");
    }

    const first = await handAndDrop(page, DOCK);
    expect(first.drops).toHaveLength(1);
    expect(first.drops[0]!.x).toBeCloseTo(first.hand.x, 0);
    expect(first.drops[0]!.y).toBeCloseTo(first.hand.y, 0);

    await page.locator(`${DOCK} [data-tool="freedraw"]`).tap();
    await atRest(page);
    const next = await handAndDrop(page, DOCK);
    expect(next.tool).toBe("freedraw");
    expect(next.drops[0]!.x, "the drop went with the tool").toBeCloseTo(next.hand.x, 0);
    expect(next.glass.x, "and the glass with the drop").toBeCloseTo(
      next.hand.x + next.hand.width / 2,
      0,
    );
    expect(next.glass.width).toBeCloseTo(next.hand.width, 0);
    expect(next.glass.height).toBeCloseTo(next.hand.height, 0);
  });

  test("with nothing said, a phone's glass is painted: nothing under it is filtered", async ({
    page,
  }) => {
    await machine(page, 8, 8);
    await openBoard(page);
    await atRest(page);
    const made = await glass(page);
    expect(made.liquid).toBe(true);
    expect(made.hosts.map((host) => host.id)).toContain("held");
    const filtered = await page.evaluate(
      () =>
        [...document.querySelectorAll(".draw-chrome *")].filter(
          (node) => getComputedStyle(node).backdropFilter !== "none",
        ).length,
    );
    expect(filtered, "no blur is paid for while she draws").toBe(0);
  });

  test("and a phone spared it has sheets, flat ones", async ({ page }) => {
    await told(page, "off");
    await openBoard(page);
    const dock = await page.evaluate((selector) => {
      const style = getComputedStyle(document.querySelector(selector)!);
      return {
        background: style.backgroundColor,
        image: style.backgroundImage,
        backdrop: style.backdropFilter,
        shadow: style.boxShadow,
      };
    }, DOCK);
    expect(dock.background, "opaque: nothing is blurred on it").toBe("rgb(255, 255, 255)");
    expect(dock.backdrop).toBe("none");
    expect(dock.image, "no light is painted on a sheet").toMatch(/^none(, none)*$/);
    expect(dock.shadow, "and nothing is carved into it").not.toContain("inset 0px -");
  });
});
