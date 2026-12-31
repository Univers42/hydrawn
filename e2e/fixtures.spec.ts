import { expect, test } from "./fixtures.ts";

/**
 * What `fixtures.ts` promises every spec, in two tests that go one after the other in one
 * browser: a second person's page does not live on beside the tests after its own.
 */
test("a test may leave a second person's page open", async ({ page, browser }) => {
  const second = await (await browser.newContext()).newPage();
  await second.goto("about:blank");
  expect(browser.contexts()).toEqual([page.context(), second.context()]);
});

test("and the test after it starts without it", async ({ page, browser }) => {
  expect(browser.contexts()).toEqual([page.context()]);
});
