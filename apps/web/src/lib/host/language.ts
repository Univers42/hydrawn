/** French, whichever country's. Frisian's `frr` is another language. */
export const FRENCH = /^fr\b/i;

/**
 * Whether a browser set to `language` is spoken to in French. Only the sentences that stop a
 * person follow the browser before there is a switch: she cannot go on without having read
 * them. The app is in English otherwise. `app.html` reads its own by the same pattern.
 */
export function readsFrench(language: string | undefined): boolean {
  return FRENCH.test(language ?? "");
}
