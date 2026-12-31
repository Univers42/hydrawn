import {
  cleanChatMessage,
  composeChatMessage,
  firstWords,
  mergeChat,
  syncSlice,
  type ChatMessage,
} from "./chat.ts";
import type { PrivateBody } from "./pairKey.ts";
import { receiptPace } from "../realtime/roomPacing.ts";
import { Deliveries, ReceiptsOwed, cleanReceipt, type Delivery, type Receipt } from "./receipts.ts";
import {
  PrivateTalks,
  type KeyAlarm,
  type Person,
  type PersonRow,
  type PrivateSelf,
  type TalkRow,
} from "./privateTalks.ts";

/**
 * One drawing's chat for as long as the page is open: the room's conversation and the
 * private ones (`privateTalks.ts`), as the panel's Chat section and the button show them,
 * and the only thing that touches the live link on their behalf. Nothing of it is stored
 * (`leftovers.ts`): the room's talk is the memory of the people in it, who tell it to
 * whoever comes; a private one is told to nobody.
 *
 * A plain class that reports through one callback, like `recording/session.ts`, so the
 * component is a view and every path — a peer's junk, a lost link, a newcomer — is a unit
 * test. The live link is handed in as two functions; this never sees a socket.
 */

/** How long a word of a message stays by the Chat button. */
export const PREVIEW_MS = 6_000;

/** The room's own conversation, beside those named by a person's id. No client id is this. */
export const ROOM = "*";

/** A message that has just arrived where she is not looking: who, and its start. */
export interface ChatPreview {
  id: string;
  /** The conversation it is in: {@link ROOM}, or the id of who wrote it privately. */
  talk: string;
  name: string;
  color: string;
  words: string;
}

export interface ChatState {
  /** Whether there is a room to talk in: a shared drawing with a live link. */
  available: boolean;
  /** The room's. The private ones are in `talks`. */
  messages: readonly ChatMessage[];
  /** Messages heard while their conversation was not on screen: all of them. */
  unread: number;
  /** And the room's alone. */
  roomUnread: number;
  /** The conversation showing: {@link ROOM}, or the id of the other person. */
  open: string;
  talks: readonly TalkRow[];
  /** Who else is here, and who of them can be written to privately. */
  people: readonly PersonRow[];
  /** Whether this page can write privately: false where the browser offers no WebCrypto. */
  able: boolean;
  /**
   * Who sent a message of the room heard live, by the message's id. A map, as whatever is
   * looked up by something a peer chose: in an object, the id "toString" finds a function.
   */
  senders: ReadonlyMap<string, string>;
  /** How far each message said from this page got, by its id (`receipts.ts`). */
  deliveries: ReadonlyMap<string, Delivery>;
  /** Whether the others are told when she has seen what they said. */
  tellSeen: boolean;
  /** She is presenting: what is on her screen is on everyone's, and so only the room's. */
  audience: boolean;
  /** The last thing heard and not seen, for {@link PREVIEW_MS}. */
  preview: ChatPreview | null;
  /** Up, or what she writes waits: for the first time ("opening"), or lost since ("down"). */
  link: "opening" | "up" | "down";
  /** Nobody else is here — said once the room has had its time to answer. */
  alone: boolean;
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
  /** Sends one message to the room: to all of it, or sealed for one of those in it. */
  send: (message: ChatMessage | PrivateBody | Receipt) => void;
  /** Sends a newcomer what was said before they came. */
  sendSync: (to: string, messages: ChatMessage[]) => void;
  onChange: (state: ChatState) => void;
  /** `message` is new in `talk`, and she is not looking at it. */
  onUnread: (talk: string, message: ChatMessage) => void;
  /** What is said of somebody's key is not what was first said of it. */
  onKeyAlarm: (name: string, alarm: KeyAlarm) => void;
  /** A timer, and letting it go: handed in so a test does not wait. */
  later: (ms: number, run: () => void) => unknown;
  cancel: (timer: unknown) => void;
}

export class ChatSession {
  private state: ChatState = {
    available: false,
    messages: [],
    unread: 0,
    roomUnread: 0,
    open: ROOM,
    talks: [],
    people: [],
    able: false,
    senders: new Map(),
    deliveries: new Map(),
    tellSeen: true,
    audience: false,
    preview: null,
    link: "opening",
    alone: false,
  };
  private people: readonly Person[] = [];
  private readonly talks: PrivateTalks;
  /** The conversation the last unread message is in. */
  private newest: string | null = null;
  /** Said to the room with the link down: sent when it is up, in this order. */
  private waiting: ChatMessage[] = [];
  private readonly deliveries = new Deliveries();
  private readonly owed = new ReceiptsOwed();
  private receiptTimer: unknown = null;
  /** What was heard and not seen yet, by conversation: a history told later is not in it. */
  private readonly unseen = new Map<string, string[]>();
  /** The room is still answering: who is missing from it is not known yet. */
  private settling: unknown = null;
  private previewTimer: unknown = null;
  /** When this page first came into the room: what was said before is the past to her. */
  private cameAt: number | null = null;
  /** Its link was lost since, and is back: what the others tell her now, she missed. */
  private back = false;
  /** Whether the chat is on screen: what is heard while it is, is read. */
  private reading = false;

  constructor(private readonly deps: ChatDeps) {
    this.talks = new PrivateTalks({
      author: deps.author,
      who: deps.who,
      now: deps.now,
      newId: deps.newId,
      send: deps.send,
      onKeyAlarm: deps.onKeyAlarm,
      onChange: () => this.set({}),
      onHeard: (id, message) => this.arrived(id, message, id),
      onSaid: (id, message) => {
        this.deliveries.said(
          id,
          message.id,
          this.people.filter((person) => person.id === id),
        );
      },
      onReceipt: (id, receipt) => this.receipt(id, id, receipt),
    });
  }

  get current(): ChatState {
    return this.state;
  }

  /** Whether `message` is this browser's own — for which side of the list it sits on. */
  isOwn(message: ChatMessage): boolean {
    return message.author === this.deps.author;
  }

  private set(patch: Partial<ChatState>): void {
    this.state = { ...this.state, ...patch };
    const talks = this.talks.rows();
    const unread = talks.reduce((sum, talk) => sum + talk.unread, this.state.roomUnread);
    this.state = {
      ...this.state,
      talks,
      unread,
      people: this.talks.people(),
      able: this.talks.able,
      deliveries: this.deliveries.all(this.people, this.answered),
    };
    this.deps.onChange(this.state);
  }

  /** The drawing gained or lost its live link. */
  setAvailable(available: boolean): void {
    if (available !== this.state.available) this.set({ available });
  }

  /** The live link is about to open: who this page is on it, and the keys it announces. */
  begin(self: PrivateSelf): void {
    this.talks.begin(self);
    this.set({});
  }

  /** Who else is in the room now. */
  setPeople(people: readonly Person[]): void {
    // Told at every shape somebody else moves (`onPeerState`), and seldom anything new here.
    if (JSON.stringify(people) === JSON.stringify(this.people)) return;
    this.people = people;
    this.talks.setPeople(people);
    this.deliveries.meet(people);
    this.tellRoom();
  }

  /** The live link came up or went down. Down, it knows of nobody: that is not their leaving. */
  setLink(up: boolean): void {
    if (this.settling !== null) this.deps.cancel(this.settling);
    this.settling = null;
    if (up) {
      this.settling = this.deps.later(SETTLE_MS, () => {
        this.settling = null;
        this.deliveries.settled();
        this.tellRoom();
      });
    }
    const lost = this.state.link === "opening" ? "opening" : "down";
    if (up) {
      this.cameAt ??= this.deps.now();
      if (this.state.link === "down") this.back = true;
    }
    this.state = { ...this.state, link: up ? "up" : lost };
    if (up) {
      const waiting = this.waiting;
      this.waiting = [];
      for (const message of waiting) {
        this.deliveries.sent(message.id, this.people);
        this.deps.send(message);
      }
      this.promiseReceipt();
    }
    this.tellRoom();
  }

  /** Whether who is here is known: the link is up, and the room has had its time to answer. */
  private get answered(): boolean {
    return this.state.link === "up" && this.settling === null;
  }

  private tellRoom(): void {
    const up = this.state.link === "up";
    const { answered } = this;
    this.talks.setRoom(answered ? "up" : up ? "settling" : "down");
    this.set({ alone: answered && this.people.length === 0 });
  }

  /** The chat came on screen, or left it. On screen, the conversation open in it is read. */
  setReading(reading: boolean): void {
    this.reading = reading;
    if (reading) this.seen();
  }

  /** Nothing in the open conversation is unread any more, and no word of it is by the button. */
  private seen(): void {
    const { open, roomUnread, preview } = this.state;
    if (open !== ROOM) this.talks.read(open);
    if (this.state.tellSeen) for (const id of this.unseen.get(open) ?? []) this.owe(open, id, true);
    this.unseen.delete(open);
    const shown = preview?.talk === open;
    if (shown) this.stopPreview();
    this.set({
      roomUnread: open === ROOM ? 0 : roomUnread,
      preview: shown ? null : preview,
    });
  }

  /**
   * Shows the conversation with `id`, or the room's; a new one begins if there was none.
   * Nothing but her own press changes which is open: a message that arrived and turned the
   * page under her would have her next words read by somebody else.
   */
  openTalk(id: string): void {
    if (id !== ROOM && (this.state.audience || !this.talks.start(id))) return;
    this.set({ open: id });
    if (this.reading) this.seen();
  }

  /** Where the Chat button leads: the newest unread message, or where she was. */
  openUnread(): void {
    const unread = (id: string): boolean =>
      id === ROOM
        ? this.state.roomUnread > 0
        : this.state.talks.some((talk) => talk.id === id && talk.unread > 0);
    if (this.newest !== null && unread(this.newest)) this.openTalk(this.newest);
  }

  /** She began to present, or ended: a chat box on the board is then on everyone's screen. */
  setAudience(audience: boolean): void {
    this.set(audience ? { audience, open: ROOM } : { audience });
    if (this.reading) this.seen();
  }

  private stopPreview(): void {
    if (this.previewTimer !== null) this.deps.cancel(this.previewTimer);
    this.previewTimer = null;
  }

  /** A word of `message` by the button, in place of the one before it, for a while. */
  private previewOf(talk: string, { id, name, color, text }: ChatMessage): ChatPreview {
    this.stopPreview();
    this.previewTimer = this.deps.later(PREVIEW_MS, () => {
      this.previewTimer = null;
      this.set({ preview: null });
    });
    return { id, talk, name, color, words: firstWords(text) };
  }

  /** Whether the others are told what she has seen, from here on. */
  setTellSeen(tellSeen: boolean): void {
    this.set({ tellSeen });
  }

  /** This page has `id` of `talk`: said to whoever wrote it, with the next receipt. */
  private owe(talk: string, id: string, seen: boolean): void {
    this.owed.owe(talk, id, seen);
    this.promiseReceipt();
  }

  /** One receipt a while, however much was heard in it, and one conversation in each. */
  private promiseReceipt(): void {
    if (this.receiptTimer !== null || this.owed.empty || this.state.link !== "up") return;
    this.receiptTimer = this.deps.later(receiptPace(this.people.length), () => {
      this.receiptTimer = null;
      // Down again: it is said when the link is back (`setLink`).
      if (this.state.link !== "up") return;
      const next = this.owed.next();
      if (next?.talk === ROOM) this.deps.send(next.receipt);
      else if (next) this.talks.tell(next.talk, next.receipt);
      this.promiseReceipt();
    });
  }

  private receipt(talk: string, from: string, receipt: Receipt): void {
    if (this.deliveries.heard(talk, from, receipt)) this.set({});
  }

  /** `message` is new in `talk`: read if she is looking at it, and else said by the button. */
  private arrived(talk: string, message: ChatMessage, from: string): void {
    // A page that would not know what a receipt is, is sent none.
    if (this.people.find((person) => person.id === from)?.tells !== false) {
      this.owe(talk, message.id, false);
      this.unseen.set(talk, [...(this.unseen.get(talk) ?? []), message.id]);
    }
    this.tellNew(talk, message);
  }

  /** `message` is the newest of what is new in `talk`: seen at once, or said by the button. */
  private tellNew(talk: string, message: ChatMessage): void {
    if (this.reading && this.state.open === talk) {
      this.seen();
      return;
    }
    this.newest = talk;
    this.set({ preview: this.previewOf(talk, message) });
    this.deps.onUnread(talk, message);
  }

  /** The page is going: nothing is left waiting. */
  dispose(): void {
    this.stopPreview();
    for (const timer of [this.settling, this.receiptTimer]) {
      if (timer !== null) this.deps.cancel(timer);
    }
    this.settling = null;
    this.receiptTimer = null;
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

  /**
   * Sends what she typed in `talk` — named, and not simply the open one, so that nothing
   * written to one person can go to the room. False when there was nothing to send, or
   * nobody to send it to.
   */
  say(typed: string, talk: string = ROOM): boolean {
    if (!this.state.available) return false;
    if (talk !== ROOM) return this.talks.say(talk, typed);
    const message = composeChatMessage(
      typed,
      { author: this.deps.author, ...this.deps.who() },
      this.deps.now(),
      this.deps.newId(),
    );
    if (!message) return false;
    this.take([message]);
    const up = this.state.link === "up";
    this.deliveries.said(ROOM, message.id, up ? this.people : null);
    if (up && !this.answered) this.deliveries.sent(message.id, this.people);
    this.set({});
    // Kept here and not in the link's own queue, which holds 64 frames of every kind and
    // drops the rest: what is said to be waiting is.
    if (up) this.deps.send(message);
    else this.waiting.push(message);
    return true;
  }

  /**
   * A chat frame from `from`, as it arrived: a message for the room or what they have
   * received of it, or either sealed for somebody in it. Junk is dropped; a repeat changes nothing.
   */
  hear(raw: unknown, from: string): void {
    if (typeof raw === "object" && raw !== null && "ct" in raw) {
      void this.talks.hear(from, raw);
      return;
    }
    const receipt = cleanReceipt(raw);
    if (receipt) {
      this.receipt(ROOM, from, receipt);
      return;
    }
    const message = cleanChatMessage(raw, this.deps.now());
    if (!message || this.take([message]).length === 0) return;
    this.state = {
      ...this.state,
      roomUnread: this.state.roomUnread + 1,
      senders: new Map(this.state.senders).set(message.id, from),
    };
    this.arrived(ROOM, message, from);
  }

  /**
   * What was said before she came, from someone already there. It fills the history in and
   * is not counted as unread: it is the past, not something that just happened. But what was
   * said since she came, and never reached her, is news: her link was down, or dead already.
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
    const missed = fresh.filter(
      (message) => this.back && message.at >= this.cameAt! && !this.isOwn(message),
    );
    const newest = missed.at(-1);
    this.set({ roomUnread: this.state.roomUnread + missed.length });
    if (newest) this.tellNew(ROOM, newest);
  }

  /**
   * Someone joined. `answers`: whether this client is one of those that bring a newcomer
   * up to date (`roomPacing.ts` › `answersJoin`) — everyone in a small room, a few in a
   * crowded one, so a newcomer is not sent a hundred copies of one history.
   */
  joined(clientId: string, answers: boolean): void {
    this.deliveries.newcomer(clientId);
    this.set({});
    if (!answers) return;
    const slice = syncSlice(this.state.messages);
    if (slice.length > 0) this.deps.sendSync(clientId, slice);
  }
}
