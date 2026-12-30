/**
 * What the keyboard in front of a person types, where the browser says so.
 *
 * One chord of this app is printed by a character that is not a key of its own on every
 * keyboard: Ctrl+/. On a French one the slash is Shift+`:`, so the chord is really
 * Ctrl+Shift+`:` — it works, and nobody would find it. Chromium can say what each place
 * types, bare (`navigator.keyboard`); Safari and Firefox cannot, and there nothing changes.
 * No oracle: Excalidraw prints Ctrl+/ to everyone.
 */

/** What each place types with no modifier: `KeyboardLayoutMap`, or a test's `Map`. */
export interface BareKeys {
  get(code: string): string | undefined;
  values(): Iterable<string>;
}

/** The chord as the registry holds it. */
const SLASH = "CtrlOrCmd+/";

/**
 * What to print for `chord` on the keyboard `bare` describes, or `null` when it is not to be
 * printed at all: a keyboard with no slash of its own, and no way to say where it is.
 */
export function printedChord(chord: string, bare: BareKeys | null): string | null {
  if (chord !== SLASH || !bare) return chord;
  const typed = new Set(bare.values());
  // Nothing said at all is a browser that would not tell, not a keyboard without keys.
  if (typed.size === 0 || typed.has("/")) return chord;
  // The French and the Belgian: the `:` key, and `/` over it.
  return typed.has(":") ? "CtrlOrCmd+Shift+:" : null;
}

let bareKeys: BareKeys | null = null;

/** The chords to print for an entry, on this keyboard. Never none. */
export function chordsHere(chords: readonly string[], bare: BareKeys | null = bareKeys): string[] {
  const printed = chords
    .map((chord) => printedChord(chord, bare))
    .filter((chord): chord is string => chord !== null);
  return printed.length > 0 ? printed : [...chords];
}

interface KeyboardApi {
  getLayoutMap?: () => Promise<BareKeys>;
}

/**
 * Asks the browser once, as the board opens. What prints a chord does so on opening — a
 * menu, the list, Find a command — so the answer is there long before it is read. A refusal
 * (a page in a frame) leaves the chords as they are.
 */
export async function readLayout(
  keyboard: KeyboardApi | undefined = typeof navigator === "undefined"
    ? undefined
    : (navigator as { keyboard?: KeyboardApi }).keyboard,
): Promise<void> {
  try {
    bareKeys = (await keyboard?.getLayoutMap?.()) ?? null;
  } catch {
    bareKeys = null;
  }
}
