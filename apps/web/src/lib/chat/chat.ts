import { cleanColor, cleanName } from "../realtime/collabProfile.ts";

/**
 * The room's chat: what a message is, what a peer's message is allowed to be, and how two
 * browsers that heard different things come to hold the same conversation.
 *
 * There is no server that keeps a chat (`mode.ts`). A message is one sealed frame on the
 * live link a shared drawing already has, relayed blind like every other; the history is
 * what each browser heard and kept (`chatStore.ts`), and a newcomer is brought up to date
 * by the people already there, the way they are brought the scene
 * (`docs/reference/architecture.md` › "Live").
 *
 * No oracle: Excalidraw has no chat. Pure on purpose — every rule here is a unit test.
 *
 * Approximation, stated once: messages are ordered by the **sender's** clock, since there
 * is no server to stamp them. Two people whose clocks disagree by a minute can see two
 * messages sent a few seconds apart in the other order. A clock that runs ahead cannot
 * post from the future — a received time is capped at the receiver's own now — and the
 * order is the same on every side, which is the property a conversation needs.
 */

export interface ChatMessage {
  /** Unique in the room: what makes a message heard twice one message. */
  id: string;
  /**
   * Who wrote it, steadier than the live link's per-page client id: a random id this
   * browser keeps, so her own messages are still hers after a reload. Never a name.
   */
  author: string;
  /** The name and colour its author had when it was sent. */
  name: string;
  color: string;
  text: string;
  /** When it was sent, by its sender's clock, in milliseconds. */
  at: number;
}

/** In characters. A message is a remark, not a document; and one must fit a frame. */
export const MAX_CHAT_TEXT = 2000;
/** How much of a room's talk one browser keeps for one drawing. */
export const MAX_HISTORY = 500;
/** How many messages a newcomer is sent, at most. */
export const SYNC_MESSAGES = 100;
/**
 * And at most this many bytes of JSON. The relay drops a frame over 64 KiB after sealing,
 * and sealing writes the bytes as base64, which is a third larger: 40,000 bytes of JSON
 * seal to about 54,000.
 */
export const SYNC_BYTES = 40_000;

const MAX_ID = 64;
const FALLBACK_COLOR = "#868e96";
const FALLBACK_NAME = "Someone";

const clip = (value: string, characters: number): string =>
  Array.from(value).slice(0, characters).join("");

/** How much of a message the word of it by the Chat button holds, in characters. */
const FIRST_WORDS = 80;

/** The start of a message on one line, for a glance. */
export function firstWords(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  const start = clip(line, FIRST_WORDS);
  return start === line ? line : `${start.trimEnd()}…`;
}

/**
 * What is in the box, as far as sending it goes. Too long is said and not cut: a paste that
 * lost its end without a word would be sent as if it were whole.
 */
export function draftFacts(draft: string): { sendable: boolean; over: number } {
  const length = Array.from(draft.trim()).length;
  const over = Math.max(0, length - MAX_CHAT_TEXT);
  return { sendable: length > 0 && over === 0, over };
}

/** What she typed, as a message to send — or null when there is nothing to send. */
export function composeChatMessage(
  typed: string,
  who: { author: string; name: string; color: string },
  now: number,
  id: string,
): ChatMessage | null {
  const text = clip(typed.trim(), MAX_CHAT_TEXT);
  if (!text) return null;
  return { id, author: who.author, name: who.name, color: who.color, text, at: now };
}

/**
 * A message as a peer sent it, made safe to keep and to show — or null when it is not one.
 * Everything is read as untrusted: the room's key keeps strangers out, not mistakes, and a
 * name goes into the page and a colour into a style.
 */
export function cleanChatMessage(raw: unknown, now: number): ChatMessage | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const { id, author, name, color, text, at } = raw as Record<string, unknown>;
  if (typeof id !== "string" || id === "") return null;
  if (typeof text !== "string" || typeof at !== "number" || !Number.isFinite(at)) return null;
  const said = clip(text.trim(), MAX_CHAT_TEXT);
  if (!said) return null;
  return {
    id: id.slice(0, MAX_ID),
    author: typeof author === "string" ? author.slice(0, MAX_ID) : "",
    name: cleanName(name) || FALLBACK_NAME,
    color: cleanColor(color, FALLBACK_COLOR),
    text: said,
    at: Math.min(at, now),
  };
}

const inOrder = (a: ChatMessage, b: ChatMessage): number =>
  a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * `history` with whatever of `incoming` it did not have, in order, the newest
 * `MAX_HISTORY` kept. The same list back, by identity, when nothing was new.
 */
export function mergeChat(
  history: readonly ChatMessage[],
  incoming: readonly ChatMessage[],
): readonly ChatMessage[] {
  const known = new Set(history.map((message) => message.id));
  const fresh: ChatMessage[] = [];
  for (const message of incoming) {
    if (known.has(message.id)) continue;
    known.add(message.id);
    fresh.push(message);
  }
  if (fresh.length === 0) return history;
  return [...history, ...fresh].sort(inOrder).slice(-MAX_HISTORY);
}

/** What a newcomer is sent: the newest messages that fit one frame, oldest first. */
export function syncSlice(history: readonly ChatMessage[]): ChatMessage[] {
  const encoder = new TextEncoder();
  const slice: ChatMessage[] = [];
  // `[` and `]`, then each message and the comma before it.
  let bytes = 2;
  for (let i = history.length - 1; i >= 0 && slice.length < SYNC_MESSAGES; i--) {
    const size = encoder.encode(JSON.stringify(history[i])).length + 1;
    if (bytes + size > SYNC_BYTES) break;
    bytes += size;
    slice.push(history[i]!);
  }
  return slice.reverse();
}
