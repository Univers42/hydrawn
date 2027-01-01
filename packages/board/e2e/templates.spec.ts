import { expect, test } from "@playwright/test";

/**
 * The templates in somebody else's page. The library ships their scenes and none of their
 * pictures: each is shown in words, nothing is asked for that is not there, and one can be
 * added to the open board, the only one there is (`openBoard` is not given).
 */
test("templates are shown without pictures, and one is added to the host's board", async ({
  page,
}) => {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text());
  });
  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
  const asked: string[] = [];
  page.on("response", (response) => {
    asked.push(`${response.status()} ${new URL(response.url()).pathname}`);
  });

  await page.goto("/");
  await page.waitForFunction(() => "__fixtureReady" in window);
  await page.evaluate(() => (window as never as { __mount: () => void }).__mount());
  await expect(page.locator("canvas").first()).toBeVisible();

  await page.getByRole("button", { name: "Open main menu" }).click();
  await page.getByRole("menuitem", { name: "Templates…" }).click();
  const dialog = page.getByRole("dialog", { name: "Templates" });
  const card = dialog.getByRole("button", { name: /Flowchart: something is found/ });
  await expect(card).toContainText("Flowcharts and maps");
  await expect(card).toContainText("given away after a month");
  await expect(dialog.locator("img")).toHaveCount(0);

  await card.click();
  await expect(dialog.getByText("What is on it")).toBeVisible();
  await expect(dialog.locator("img, .picture")).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Open as a new drawing" })).toHaveCount(0);
  expect(
    asked.filter((line) => line.includes("osidraw")),
    "no scene yet",
  ).toEqual([]);

  await dialog.getByRole("button", { name: "Add to this drawing" }).click();
  await expect(dialog).toBeHidden();
  const saved = () =>
    page.evaluate(() => {
      const { boards } = (
        window as never as {
          __store: { boards: Map<string, { scene: { elements: { text?: string }[] } }> };
        }
      ).__store;
      return (boards.get("fixture")?.scene.elements ?? []).map(({ text }) => text);
    });
  await expect
    .poll(saved, { message: "its shapes reach the host's store", timeout: 10_000 })
    .toContain("Put it on the shelf");

  expect(asked.filter((line) => !line.startsWith("200 "))).toEqual([]);
  expect(asked.filter((line) => /\/templates\/|\.(webp|png)$/.test(line))).toEqual([]);
  expect(problems).toEqual([]);
});

test("the empty board's button is laid out for the host's box: clear of the words, or not there", async ({
  page,
}) => {
  await page.goto("/");
  await page.waitForFunction(() => "__fixtureReady" in window);
  await page.evaluate(() => (window as never as { __mount: () => void }).__mount());
  const start = page.getByRole("button", { name: "Start from a template" });
  await expect(start).toBeVisible();

  const faults: string[] = [];
  const shown: string[] = [];
  // The window stays 1280 by 800: only the board's own box changes.
  for (const width of [300, 420, 760, 1280]) {
    for (let height = 360; height <= 800; height += 20) {
      const over = await page.evaluate(
        async ([w, h]) => {
          const host = document.getElementById("host")!;
          Object.assign(host.style, { width: `${w}px`, height: `${h}px` });
          // The chrome learns its box from an observer, and is drawn anew in the frame after.
          for (let frame = 0; frame < 3; frame += 1) await new Promise(requestAnimationFrame);
          const root = host.shadowRoot!;
          const button = [...root.querySelectorAll("button")].find(
            (one) => one.textContent === "Start from a template",
          );
          const at = button?.getBoundingClientRect();
          if (!at?.width) return null;
          return [
            ...root.querySelectorAll(".welcome .tips li, .welcome .wordmark, [data-viewport-ui]"),
          ]
            .filter((other) => {
              const { left, right, top, bottom } = other.getBoundingClientRect();
              return at.left < right && at.right > left && at.top < bottom && at.bottom > top;
            })
            .map((other) => other.textContent?.trim().slice(0, 40));
        },
        [width, height] as const,
      );
      if (over) shown.push(`${width} by ${height}`);
      if (over?.length) faults.push(`${width} by ${height}: over ${over.join(", ")}`);
    }
  }
  expect(faults).toEqual([]);
  // And it is there wherever it has room.
  for (const size of ["300 by 640", "420 by 600", "760 by 600", "1280 by 800"]) {
    expect(shown).toContain(size);
  }
  expect(shown).not.toContain("760 by 360");
});
