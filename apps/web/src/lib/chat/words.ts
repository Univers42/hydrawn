import { wordsFor } from "../draw-chrome/wordsFor.ts";

const disputed = (name: string): string =>
  `The room was told that ${name} has a key, and that ${name} has none. Somebody may be speaking for ${name}, so nothing private can be written there.`;
const disputee = (name: string): string =>
  `La salle a entendu que ${name} a une clé, et que ${name} n’en a pas. Quelqu’un parle peut-être à sa place : on ne peut rien y écrire en privé.`;

/** What the chat says, in the interface's two languages (`wordsFor.ts`). */
export const CHAT_WORDS = wordsFor(
  {
    title: "Chat",
    button: (unread: number): string =>
      unread === 0 ? "Chat" : `Chat, ${unread} unread ${unread === 1 ? "message" : "messages"}`,
    shortcut: "Chat with the people here",
    empty: "No messages yet. Say hello to the room.",
    alone: "You are the only one here. Whoever opens the link of this drawing can talk with you.",
    link: {
      up: "",
      opening: "Connecting. What you write is sent as soon as it is done.",
      down: "The connection is lost. What you write is sent when it is back.",
    },
    keptNowhere: "Nothing here is kept. It is gone when everyone has left.",
    conversations: "Conversations",
    everyone: "Everyone",
    tab: (name: string, unread: number, left: boolean, alarm: boolean): string =>
      name +
      (left ? ", has left" : "") +
      (alarm ? ", doubt about the key" : "") +
      (unread === 0 ? "" : `, ${unread} unread ${unread === 1 ? "message" : "messages"}`),
    privately: "privately",
    privateFrom: (name: string): string => `Private message from ${name}`,
    hasLeft: "left",
    menuLeft: (name: string): string => `${name}, has left`,
    unreadElsewhere: (count: number): string => `${count} unread in the other conversations`,
    writePrivately: "Write privately to",
    writeToOneOf: (count: number): string => `Write privately to one of ${count}`,
    message: "Message privately",
    messagePrivately: (name: string): string => `Message ${name} privately`,
    nameToMessage: (name: string): string => `${name}: message privately`,
    older: (names: string): string =>
      `${names} cannot take private messages: the page is from an earlier version.`,
    insecure: (names: string): string =>
      `${names} cannot take private messages: the page was not opened over https.`,
    unable: "This page cannot write privately: browsers allow it only over https.",
    onlyThem: (name: string): string =>
      `Only ${name} can read this. The others here can see that you two write, and when.`,
    check: (name: string): string => `Is it really ${name}?`,
    compare: (name: string): string =>
      `Read these digits to each other. If ${name} has the same ones, nobody is between you.`,
    keyAlarm: {
      another: (name: string): string =>
        `Somebody announced another key for ${name}. This conversation keeps the first one. Compare the digits with ${name} before you write more.`,
      none: disputed,
    },
    keyNotice: {
      another: (name: string): string =>
        `Somebody announced another key for ${name}. Compare the digits with ${name} before you write privately.`,
      none: disputed,
    },
    renamed: (was: string, name: string): string =>
      `${was} is now called ${name}. It is still the same page, with the same key.`,
    renewed: (name: string): string =>
      `The ${name} from before has left. This is a new conversation, with a new key.`,
    firstPrivate: (name: string): string => `Nothing said to ${name} yet.`,
    presence: {
      here: () => "",
      left: (name: string) =>
        `${name} has left. This conversation cannot go on; you can read it until you close the page.`,
      looking: (name: string) => `Looking for ${name}…`,
      "link-down": () => "The connection is lost. You can write when it is back.",
      cannot: (name: string) => `${name} cannot take private messages.`,
    },
    tooLong: (over: number): string =>
      `${over} ${over === 1 ? "character" : "characters"} too many: a message holds 2,000.`,
    receipts: {
      waiting: "Waiting for the link…",
      sent: "Sent",
      received: "Received",
      seen: "Seen",
      gotBy: "Received by",
      seenBy: "Seen by",
      allGot: (later: boolean): string =>
        later ? "Received by everyone who was here" : "Received by everyone here",
      allSeen: (later: boolean): string =>
        later ? "Seen by everyone who was here" : "Seen by everyone here",
      count: (by: string, some: number, total: number): string => `${by} ${some} of ${total}`,
      names: (names: readonly string[]): string => new Intl.ListFormat("en").format(names),
      noWord: (names: string): string => `No word from ${names} yet.`,
      silent: (names: string, count: number): string =>
        count === 1
          ? `${names} has a page from an earlier version, which does not say.`
          : `${names} have pages from an earlier version, which do not say.`,
      nobody: "Nobody else was connected then. Whoever comes while you are here is told it.",
      crowded: "In a room this full it is only counted.",
    },
    tellSeen: "Tell others when I have seen their messages",
    notify: "Notify me when I am away",
    notifyHint: {
      on: "While this tab is open. A private message is announced without its words.",
      off: "While this tab is open.",
      refused: "Your browser refuses them for this site: allow notifications in its settings.",
      impossible: "This browser shows no notifications here.",
    },
  },
  {
    title: "Discussion",
    button: (unread: number): string =>
      unread === 0
        ? "Discussion"
        : `Discussion, ${unread} ${unread === 1 ? "message non lu" : "messages non lus"}`,
    shortcut: "Discuter avec les personnes présentes",
    empty: "Pas encore de message. Dites bonjour.",
    alone: "Vous êtes seul ici. Qui ouvre le lien de ce dessin peut parler avec vous.",
    link: {
      up: "",
      opening: "Connexion en cours. Ce que vous écrivez partira dès qu’elle sera faite.",
      down: "La connexion est perdue. Ce que vous écrivez partira quand elle reviendra.",
    },
    keptNowhere: "Rien n’est gardé ici. Tout disparaît quand tout le monde est parti.",
    conversations: "Conversations",
    everyone: "Tout le monde",
    tab: (name: string, unread: number, left: boolean, alarm: boolean): string =>
      name +
      (left ? ", n’est plus là" : "") +
      (alarm ? ", doute sur la clé" : "") +
      (unread === 0 ? "" : `, ${unread} ${unread === 1 ? "message non lu" : "messages non lus"}`),
    privately: "en privé",
    privateFrom: (name: string): string => `Message privé de ${name}`,
    hasLeft: "n’est plus là",
    menuLeft: (name: string): string => `${name}, n’est plus là`,
    unreadElsewhere: (count: number): string => `${count} non lus dans les autres conversations`,
    writePrivately: "Écrire en privé à",
    writeToOneOf: (count: number): string => `Écrire en privé à l’un des ${count}`,
    message: "Écrire en privé",
    messagePrivately: (name: string): string => `Écrire à ${name} en privé`,
    nameToMessage: (name: string): string => `${name} : écrire en privé`,
    older: (names: string): string =>
      `Pas de message privé pour ${names} : la page est d’une version précédente.`,
    insecure: (names: string): string =>
      `Pas de message privé pour ${names} : la page n’a pas été ouverte en https.`,
    unable:
      "Cette page ne peut pas écrire en privé : les navigateurs ne le permettent qu’en https.",
    onlyThem: (name: string): string =>
      `Seul ${name} peut lire ceci. Les autres voient que vous vous écrivez, et quand.`,
    check: (name: string): string => `Est-ce bien ${name} ?`,
    compare: (name: string): string =>
      `Lisez-vous ces chiffres. Si ${name} a les mêmes, personne n’est entre vous.`,
    keyAlarm: {
      another: (name: string): string =>
        `Quelqu’un a annoncé une autre clé pour ${name}. Cette conversation garde la première. Comparez les chiffres avec ${name} avant d’écrire encore.`,
      none: disputee,
    },
    keyNotice: {
      another: (name: string): string =>
        `Quelqu’un a annoncé une autre clé pour ${name}. Comparez les chiffres avec ${name} avant d’écrire en privé.`,
      none: disputee,
    },
    renamed: (was: string, name: string): string =>
      `${was} s’appelle maintenant ${name}. C’est toujours la même page, avec la même clé.`,
    renewed: (name: string): string =>
      `Le ${name} d’avant est parti. C’est une nouvelle conversation, avec une nouvelle clé.`,
    firstPrivate: (name: string): string => `Rien n’a encore été dit à ${name}.`,
    presence: {
      here: () => "",
      left: (name: string) =>
        `${name} est parti. Cette conversation ne peut pas continuer ; vous pouvez la lire tant que la page est ouverte.`,
      looking: (name: string) => `Recherche de ${name}…`,
      "link-down": () => "La connexion est perdue. Vous pourrez écrire quand elle reviendra.",
      cannot: (name: string) => `${name} ne peut pas recevoir de message privé.`,
    },
    tooLong: (over: number): string =>
      `${over} ${over === 1 ? "caractère" : "caractères"} de trop : un message en contient 2 000.`,
    receipts: {
      waiting: "En attente de la connexion…",
      sent: "Envoyé",
      received: "Reçu",
      seen: "Vu",
      gotBy: "Reçu par",
      seenBy: "Vu par",
      allGot: (later: boolean): string =>
        later ? "Reçu par tous ceux qui étaient là" : "Reçu par tout le monde ici",
      allSeen: (later: boolean): string =>
        later ? "Vu par tous ceux qui étaient là" : "Vu par tout le monde ici",
      count: (by: string, some: number, total: number): string => `${by} ${some} sur ${total}`,
      names: (names: readonly string[]): string => new Intl.ListFormat("fr").format(names),
      noWord: (names: string): string => `Pas encore de nouvelle de ${names}.`,
      silent: (names: string, count: number): string =>
        count === 1
          ? `La page de ${names} est d’une version précédente et ne le dit pas.`
          : `Les pages de ${names} sont d’une version précédente et ne le disent pas.`,
      nobody: "Personne d’autre n’était connecté. Qui vient tant que vous êtes là l’apprend.",
      crowded: "Dans une salle aussi pleine, on ne fait que compter.",
    },
    tellSeen: "Dire aux autres quand j’ai vu leurs messages",
    notify: "Me prévenir quand je suis ailleurs",
    notifyHint: {
      on: "Tant que cet onglet est ouvert. Un message privé est annoncé sans ses mots.",
      off: "Tant que cet onglet est ouvert.",
      refused: "Votre navigateur les refuse pour ce site : autorisez-les dans ses réglages.",
      impossible: "Ce navigateur ne montre pas de notifications ici.",
    },
  },
);
