import { wordsFor } from "../draw-chrome/wordsFor.ts";

/** What the chat says, in the interface's two languages (`wordsFor.ts`). */
export const CHAT_WORDS = wordsFor(
  {
    tooLong: (over: number): string =>
      `${over} ${over === 1 ? "character" : "characters"} too many: a message holds 2,000.`,
  },
  {
    tooLong: (over: number): string =>
      `${over} ${over === 1 ? "caractère" : "caractères"} de trop : un message en contient 2 000.`,
  },
);
