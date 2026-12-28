import type { ChatMessage } from "./chat.ts";
import { chatAuthor, idbChatStore, type ChatStore } from "./chatStore.ts";
import { ChatSession, type ChatState } from "./session.ts";

/**
 * The chat session over the real browser: IndexedDB, localStorage, the clock. The one
 * place those globals are named, so `session.ts` stays testable in node — this file is
 * only the plugs, as `recording/boardRecording.ts` is.
 */

/** The one store a page has: the gallery deletes through it what the board kept. */
let shared: ChatStore | null = null;

export function chatStore(): ChatStore {
  shared ??= idbChatStore(globalThis.indexedDB);
  return shared;
}

/**
 * `randomUUID` needs a secure context; a board opened over plain http on a LAN has none.
 * An id only has to be unique in one room, which 96 random bits are.
 */
function randomId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function browserChatSession(options: {
  slug: () => string;
  who: () => { name: string; color: string };
  send: (message: ChatMessage) => void;
  sendSync: (to: string, messages: ChatMessage[]) => void;
  onChange: (state: ChatState) => void;
}): ChatSession {
  let storage: Storage | null = null;
  try {
    storage = localStorage;
  } catch {
    // A browser that blocks storage: the author id is the page's own.
  }
  return new ChatSession({
    store: chatStore(),
    author: chatAuthor(storage, randomId),
    now: () => Date.now(),
    newId: randomId,
    ...options,
  });
}
