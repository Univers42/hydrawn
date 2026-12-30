/**
 * What is said when a drawing could not be shared, in one place, in English and in French,
 * so the translation layer can take them all at once. (The header's line about the online
 * copy is `status.ts`, older than this and still in English only.)
 *
 * `ShareWords` is the shape; a language that lacks a word does not compile. Components read
 * `SHARE_WORDS`, which is the English until there is a switch.
 */

export interface ShareWords {
  /**
   * The drawing is more than a shared one holds. `voices` is what its voices weigh, or
   * `null` when it has none: with one, they are most of what there is to take away.
   */
  tooLarge: (cap: string, voices: string | null) => string;
}

export const SHARE_WORDS_EN: ShareWords = {
  tooLarge: (cap, voices) =>
    `This drawing is over the ${cap} a shared drawing holds, so it was not shared. ${
      voices === null
        ? "Remove a picture"
        : `Its voices come to ${voices}. Remove a voice or a picture`
    }, then share it again. Nothing is lost: it is all still on this device.`,
};

export const SHARE_WORDS_FR: ShareWords = {
  tooLarge: (cap, voices) =>
    `Ce dessin dépasse les ${cap} qu'un dessin partagé peut contenir : il n'a pas été partagé. ${
      voices === null
        ? "Retirez une image"
        : `Ses voix pèsent ${voices}. Retirez une voix ou une image`
    }, puis partagez-le de nouveau. Rien n'est perdu : tout est encore sur cet appareil.`,
};

/** The words the components show: English, until the language switch is built. */
export const SHARE_WORDS: ShareWords = SHARE_WORDS_EN;
