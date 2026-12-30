import type { HandleClientError } from "@sveltejs/kit";
import { disableSchemaJit } from "@drawnosaurus/contract/schema-jit";
import { navigating } from "$app/state";
import { saidOf } from "$lib/host/startAgain.ts";

// SvelteKit imports the client hooks from the app entry before it loads any node, and this
// imports schemaJit alone, not the contract's index, so the JIT is off before any schema
// is constructed. Calling it from +layout.ts with the index import was too late: building
// the contract's schemas probed `new Function`, and the board CSP reported an eval
// violation (osionos frame, 2026-11-04).
disableSchemaJit();

/**
 * What a page throws while it loads. A file of the app that is not there yet — the site
 * serves a page before its files for a few seconds after a release — is no error of the
 * page: it is looked for again (`lib/host/startAgain.ts`), and the message is the sentence
 * shown meanwhile. Anything else goes to the error page (`routes/+error.svelte`).
 *
 * The message matters where the root layout's own file is the one missing: nothing of the
 * app can be shown then, and SvelteKit puts `src/error.html` in its place, with this in it.
 *
 * SvelteKit reports a link it fetched ahead, because the pointer rested on it, exactly as
 * one that was followed. `navigating` is what tells them apart: it is set while the page is
 * going somewhere, and not for a fetch ahead — nor for the first page of a load, which the
 * page's own lines know by there being nothing on it yet.
 */
export const handleError: HandleClientError = ({ error, status }) =>
  saidOf({ error, status, going: navigating.to !== null });
