import {
  cleanChatMessage,
  composeChatMessage,
  draftFacts,
  mergeChat,
  type ChatMessage,
} from "./chat.ts";
import {
  cleanPrivateBody,
  pairCode,
  pairKeyWith,
  type PageKeys,
  type PairKey,
  type PrivateBody,
} from "./pairKey.ts";
import { cleanReceipt, type Receipt } from "./receipts.ts";

/**
 * The private conversations of one page: one for each person written to or heard from, each
 * under a key only the two pages have (`pairKey.ts`). In memory only, and told to nobody:
 * who comes later is never sent any of it.
 *
 * A person here is a **page**: somebody who reloads is a new one, with a new key, and a new
 * conversation. The one before stays, to be read.
 */

/** Someone in the room, as the live link knows them. */
export interface Person {
  id: string;
  name: string;
  color: string;
  /** What their page announced: a public key, none (null), or nothing yet. */
  chatKey?: string | null | undefined;
  /** Whether it sends receipts (`receipts.ts`): false for an older build, which has no key either. */
  tells?: boolean | undefined;
}

/** Someone here, and whether they can be written to privately. "asking": not known yet. */
export interface PersonRow {
  id: string;
  name: string;
  color: string;
  privately: "yes" | "asking" | "no";
  tells: boolean | undefined;
}

/** This page in the room. Without keys it writes to nobody privately. */
export interface PrivateSelf {
  id: string;
  keys: PageKeys | null;
  slug: string;
  secret: Uint8Array;
}

/**
 * The other end of a conversation. "looking": the link is only just back, and who is here is
 * not known yet. "cannot": here, with a key that turned out not to be one.
 */
export type Presence = "here" | "looking" | "link-down" | "left" | "cannot";

export interface TalkRow {
  id: string;
  name: string;
  color: string;
  messages: readonly ChatMessage[];
  unread: number;
  presence: Presence;
  /** The digits the two compare (`pairCode`); null until they are worked out. */
  code: string | null;
  /** Another key was announced for them since the first, which is the one still used. */
  keyChanged: boolean;
  /** An earlier page of the same name has left: this conversation is another one. */
  renewed: boolean;
}

/** The room, as far as who is missing from it goes: "settling" is up, and still answering. */
export type RoomLink = "down" | "settling" | "up";

export interface PrivateDeps {
  /** The author her own messages carry, as in the room's chat. */
  author: string;
  who: () => { name: string; color: string };
  now: () => number;
  newId: () => string;
  send: (body: PrivateBody) => void;
  onChange: () => void;
  /** She said something to `id`. */
  onSaid: (id: string, message: ChatMessage) => void;
  /** `id` says what they have received and seen of their conversation. */
  onReceipt: (id: string, receipt: Receipt) => void;
  /** Something new was said to her by `id`. */
  onHeard: (id: string, message: ChatMessage) => void;
  /** Someone's key is not the one first heard: said once for each of them. */
  onKeyChanged: (name: string) => void;
}

interface Talk {
  messages: readonly ChatMessage[];
  unread: number;
  /** Its key, once it is worked out; "cannot" when what they announced is no key. */
  pair: PairKey | "cannot" | null;
  code: string | null;
}

/** How many sealed messages wait for the key of someone not met yet, in all. */
const MAX_HELD = 32;

export class PrivateTalks {
  private self: PrivateSelf | null = null;
  private room: RoomLink = "down";
  private here = new Map<string, Person>();
  /** Everyone met, as they were last called: a conversation outlives its person's leaving. */
  private readonly known = new Map<string, Person>();
  /**
   * The first key heard for each id, for the life of this page: one heard later is not
   * believed. Whoever could forge it would have had to be first.
   */
  private readonly firstKeys = new Map<string, string>();
  private readonly keyChanged = new Set<string>();
  /** One key for each person, made once: made again, its count would start again. */
  private readonly pairs = new Map<string, Promise<PairKey | null>>();
  private readonly talks = new Map<string, Talk>();
  private held: { from: string; body: PrivateBody }[] = [];
  /** One after another, both ways, or two sealed at once could change places. */
  private outbound: Promise<void> = Promise.resolve();
  private inbound: Promise<void> = Promise.resolve();

  constructor(private readonly deps: PrivateDeps) {}

  /** This page went live, with the keys it announces. */
  begin(self: PrivateSelf): void {
    this.self = self;
  }

  /** Whether this page can write privately at all. */
  get able(): boolean {
    return this.self?.keys != null;
  }

  setRoom(room: RoomLink): void {
    this.room = room;
  }

  setPeople(people: readonly Person[]): void {
    this.here = new Map(people.map((person) => [person.id, person]));
    for (const person of people) {
      this.known.set(person.id, person);
      this.pin(person);
    }
    const ready = this.held.filter(({ from }) => this.firstKeys.has(from));
    if (ready.length === 0) return;
    this.held = this.held.filter(({ from }) => !this.firstKeys.has(from));
    for (const { from, body } of ready) void this.take(from, body);
  }

  private pin({ id, name, chatKey }: Person): void {
    // Our own key under another's id is somebody repeating what they heard.
    if (!chatKey || chatKey === this.self?.keys?.publicKey) return;
    const first = this.firstKeys.get(id);
    if (first === undefined) this.firstKeys.set(id, chatKey);
    else if (first !== chatKey && !this.keyChanged.has(id)) {
      this.keyChanged.add(id);
      this.deps.onKeyChanged(name);
    }
  }

  people(): PersonRow[] {
    return [...this.here.values()].map(({ id, name, color, chatKey, tells }) => ({
      id,
      name,
      color,
      privately: this.reach(id, chatKey),
      tells,
    }));
  }

  private reach(id: string, chatKey: string | null | undefined): PersonRow["privately"] {
    if (!this.able || this.talks.get(id)?.pair === "cannot") return "no";
    if (this.firstKeys.has(id)) return "yes";
    return chatKey === undefined ? "asking" : "no";
  }

  private presence(id: string, talk: Talk): Presence {
    if (this.room === "down") return "link-down";
    if (this.here.has(id)) return talk.pair === "cannot" ? "cannot" : "here";
    return this.room === "settling" ? "looking" : "left";
  }

  rows(): TalkRow[] {
    /** The names of those who have left, among the conversations before this one. */
    const gone = new Set<string>();
    return [...this.talks].map(([id, talk]) => {
      const { name, color } = this.known.get(id)!;
      const presence = this.presence(id, talk);
      const renewed = gone.has(name);
      if (presence === "left") gone.add(name);
      const { messages, unread, code } = talk;
      const keyChanged = this.keyChanged.has(id);
      return { id, name, color, messages, unread, presence, code, keyChanged, renewed };
    });
  }

  /** Opens the conversation with `id`, new or not. False when there can be none. */
  start(id: string): boolean {
    if (this.talks.has(id)) return true;
    const person = this.here.get(id);
    if (!person || this.reach(id, person.chatKey) !== "yes") return false;
    this.talkWith(id);
    this.deps.onChange();
    return true;
  }

  private talkWith(id: string): Talk {
    const known = this.talks.get(id);
    if (known) return known;
    const talk: Talk = { messages: [], unread: 0, pair: null, code: null };
    this.talks.set(id, talk);
    void this.ready(id, talk);
    return talk;
  }

  private async ready(id: string, talk: Talk): Promise<void> {
    talk.pair = (await this.pairOf(id)) ?? "cannot";
    this.deps.onChange();
    if (talk.pair === "cannot") return;
    try {
      talk.code = await pairCode(this.self!.keys!, this.firstKeys.get(id)!);
    } catch {
      // No code to compare; the messages are sealed all the same.
      return;
    }
    this.deps.onChange();
  }

  private pairOf(id: string): Promise<PairKey | null> {
    const made = this.pairs.get(id);
    if (made) return made;
    const { self } = this;
    const publicKey = this.firstKeys.get(id);
    if (!self?.keys || publicKey === undefined) return Promise.resolve(null);
    const pair = pairKeyWith({ id: self.id, keys: self.keys }, { id, publicKey }, self);
    this.pairs.set(id, pair);
    return pair;
  }

  /** Seen: nothing `id` said is unread. */
  read(id: string): void {
    const talk = this.talks.get(id);
    if (talk) talk.unread = 0;
  }

  /**
   * Sends `typed` to `id`. False, and nothing sent, when it cannot be: unlike the room's
   * chat, nothing waits for a link that is down — it would be sent to a page that may have
   * gone, and nobody could tell her later what it was.
   */
  say(id: string, typed: string): boolean {
    const talk = this.talks.get(id);
    if (!talk || !talk.pair || talk.pair === "cannot") return false;
    if (this.presence(id, talk) !== "here" || !draftFacts(typed).sendable) return false;
    const { author, who, now, newId } = this.deps;
    const message = composeChatMessage(typed, { author, ...who() }, now(), newId());
    if (!message) return false;
    talk.messages = mergeChat(talk.messages, [message]);
    this.sealed(talk.pair, { id: message.id, text: message.text, at: message.at });
    this.deps.onSaid(id, message);
    this.deps.onChange();
    return true;
  }

  private sealed(pair: PairKey, content: object): void {
    const body = pair.seal(JSON.stringify(content));
    this.outbound = this.outbound
      .then(async () => this.deps.send(await body))
      // Whoever is ahead of it in the queue may fail without this one being lost.
      .catch(() => undefined);
  }

  /**
   * Tells `id` what this page has of what they said: sealed for them, so that the others are
   * not told who has read what. Dropped when they are not here to hear it.
   */
  tell(id: string, receipt: Receipt): void {
    const talk = this.talks.get(id);
    if (!talk?.pair || talk.pair === "cannot" || this.presence(id, talk) !== "here") return;
    this.sealed(talk.pair, receipt);
  }

  /** A private message from `from`, as it arrived. Junk, and what is for others, is dropped. */
  hear(from: string, raw: unknown): Promise<void> {
    const body = cleanPrivateBody(raw);
    if (!body || !this.able || body.to !== this.self?.id) return Promise.resolve();
    if (this.firstKeys.has(from)) return this.take(from, body);
    // Said before she was met: her presence is on its way (`presenceReplyDelay`).
    this.held = [...this.held, { from, body }].slice(-MAX_HELD);
    return Promise.resolve();
  }

  private take(from: string, body: PrivateBody): Promise<void> {
    this.inbound = this.inbound.then(() => this.open(from, body)).catch(() => undefined);
    return this.inbound;
  }

  private async open(from: string, body: PrivateBody): Promise<void> {
    const pair = await this.pairOf(from);
    const plain = await pair?.open(body);
    if (plain == null) return;
    let said: unknown;
    try {
      said = JSON.parse(plain);
    } catch {
      return;
    }
    const receipt = cleanReceipt(said);
    if (receipt) {
      this.deps.onReceipt(from, receipt);
      return;
    }
    const cleaned = cleanChatMessage(said, this.deps.now());
    if (!cleaned) return;
    // Who it is from is whose key opened it, and never what it says of itself.
    const { name, color } = this.known.get(from)!;
    const message: ChatMessage = { ...cleaned, author: from, name, color };
    const talk = this.talkWith(from);
    const messages = mergeChat(talk.messages, [message]);
    if (messages === talk.messages) return;
    talk.messages = messages;
    talk.unread += 1;
    this.deps.onHeard(from, message);
    this.deps.onChange();
  }
}
