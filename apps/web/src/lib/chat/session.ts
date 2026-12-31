import {
  cleanChatMessage,
  composeChatMessage,
  firstWords,
  mergeChat,
  syncSlice,
  type ChatMessage,
} from "./chat.ts";

/**
 * One drawing's chat for as long as the page is open: what the panel's Chat section shows,
 * and the only thing that touches the live link on its behalf. Nothing of it is stored
 * (`leftovers.ts`): the room's talk is the memory of the people in it, who tell it to
 * whoever comes.
 *
 * A plain class that reports through one callback, like `recording/session.ts`, so the
 * component is a view and every path — a peer's junk, a lost link, a newcomer — is a unit
 * test. The live link is handed in as two functions; this never sees a socket.
 */

/** How long a word of a message stays by the Chat button. */
export const PREVIEW_MS = 6_000;

/** A message that has just arrived while the chat was not on screen: who, and its start. */
export interface ChatPreview {
  id: string;
  name: string;
  color: string;
  words: string;
}

export interface ChatState {
  /** Whether there is a room to talk in: a shared drawing with a live link. */
  available: boolean;
  messages: readonly ChatMessage[];
  /** Messages heard while the chat was not on screen. */
  unread: number;
  /** The last thing heard and not seen, for {@link PREVIEW_MS}. */
  preview: ChatPreview | null;
  /** Up, or what she writes waits: for the first time ("opening"), or lost since ("down"). */
  link: "opening" | "up" | "down";
  /** Nobody else is here — said once the room has had its time to answer. */
  alone: boolean;
}

/** Someone in the room, as the live link knows them. */
export interface PersonHere {
  id: string;
  name: string;
  color: string;
}

/**
 * How long the room has to answer someone who has just joined, or whose link is back, before
 * an empty room is called one: longer than the slowest answer (`presenceReplyDelay`).
 */
export const SETTLE_MS = 4_000;

export interface ChatDeps {
  /** This tab's author id (`leftovers.ts` › `chatAuthor`). */
  author: string;
  /** Her name and colour in the room, as they are now. */
  who: () => { name: string; color: string };
  now: () => number;
  newId: () => string;
  /** Sends one message to the room. */
  send: (message: ChatMessage) => void;
  /** Sends a newcomer what was said before they came. */
  sendSync: (to: string, messages: ChatMessage[]) => void;
  onChange: (state: ChatState) => void;
  /** A timer, and letting it go: handed in so a test does not wait. */
  later: (ms: number, run: () => void) => unknown;
  cancel: (timer: unknown) => void;
}

export class ChatSession {
  private state: ChatState = {
    available: false,
    messages: [],
    unread: 0,
    preview: null,
    link: "opening",
    alone: false,
  };
  private people: readonly PersonHere[] = [];
  /** The room is still answering: who is missing from it is not known yet. */
  private settling: unknown = null;
  private previewTimer: unknown = null;
  /** Whether the chat is on screen: what is heard while it is, is read. */
  private reading = false;

  constructor(private readonly deps: ChatDeps) {}

  get current(): ChatState {
    return this.state;
  }

  /** Whether `message` is this browser's own — for which side of the list it sits on. */
  isOwn(message: ChatMessage): boolean {
    return message.author === this.deps.author;
  }

  private set(patch: Partial<ChatState>): void {
    this.state = { ...this.state, ...patch };
    this.deps.onChange(this.state);
  }

  /** The drawing gained or lost its live link. */
  setAvailable(available: boolean): void {
    if (available !== this.state.available) this.set({ available });
  }

  /** Who else is in the room now. */
  setPeople(people: readonly PersonHere[]): void {
    // Told at every shape somebody else moves (`onPeerState`), and seldom anything new here.
    if (JSON.stringify(people) === JSON.stringify(this.people)) return;
    this.people = people;
    this.tellRoom();
  }

  /** The live link came up or went down. Down, it knows of nobody: that is not their leaving. */
  setLink(up: boolean): void {
    if (this.settling !== null) this.deps.cancel(this.settling);
    this.settling = null;
    if (up) {
      this.settling = this.deps.later(SETTLE_MS, () => {
        this.settling = null;
        this.tellRoom();
      });
    }
    const lost = this.state.link === "opening" ? "opening" : "down";
    this.state = { ...this.state, link: up ? "up" : lost };
    this.tellRoom();
  }

  private tellRoom(): void {
    const answered = this.state.link === "up" && this.settling === null;
    this.set({ alone: answered && this.people.length === 0 });
  }

  /** The chat came on screen, or left it. On screen, nothing is unread. */
  setReading(reading: boolean): void {
    this.reading = reading;
    if (!reading) return;
    this.stopPreview();
    if (this.state.unread > 0 || this.state.preview) this.set({ unread: 0, preview: null });
  }

  private stopPreview(): void {
    if (this.previewTimer !== null) this.deps.cancel(this.previewTimer);
    this.previewTimer = null;
  }

  /** A word of `message` by the button, in place of the one before it, for a while. */
  private previewOf({ id, name, color, text }: ChatMessage): ChatPreview {
    this.stopPreview();
    this.previewTimer = this.deps.later(PREVIEW_MS, () => {
      this.previewTimer = null;
      this.set({ preview: null });
    });
    return { id, name, color, words: firstWords(text) };
  }

  /** The page is going: nothing is left waiting. */
  dispose(): void {
    this.stopPreview();
    if (this.settling !== null) this.deps.cancel(this.settling);
    this.settling = null;
  }

  /** Adds what is new of `incoming`; returns exactly the messages that were new. */
  private take(incoming: readonly ChatMessage[]): ChatMessage[] {
    const before = new Set(this.state.messages.map((message) => message.id));
    const merged = mergeChat(this.state.messages, incoming);
    if (merged === this.state.messages) return [];
    const fresh = merged.filter((message) => !before.has(message.id));
    this.state = { ...this.state, messages: merged };
    return fresh;
  }

  /** Sends what she typed. False when there was nothing to send, or nobody to send it to. */
  say(typed: string): boolean {
    if (!this.state.available) return false;
    const message = composeChatMessage(
      typed,
      { author: this.deps.author, ...this.deps.who() },
      this.deps.now(),
      this.deps.newId(),
    );
    if (!message) return false;
    this.take([message]);
    this.deps.onChange(this.state);
    this.deps.send(message);
    return true;
  }

  /** A message from the room, as it arrived. Junk is dropped; a repeat changes nothing. */
  hear(raw: unknown): void {
    const message = cleanChatMessage(raw, this.deps.now());
    if (!message) return;
    const fresh = this.take([message]);
    if (fresh.length === 0) return;
    if (this.reading) this.set({ unread: 0 });
    else this.set({ unread: this.state.unread + fresh.length, preview: this.previewOf(message) });
  }

  /**
   * What was said before she came, from someone already there. It fills the history in and
   * is not counted as unread: it is the past, not something that just happened.
   */
  hearSync(raw: unknown): void {
    if (!Array.isArray(raw)) return;
    const now = this.deps.now();
    const messages = raw.flatMap((entry) => {
      const message = cleanChatMessage(entry, now);
      return message ? [message] : [];
    });
    const fresh = this.take(messages);
    if (fresh.length === 0) return;
    this.deps.onChange(this.state);
  }

  /**
   * Someone joined. `answers`: whether this client is one of those that bring a newcomer
   * up to date (`roomPacing.ts` › `answersJoin`) — everyone in a small room, a few in a
   * crowded one, so a newcomer is not sent a hundred copies of one history.
   */
  joined(clientId: string, answers: boolean): void {
    if (!answers) return;
    const slice = syncSlice(this.state.messages);
    if (slice.length > 0) this.deps.sendSync(clientId, slice);
  }
}
