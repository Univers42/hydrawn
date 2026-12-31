import { firstWords } from "./chat.ts";
import { unreadBadge } from "./chatButton.ts";
import { keepNotify, readNotify } from "./preferences.ts";
import { CHAT_WORDS } from "./words.ts";

/**
 * A message that arrives while its tab is not the one in front: the count in the tab's
 * title, and — only once she has asked for it — a notification of the system's.
 *
 * There is no server to push anything: both are this page's own doing, and end with it.
 */

/** The tab's title, with how much of the chat is unread while she is in another tab. */
export function titleWhileAway(title: string, unreadAway: number): string {
  return unreadAway > 0 ? `(${unreadBadge(unreadAway)}) ${title}` : title;
}

export interface Notice {
  title: string;
  body: string;
}

/**
 * What a notification says. Of a private message, only whose it is: it shows on a locked
 * screen, over somebody's shoulder, and stays in the system's own list of them.
 */
export function noticeOf(message: { name: string; text: string }, isPrivate: boolean): Notice {
  return isPrivate
    ? { title: CHAT_WORDS.privateFrom(message.name), body: "" }
    : { title: message.name, body: firstWords(message.text) };
}

/** The switch: on, off, or not hers to turn — the browser refused, or has none to show. */
export type NoticeSwitch = "on" | "off" | "refused" | "impossible";

/** The browser's notifications, as far as this needs them. */
export interface SystemNotices {
  permission: () => string;
  /** Asks her, in the browser's own words. Only ever from a press. */
  ask: () => Promise<unknown>;
  /** Shows one, in place of the last of the same conversation. Throws where it cannot. */
  show: (notice: Notice, talk: string) => void;
}

export class AwayNotices {
  private wanted: boolean;
  /** Making one failed: a browser that grants them and then has none (Chrome on a phone). */
  private broken = false;

  constructor(
    private readonly deps: {
      system: SystemNotices | null;
      storage: Pick<Storage, "getItem" | "setItem"> | null;
    },
  ) {
    this.wanted = readNotify(deps.storage);
  }

  get state(): NoticeSwitch {
    const { system } = this.deps;
    if (!system || this.broken) return "impossible";
    const permission = system.permission();
    if (permission === "denied") return "refused";
    return this.wanted && permission === "granted" ? "on" : "off";
  }

  /** She pressed the switch. The first time, the browser asks her as well. */
  async turn(on: boolean): Promise<void> {
    const { system, storage } = this.deps;
    if (on && system && system.permission() === "default") await system.ask();
    this.wanted = on && system?.permission() === "granted";
    keepNotify(storage, this.wanted);
  }

  /** `message` arrived in `talk` while she was away. */
  tell(talk: string, message: { name: string; text: string }, isPrivate: boolean): void {
    if (this.state !== "on") return;
    try {
      this.deps.system?.show(noticeOf(message, isPrivate), talk);
    } catch {
      this.broken = true;
    }
  }
}
