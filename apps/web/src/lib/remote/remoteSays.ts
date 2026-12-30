/** Which sentence the phone shows, and in what order one goes ahead of another. */
import { wordsFor } from "../draw-chrome/wordsFor.ts";
import type { PhoneState } from "./remotePhone.ts";
import { REMOTE_WORDS_EN, REMOTE_WORDS_FR, type RemoteWords } from "./remoteWords.ts";

export const REMOTE_WORDS: RemoteWords = wordsFor(REMOTE_WORDS_EN, REMOTE_WORDS_FR);

type Remote = Extract<PhoneState, { at: "remote" }>;

/** The whole page's sentence, in every state but the remote itself. */
export function phoneSays(state: Exclude<PhoneState, Remote>, words: RemoteWords): string {
  switch (state.at) {
    case "connecting":
      return words.phone.connecting;
    case "nobody":
      return state.known ? words.phone.gone : words.phone.nobody;
    case "number":
      return words.phone.type;
    case "over":
      return words.phone.over[state.why];
  }
}

/** The line over the notes: the first thing that is not as it should be, or null. */
export function remoteLine(state: Remote, words: RemoteWords, now: number): string | null {
  const { phone } = words;
  if (state.link === "gone") return phone.gone;
  if (state.link === "lost") return phone.lost;
  if (state.show === "off") return phone.off(clockText(state.until - now));
  if (state.show === "busy") return phone.busy;
  if (state.late) return state.late === "late" ? phone.late : phone.slow;
  return state.blank ? phone.blank : null;
}

/** "1:52", and "1:02:05" past the hour. */
export function clockText(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const two = (value: number): string => String(value).padStart(2, "0");
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}
