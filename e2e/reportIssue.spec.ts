import { expect, test } from "./fixtures.ts";
import { openBoard } from "./board.ts";

/**
 * ☰ → Report an issue: the project's bug form, already told which build and which browser
 * this is — and told nothing about the board, whose live link carries its key.
 */
test("Report an issue opens the bug form with the version and browser filled in", async ({
  page,
}) => {
  await openBoard(page, "reportissue", { hash: "#room=SECRETKEY" });
  await page.getByRole("button", { name: "Open main menu" }).click();
  const item = page
    .getByRole("menu", { name: "Main menu" })
    .getByRole("menuitem", { name: "Report an issue" });
  const href = (await item.getAttribute("href")) ?? "";
  const url = new URL(href);

  expect(url.origin + url.pathname).toBe("https://github.com/Univers42/hydrawn/issues/new");
  expect(url.searchParams.get("template")).toBe("1-bug.yml");
  const stamp = await page.getByTestId("build-stamp").textContent();
  expect(url.searchParams.get("version")).toBe(stamp?.trim());
  expect(url.searchParams.get("environment")).toContain(
    await page.evaluate(() => navigator.userAgent),
  );
  expect(href, "the board's key went into a public issue").not.toContain("SECRETKEY");
  await expect(item).toHaveAttribute("target", "_blank");
});
