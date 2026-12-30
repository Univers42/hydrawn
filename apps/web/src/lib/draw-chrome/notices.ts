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
 * someone moving between the two reads the same sentence for the same situation. The rest
 * are ours: its bucket closes no gap wider than 6 units and has nothing to say about one,
 * and nothing there is held by one person at a time (`docs/reference/bucket.md`); and it
 * turns the pen's row by itself and says nothing (`docs/reference/drawing.md` › Constant and
 * Variable).
 */
export const NOTICE_WORDS: Record<"en" | "fr", Record<DrawNotice, string>> = {
  en: {
    "fill-region-not-closed": "Couldn't find an enclosed region to fill here.",
    "fill-region-too-complex": "This region is too complex to fill.",
    "fill-closed-a-gap": "Closed a gap to fill here. Undo if that is not what you meant.",
    "fill-region-open": "This area is open. Close the gap.",
    "fill-held": "Someone else is working on this. Fill it once they let go.",
    "pen-follows-pressure": "Pen found: the line now follows pressure.",
    "piece-taken-back": "Next piece taken back. What you draw joins the piece before.",
    "piece-asked-again": "Next piece again. What you draw begins it.",
  },
  fr: {
    "fill-region-not-closed": "Impossible de trouver une région à remplir ici.",
    "fill-region-too-complex": "Cette région est trop complexe à remplir.",
    "fill-closed-a-gap": "Un écart a été fermé pour remplir ici. Annulez si ce n'est pas voulu.",
    "fill-region-open": "Cette zone est ouverte. Fermez l'écart.",
    "fill-held": "Quelqu'un travaille dessus. Remplissez quand la place est libre.",
    "pen-follows-pressure": "Stylet détecté : le trait suit la pression.",
    "piece-taken-back": "Morceau suivant annulé. Ce que vous dessinez s'ajoute au précédent.",
    "piece-asked-again": "Morceau suivant rétabli. Ce que vous dessinez le commence.",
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
 * What a tab older than the site says once it has stopped editing
 * (`board/ReloadNotice.svelte`), and what a tab that goes on says of someone in its room
 * whose version is another.
 */
export interface ReloadWords {
  sentence: string;
  /** In its place, once Reload has brought the same version back. */
  notYet: string;
  button: string;
  /** Under it, while what she did last is on its way: Reload waits for it. */
  saving: string;
  /** Under it, when that failed and is being tried again. */
  retrying: string;
  /** Under it, when that was refused for good. */
  notSaved: string;
  /** Under it, when this browser had no room for the recording that was under way. */
  recordingNotKept: string;
  download: string;
  /** Under it, of a voice that was being recorded and could not go on its scene. */
  voiceKept: string;
  /** Said to the newer tab, once, when what somebody draws is not taken from their tab. */
  olderPeer: string;
  /** Said once by a tab the site says is current, of a version that is not out yet. */
  newerPeer: string;
}

export const RELOAD_WORDS: Record<"en" | "fr", ReloadWords> = {
  en: {
    sentence: "This tab is older than the app. Reload to edit.",
    notYet:
      "This tab is older than the app, and the new version is not here yet. Try again in a minute.",
    button: "Reload",
    saving: "Saving what you did…",
    retrying: "Your last changes are not saved yet. Trying again.",
    notSaved: "Your last changes could not be saved.",
    recordingNotKept: "There was no room to keep your recording. Download it before you reload.",
    download: "Download",
    voiceKept:
      "Your voice is kept in this browser. After you reload, you can put it back on its scene.",
    olderPeer:
      "Someone here has an older tab open, and what they draw does not reach you. Ask them to reload.",
    newerPeer:
      "Someone here is using a version of the app that is not out yet. What they draw does not reach you live, and what you draw does not reach them live.",
  },
  fr: {
    sentence: "Cet onglet est plus ancien que l'application. Rechargez la page pour modifier.",
    notYet:
      "Cet onglet est plus ancien que l'application, et la nouvelle version n'est pas encore là. Réessayez dans une minute.",
    button: "Recharger",
    saving: "Enregistrement de votre travail…",
    retrying: "Vos dernières modifications ne sont pas encore enregistrées. Nouvel essai en cours.",
    notSaved: "Vos dernières modifications n'ont pas pu être enregistrées.",
    recordingNotKept:
      "Il n'y avait plus de place pour garder votre vidéo. Téléchargez-la avant de recharger.",
    download: "Télécharger",
    voiceKept:
      "Votre voix est gardée dans ce navigateur. Après avoir rechargé, vous pourrez la remettre sur sa scène.",
    olderPeer:
      "Quelqu'un ici a un onglet plus ancien, et ce qu'il dessine ne vous parvient pas. Demandez-lui de recharger la page.",
    newerPeer:
      "Quelqu'un ici utilise une version de l'application qui n'est pas encore sortie. Ce qu'il dessine ne vous parvient pas en direct, et ce que vous dessinez ne lui parvient pas en direct.",
  },
};

/**
 * The reload words for a browser's language: French for any French, else the English. The
 * only words here that follow the browser before there is a switch, because they are the
 * ones that stop a person: she cannot go on without having read them.
 */
export function reloadWords(language: string | undefined): ReloadWords {
  return RELOAD_WORDS[/^fr\b/i.test(language ?? "") ? "fr" : "en"];
}

/**
 * What a click on something another person holds says, instead of doing nothing: whose
 * it is, and that it comes back on its own. See `engine/peers.rs`.
 */
export function heldNotice(name: string | undefined): string {
  return `${name?.trim() || "Someone"} is working on this — it is theirs until they let go.`;
}
