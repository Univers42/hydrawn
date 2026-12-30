import type { DrawNotice } from "@osionos/draw-engine/types";

/**
 * The words for the things the motor reports.
 *
 * The engine emits a code and never a sentence, because the wording is the half of the
 * problem that belongs to whatever is hosting it: the language, the tone, and how much
 * room there is on screen. A second frontend on the same motor picks its own words here
 * without touching any logic, and a headless one ignores the codes entirely.
 *
 * Exhaustive by construction — `Record<DrawNotice, string>` means adding a code to the
 * engine fails the typecheck here until it has something to say, in both languages.
 *
 * The first two are Excalidraw's, verbatim from `packages/excalidraw/locales/en.json` and
 * `fr-FR.json` at 1118751f (`bucketfill.noRegion`, `bucketfill.tooComplex`), so that
 * someone moving between the two reads the same sentence for the same situation. The two
 * after them are ours: its bucket closes no gap wider than 6 units and has nothing to say
 * about one (`docs/reference/bucket.md`). The last is ours too: it turns the same row by
 * itself and says nothing (`docs/reference/drawing.md` › Constant and Variable).
 */
export const NOTICE_WORDS: Record<"en" | "fr", Record<DrawNotice, string>> = {
  en: {
    "fill-region-not-closed": "Couldn't find an enclosed region to fill here.",
    "fill-region-too-complex": "This region is too complex to fill.",
    "fill-closed-a-gap": "Closed a gap to fill here. Undo if that is not what you meant.",
    "fill-region-open": "This area is open. Close the gap.",
    "pen-follows-pressure": "Pen found: the line now follows pressure.",
  },
  fr: {
    "fill-region-not-closed": "Impossible de trouver une région à remplir ici.",
    "fill-region-too-complex": "Cette région est trop complexe à remplir.",
    "fill-closed-a-gap": "Un écart a été fermé pour remplir ici. Annulez si ce n'est pas voulu.",
    "fill-region-open": "Cette zone est ouverte. Fermez l'écart.",
    "pen-follows-pressure": "Stylet détecté : le trait suit la pression.",
  },
};

/**
 * What the button of a notice says, for the one that has something to offer: it opens the
 * rows at Pressure. Said in words, "change it in Pressure" sent her to a word that is not on
 * the screen: on a tablet and a phone that row is behind an icon, and there behind More.
 */
export const NOTICE_OFFERS: Record<"en" | "fr", Partial<Record<DrawNotice, string>>> = {
  en: { "pen-follows-pressure": "Change it" },
  fr: { "pen-follows-pressure": "Changer" },
};

/** The words shown: the English, until there is a switch. */
export const NOTICE_OFFER = NOTICE_OFFERS.en;
export const NOTICE_TEXT: Record<DrawNotice, string> = NOTICE_WORDS.en;

/**
 * What a click on something another person holds says, instead of doing nothing: whose
 * it is, and that it comes back on its own. See `engine/peers.rs`.
 */
export function heldNotice(name: string | undefined): string {
  return `${name?.trim() || "Someone"} is working on this — it is theirs until they let go.`;
}
