import { test as base, expect } from "@playwright/test";

/**
 * The base test, plus one rule: a spec fails if the page threw.
 *
 * This is here because of how the bucket fill's crash presented. A `todo!()` in the
 * engine aborts the WASM module, and everything that touches it afterwards fails with
 * `already mutably borrowed` — so the spec reported a wrong element count, twenty lines
 * away from the click that actually broke, and looked for all the world like a flaky
 * test. The panic itself was sitting in the console the whole time.
 *
 * An uncaught error in the page is never acceptable here, so it is worth failing on
 * without a spec having to ask.
 *
 * And one thing it does for every spec: a context a test opened of its own — a phone, a
 * second person — is closed when the test is over. The browser is the worker's, and so they
 * lived on to the end of the file, each with a board or a remote that went on trying to
 * reach a relay that was gone.
 */
export const test = base.extend<{ pageMustNotThrow: void; secondPeopleLeave: void }>({
  secondPeopleLeave: [
    async ({ browser, context }, use) => {
      await use();
      const others = browser.contexts().filter((each) => each !== context);
      await Promise.all(others.map((each) => each.close()));
    },
    { auto: true },
  ],
  pageMustNotThrow: [
    async ({ page }, use) => {
      const thrown: string[] = [];
      page.on("pageerror", (error) => thrown.push(error.message.split("\n")[0] ?? String(error)));
      await use();
      expect(thrown, "the page threw — look here before the assertion below it").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
