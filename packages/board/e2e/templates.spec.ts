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
