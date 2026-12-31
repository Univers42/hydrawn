import { randomId } from "../randomId.ts";
import type { ChatMessage } from "./chat.ts";
import type { PrivateBody } from "./pairKey.ts";
import { chatAuthor, forgetKeptChats } from "./leftovers.ts";
import { ChatSession, type ChatState } from "./session.ts";

/**
 * The chat session over the real browser: the tab's storage, the clock and its timers. The
 * one place those globals are named, so `session.ts` stays testable in node.
 */

function storage(kind: "localStorage" | "sessionStorage"): Storage | null {
  try {
    return globalThis[kind];
  } catch {
    // A browser that blocks storage.
    return null;
  }
}

/** Deletes what an earlier version kept of every chat in this browser. */
export function forgetEarlierChats(): Promise<void> {
  return forgetKeptChats(globalThis.indexedDB, storage("localStorage"));
}

export function browserChatSession(options: {
  who: () => { name: string; color: string };
  send: (message: ChatMessage | PrivateBody) => void;
  sendSync: (to: string, messages: ChatMessage[]) => void;
  onChange: (state: ChatState) => void;
  onKeyChanged: (name: string) => void;
}): ChatSession {
  return new ChatSession({
    author: chatAuthor(storage("sessionStorage"), randomId),
    now: () => Date.now(),
    newId: () => randomId(),
    later: (ms, run) => setTimeout(run, ms),
    cancel: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
    ...options,
  });
}
