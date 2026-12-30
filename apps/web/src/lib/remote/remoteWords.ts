/**
 * Every word of the phone remote, on the big screen and on the phone, in English and in
 * French. `RemoteWords` is the shape; a language that lacks a word does not compile. Which
 * of the two is read is `remoteSays.ts` › `REMOTE_WORDS`: this imports nothing, so a browser
 * spec reads the same words.
 */

/** Why a phone is no longer the remote. */
type Why = "taken" | "replaced" | "closed" | "ended" | "update" | "silent" | "unused";

export interface RemoteWords {
  /** The menu's row, the palette's command and the card's name. */
  open: string;
  /** The menu's row while a phone is connected and no show is on. */
  still: string;
  /** The header's word, in the same two minutes. */
  chip: string;
  bar: { here: string; quiet: string };
  card: {
    share: string;
    shareNow: string;
    sharing: string;
    shareFailed: string;
    tryAgain: string;
    notNow: string;
    making: string;
    scan: string;
    type: string;
    /** The box's name. */
    box: string;
    /** The picture of the code, for a screen reader. */
    qr: string;
    what: string;
    /** How many phones show a number now. */
    waiting: (phones: number) => string;
    wrong: (digits: string) => string;
    unreached: string;
    crowded: string;
    expired: string;
    newCode: string;
    chosen: string;
    connected: string;
    quiet: string;
    after: string;
    another: string;
    disconnect: string;
    present: string;
    close: string;
  };
  phone: {
    title: string;
    noCode: string;
    cannotSeal: string;
    connecting: string;
    type: string;
    nobody: string;
    gone: string;
    /** The same where there is no room for it: a small phone, or one on its side. */
    goneShort: string;
    lost: string;
    on: string;
    /** `left`: "1:52". */
    off: (left: string) => string;
    busy: string;
    blank: string;
    late: string;
    slow: string;
    over: Record<Why, string>;
    scanAgain: string;
    next: string;
    prev: string;
    slide: (at: number, of: number) => string;
    notes: string;
    noNotes: string;
    /** The time's name, for a screen reader. */
    time: string;
    end: string;
    endAsk: string;
    keepGoing: string;
    keepOn: string;
  };
}

export const REMOTE_WORDS_EN: RemoteWords = {
  open: "Present from your phone",
  still: "Your phone is still connected",
  chip: "Phone connected",
  bar: { here: "Phone: connected", quiet: "Phone: not answering" },
  card: {
    share:
      "To use your phone, this drawing is shared live first. A sealed copy is put online; " +
      "only people with its link can open it. Whoever has that link can also change it, and " +
      "it stays online after the presentation.",
    shareNow: "Share live",
    sharing: "Sharing…",
    shareFailed: "It could not be shared. Check your connection.",
    tryAgain: "Try again",
    notNow: "Not now",
    making: "Making a code…",
    scan: "Scan this code with your phone's camera.",
    type: "Type the number your phone shows.",
    box: "The number on your phone",
    qr: "Code to scan with your phone",
    what:
      "Your phone gets the slide number, your notes and the time. " +
      "Sealed: no server can read them.",
    waiting: (phones) =>
      phones === 1 ? "A phone is waiting for its number." : `${phones} phones are waiting.`,
    wrong: (digits) => `No phone shows ${digits}. Look again.`,
    unreached: "No connection. Trying again…",
    crowded: "Too many phones have used this code.",
    expired: "This code has expired.",
    newCode: "New code",
    chosen: "Your phone is connected",
    connected: "Your phone is connected.",
    quiet: "Your phone is not answering. Unlock it, or use another one.",
    after: "Your phone is still connected, for two minutes after the presentation.",
    another: "Use another phone",
    disconnect: "Disconnect",
    present: "Present",
    close: "Close",
  },
  phone: {
    title: "Remote",
    noCode:
      "Open this page by scanning the code on the big screen: main menu, " +
      "Present from your phone.",
    cannotSeal: "This address cannot be used as a remote. Scan the code on the big screen again.",
    connecting: "Connecting…",
    type: "Type this number on the big screen",
    nobody:
      "Nobody is answering this code. On the big screen, press Present from your phone for a " +
      "new one, or Use another phone if one is connected already.",
    gone:
      "The big screen is not answering. Still trying. If its page was closed or reloaded, " +
      "press Present from your phone there and scan again.",
    goneShort: "No answer. Still trying. Page reloaded there? Scan again.",
    lost: "Reconnecting…",
    on: "Connected",
    off: (left) =>
      `The presentation has ended. Press Present on the big screen to go on. ` +
      `This phone stays connected for ${left}.`,
    busy: "A video is being made on the big screen. The remote is back when it is done.",
    blank: "The big screen is blank. Next brings the slide back.",
    late: "That press came too late and was not used.",
    slow: "The connection is too slow. Use the keyboard.",
    over: {
      taken: "Another phone was chosen.",
      replaced: "Another phone has the remote now.",
      closed: "Disconnected on the big screen.",
      ended: "The presentation has ended.",
      update: "Reload this page: the big screen runs another version.",
      silent: "The big screen has not answered for half an hour.",
      unused: "This code was closed on the big screen.",
    },
    scanAgain: "To use this phone again, scan a new code.",
    next: "Next",
    prev: "Previous",
    slide: (at, of) => `Slide ${at} of ${of}`,
    notes: "Notes",
    noNotes: "No notes for this slide.",
    time: "Time since the start",
    end: "End",
    endAsk: "End the presentation?",
    keepGoing: "Keep going",
    keepOn: "Keep your phone from locking.",
  },
};

export const REMOTE_WORDS_FR: RemoteWords = {
  open: "Présenter depuis votre téléphone",
  still: "Votre téléphone est encore connecté",
  chip: "Téléphone connecté",
  bar: { here: "Téléphone : connecté", quiet: "Téléphone : ne répond pas" },
  card: {
    share:
      "Pour utiliser votre téléphone, ce dessin est d'abord partagé en direct. Une copie " +
      "scellée est mise en ligne ; seules les personnes qui ont son lien peuvent l'ouvrir. Qui a " +
      "ce lien peut aussi le modifier, et il reste en ligne après la présentation.",
    shareNow: "Partager en direct",
    sharing: "Partage en cours…",
    shareFailed: "Le partage n'a pas marché. Vérifiez votre connexion.",
    tryAgain: "Réessayer",
    notNow: "Pas maintenant",
    making: "Préparation du code…",
    scan: "Scannez ce code avec l'appareil photo de votre téléphone.",
    type: "Tapez le numéro affiché sur votre téléphone.",
    box: "Le numéro affiché sur votre téléphone",
    qr: "Code à scanner avec votre téléphone",
    what:
      "Votre téléphone reçoit le numéro de la diapositive, vos notes et le temps. " +
      "Tout est scellé : aucun serveur ne peut les lire.",
    waiting: (phones) =>
      phones === 1 ? "Un téléphone attend son numéro." : `${phones} téléphones attendent.`,
    wrong: (digits) => `Aucun téléphone n'affiche ${digits}. Regardez encore.`,
    unreached: "Pas de connexion. Nouvel essai…",
    crowded: "Trop de téléphones ont utilisé ce code.",
    expired: "Ce code a expiré.",
    newCode: "Nouveau code",
    chosen: "Votre téléphone est connecté",
    connected: "Votre téléphone est connecté.",
    quiet: "Votre téléphone ne répond pas. Déverrouillez-le, ou prenez-en un autre.",
    after: "Votre téléphone reste connecté deux minutes après la présentation.",
    another: "Prendre un autre téléphone",
    disconnect: "Déconnecter",
    present: "Présenter",
    close: "Fermer",
  },
  phone: {
    title: "Télécommande",
    noCode:
      "Ouvrez cette page en scannant le code sur le grand écran : menu principal, " +
      "Présenter depuis votre téléphone.",
    cannotSeal:
      "Cette adresse ne peut pas servir de télécommande. Scannez encore le code du grand écran.",
    connecting: "Connexion…",
    type: "Tapez ce numéro sur le grand écran",
    nobody:
      "Personne ne répond à ce code. Sur le grand écran, choisissez Présenter depuis votre " +
      "téléphone pour en avoir un nouveau, ou Prendre un autre téléphone s'il y en a déjà un.",
    gone:
      "Le grand écran ne répond pas. On continue d'essayer. Si sa page a été fermée ou " +
      "rechargée, choisissez-y Présenter depuis votre téléphone et scannez de nouveau.",
    goneShort: "Pas de réponse. On essaie encore. Page rechargée ? Scannez de nouveau.",
    lost: "Reconnexion…",
    on: "Connecté",
    off: (left) =>
      `La présentation est finie. Pour continuer, choisissez Présenter sur le grand écran. ` +
      `Ce téléphone reste connecté ${left}.`,
    busy: "Une vidéo est en cours sur le grand écran. La télécommande revient après.",
    blank: "Le grand écran est masqué. Suivant fait revenir la diapositive.",
    late: "Cet appui est arrivé trop tard et n'a pas servi.",
    slow: "La connexion est trop lente. Utilisez le clavier.",
    over: {
      taken: "Un autre téléphone a été choisi.",
      replaced: "Un autre téléphone a pris la télécommande.",
      closed: "Déconnecté sur le grand écran.",
      ended: "La présentation est finie.",
      update: "Rechargez cette page : le grand écran a une autre version.",
      silent: "Le grand écran n'a pas répondu depuis une demi-heure.",
      unused: "Ce code a été fermé sur le grand écran.",
    },
    scanAgain: "Pour reprendre ce téléphone, scannez un nouveau code.",
    next: "Suivant",
    prev: "Précédent",
    slide: (at, of) => `Diapositive ${at} sur ${of}`,
    notes: "Notes",
    noNotes: "Pas de notes pour cette diapositive.",
    time: "Temps depuis le début",
    end: "Terminer",
    endAsk: "Terminer la présentation ?",
    keepGoing: "Continuer",
    keepOn: "Empêchez votre téléphone de se verrouiller.",
  },
};
