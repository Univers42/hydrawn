// One line WebKit writes that is no error of the page, for the two checks around a release
// (check-missed-files.mjs, check-live-site.mjs) and the browser specs (e2e/fixtures.ts).
//
// Once a page is on its way out WebKit starts no fetch of it, drops those not answered yet,
// and writes "Fetch API cannot load <address> due to access control checks." to the console.
// The promise is refused as well, and the app handles that; it is the console's line that
// Playwright reports as an error of the page, cut in two at the first colon: the address's own.
//
// What this gets wrong: the window ends when the next page has been parsed, not when it
// takes the place of the one before, so the same line from the next page, before that, is
// let go too (docs/reference/architecture.md › "A page before its files").

/** The file of `site` that WebKit says it refused, or null for any other error. */
export function refusedFile({ name, message }, site) {
  const { protocol, host } = new URL(site);
  if (name !== `Fetch API cannot load ${protocol.slice(0, -1)}`) return null;
  const own = `/${host}/`;
  const end = " due to access control checks.";
  if (!message.startsWith(own) || !message.endsWith(end)) return null;
  return message.slice(own.length - 1, -end.length);
}

/**
 * Whether `page` is on its way out, asked at any time: from the moment the next page is asked
 * for until that one has been parsed. Not until "framenavigated": the app going to a drawing's
 * address is that too.
 */
export function watchLeaving(page) {
  let leaving = false;
  page.on("request", (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) leaving = true;
  });
  page.on("domcontentloaded", () => (leaving = false));
  return () => leaving;
}
