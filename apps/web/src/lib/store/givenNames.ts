/**
 * The names given and not yet known to be written, in `localStorage`, beside the other
 * `drawnosaurus:` keys.
 *
 * A name is often the last thing she does before a reload. IndexedDB reads the drawing's row
 * and then writes it, and a page that goes in between takes the write with it: nothing in the
 * platform waits. `localStorage` is written before `note` returns, so what is still here when
 * the store opens is a name no page lived to write (`browser.ts` › `rename`).
 *
 * ponytail: storage that is missing or full keeps nothing, and a name given in the very moment
 * of a reload can then be lost; one given any earlier is written as ever.
 */
const KEY = "drawnosaurus:givenName:";

export type NameNotes = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

export function givenNames(storage: NameNotes | undefined) {
  const quietly = <T>(run: () => T, otherwise: T): T => {
    try {
      return run();
    } catch {
      return otherwise;
    }
  };
  return {
    note: (slug: string, title: string): void =>
      quietly(() => storage?.setItem(KEY + slug, title), undefined),
    forget: (slug: string): void => quietly(() => storage?.removeItem(KEY + slug), undefined),
    /** Every name still noted, by its drawing. */
    left: (): [slug: string, title: string][] =>
      quietly(() => {
        if (!storage) return [];
        const keys = Array.from({ length: storage.length }, (_, at) => storage.key(at) ?? "");
        return keys
          .filter((key) => key.startsWith(KEY))
          .map((key) => [key.slice(KEY.length), storage.getItem(key) ?? ""]);
      }, []),
  };
}
