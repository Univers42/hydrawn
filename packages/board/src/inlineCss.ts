/**
 * `boardCss`: the library's stylesheet as a string, for a host to adopt into a shadow root.
 *
 * Vite's library build extracts the Svelte components' CSS into one asset, after the
 * JavaScript is written, so the entry cannot import it. The entry exports this placeholder
 * instead, and the build swaps it for the asset's text once both exist (`vite.config.ts`).
 */
export const CSS_PLACEHOLDER = "__HYDRAWN_BOARD_CSS__";

/** `code` with the placeholder's string literal replaced by `css`'s. Exactly one, or it throws. */
export function inlineCss(code: string, css: string): string {
  const literal = JSON.stringify(CSS_PLACEHOLDER);
  const count = code.split(literal).length - 1;
  if (count !== 1) {
    throw new Error(`expected the CSS placeholder ${literal} once in the code, found ${count}`);
  }
  // A function, so `$&` and friends in the stylesheet are not read as replacement patterns.
  return code.replace(literal, () => JSON.stringify(css));
}

/** How many times the placeholder's string literal is in `code`. */
function placeholders(code: string): number {
  return code.split(JSON.stringify(CSS_PLACEHOLDER)).length - 1;
}

/**
 * Puts the stylesheet in whichever of a build's chunks holds the placeholder — exactly one
 * of them, exactly once, or it throws.
 *
 * Not "the entry": the entry *exports* `boardCss`, but where the constant behind it is
 * written is the bundler's choice. As soon as the app has a part that is loaded lazily and
 * shares code with the entry, the shared modules move to a chunk of their own and the
 * entry imports from it. The build looked in the entry alone, found none, and failed —
 * for a reason that had nothing to do with CSS.
 */
export function inlineCssInChunks(chunks: { fileName: string; code: string }[], css: string): void {
  const found = chunks.reduce((sum, chunk) => sum + placeholders(chunk.code), 0);
  if (found !== 1) {
    const literal = JSON.stringify(CSS_PLACEHOLDER);
    throw new Error(
      `expected the CSS placeholder ${literal} once in the library's chunks, found ${found}`,
    );
  }
  for (const chunk of chunks) {
    if (placeholders(chunk.code) === 1) chunk.code = inlineCss(chunk.code, css);
  }
}
