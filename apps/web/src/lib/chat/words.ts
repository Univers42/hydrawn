import { wordsFor } from "../draw-chrome/wordsFor.ts";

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
    tooLong: (over: number): string =>
      `${over} ${over === 1 ? "character" : "characters"} too many: a message holds 2,000.`,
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
    tooLong: (over: number): string =>
      `${over} ${over === 1 ? "caractère" : "caractères"} de trop : un message en contient 2 000.`,
  },
);
