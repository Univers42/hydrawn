import { randomId } from "../randomId.ts";
import type { ChatMessage } from "./chat.ts";
import type { PrivateBody } from "./pairKey.ts";
import type { KeyAlarm } from "./privateTalks.ts";
import type { Receipt } from "./receipts.ts";
import { chatAuthor, forgetKeptChats } from "./leftovers.ts";
import { ChatSession, type ChatState } from "./session.ts";
import { AwayNotices, type SystemNotices } from "./away.ts";
import { keepTellSeen, readTellSeen } from "./preferences.ts";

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
  send: (message: ChatMessage | PrivateBody | Receipt) => void;
  sendSync: (to: string, messages: ChatMessage[]) => void;
  onChange: (state: ChatState) => void;
  onUnread: (talk: string, message: ChatMessage) => void;
  onKeyAlarm: (name: string, alarm: KeyAlarm) => void;
}): ChatSession {
  const session = new ChatSession({
    author: chatAuthor(storage("sessionStorage"), randomId),
    now: () => Date.now(),
    newId: () => randomId(),
    later: (ms, run) => setTimeout(run, ms),
    cancel: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
    ...options,
  });
  session.setTellSeen(readTellSeen(storage("localStorage")));
  return session;
}

/** Whether the others are told what she has seen, from now on and in this browser. */
export function tellSeen(session: ChatSession, on: boolean): void {
  keepTellSeen(storage("localStorage"), on);
  session.setTellSeen(on);
}

/** The system's notifications. Pressed, one goes to its conversation: `onPress`. */
export function browserNotices(slug: string, onPress: (talk: string) => void): AwayNotices {
  const system: SystemNotices | null =
    typeof Notification === "undefined"
      ? null
      : {
          permission: () => Notification.permission,
          ask: () => Notification.requestPermission(),
          show: ({ title, body }, talk) => {
            const notice = new Notification(title, { body, tag: `hydrawn-chat-${slug}-${talk}` });
            notice.onclick = () => {
              window.focus();
              notice.close();
              onPress(talk);
            };
          },
        };
  return new AwayNotices({ system, storage: storage("localStorage") });
}
