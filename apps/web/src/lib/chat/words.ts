import { wordsFor } from "../draw-chrome/wordsFor.ts";

/** What the chat says, in the interface's two languages (`wordsFor.ts`). */
export const CHAT_WORDS = wordsFor(
  {
    title: "Chat",
    button: (unread: number): string =>
      unread === 0 ? "Chat" : `Chat, ${unread} unread ${unread === 1 ? "message" : "messages"}`,
    shortcut: "Chat with the people here",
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
    tooLong: (over: number): string =>
      `${over} ${over === 1 ? "caractère" : "caractères"} de trop : un message en contient 2 000.`,
  },
);
