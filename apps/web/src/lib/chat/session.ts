import {
  cleanChatMessage,
  composeChatMessage,
  firstWords,
  mergeChat,
  syncSlice,
  type ChatMessage,
} from "./chat.ts";
import type { ChatStore } from "./chatStore.ts";

/**
 * One drawing's chat, from the box she types in to the history her browser keeps: what
 * the panel's Chat section shows, and the only thing that touches the live link and the
 * store on its behalf.
 *
 * A plain class that reports through one callback, like `recording/session.ts`, so the
 * component is a view and every path — a peer's junk, a full disk, a newcomer — is a unit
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
  /** The last thing worth telling her, until the next action clears it. */
  notice: string | null;
}

export interface ChatDeps {
  store: ChatStore;
  slug: () => string;
  /** This browser's author id (`chatStore.ts` › `chatAuthor`). */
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
    notice: null,
  };
  private previewTimer: unknown = null;
  /** Whether the chat is on screen: what is heard while it is, is read. */
  private reading = false;
  private storing = true;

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

  /** What this browser kept of the drawing's chat. More than it keeps is pruned here. */
  async load(): Promise<void> {
    try {
      const all = await this.deps.store.list(this.deps.slug());
      const kept = mergeChat([], all);
      // Whatever was heard while the store was being read is kept too.
      this.set({ messages: mergeChat(kept, this.state.messages) });
      if (all.length > kept.length) {
        const keep = new Set(kept.map((message) => message.id));
        const gone = all.filter((message) => !keep.has(message.id)).map((message) => message.id);
        await this.deps.store.remove(this.deps.slug(), gone);
      }
    } catch {
      this.storing = false;
    }
  }

  /** The drawing gained or lost its live link. */
  setAvailable(available: boolean): void {
    if (available !== this.state.available) this.set({ available });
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
  }

  private async keep(fresh: readonly ChatMessage[]): Promise<void> {
    if (!this.storing || fresh.length === 0) return;
    try {
      await this.deps.store.add(this.deps.slug(), fresh);
    } catch {
      // The chat goes on; it is just not kept. Said once, not per message.
      this.storing = false;
      this.set({
        notice: "This browser could not keep the chat, so it will be gone when the page closes.",
      });
    }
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
    const fresh = this.take([message]);
    this.deps.onChange(this.state);
    this.deps.send(message);
    void this.keep(fresh);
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
    void this.keep(fresh);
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
    void this.keep(fresh);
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
