/**
 * How far a message got: what a page tells the others it has received and seen, and what
 * her own page knows of her messages from what it is told (`docs/reference/chat.md` ›
 * "How far a message got").
 *
 * What it means, stated once: **received** is a page that was open and heard it, not a
 * person who looked; **seen** is the chat on that page's screen, in a tab in front, with
 * the message in it — not a person who read. A receipt is believed as any frame of the room
 * is: a member could send one in another's name. In a private conversation it is sealed for
 * the pair, and nobody else can.
 */

/** The ids of messages a page has received, and of those it has seen: seen says both. */
export interface Receipt {
  got: string[];
  seen: string[];
}

/** Someone a message can have reached. */
export interface Listener {
  id: string;
  name: string;
  /** Whether their page sends receipts at all: an older one does not. Missing: not known yet. */
  tells?: boolean | undefined;
}

export type Stage = "waiting" | "sent" | "received" | "seen";

/** How far one of her messages got, with everybody named once. */
export interface Delivery {
  stage: Stage;
  /** How many it was for: those here when it was said, less who left without a word. */
  total: number;
  /** Who has seen it, who has only received it, and who has said neither. */
  seen: string[];
  got: string[];
  missing: string[];
  /** Who never will say: their page is from before there were receipts. */
  silent: string[];
  /** Somebody here now came after it: "everyone here" would not be true. */
  later: boolean;
}

/** How many ids of each kind one receipt has, at most: 13,000 bytes of JSON, well in a frame. */
export const RECEIPT_IDS = 100;
const MAX_ID = 64;
/** As many as the room's list holds (`chat.ts` › `MAX_HISTORY`), in all her conversations. */
const MAX_FOLLOWED = 500;

const ids = (raw: unknown): string[] | null =>
  Array.isArray(raw)
    ? raw
        .slice(0, RECEIPT_IDS)
        .filter((id): id is string => typeof id === "string" && id !== "" && id.length <= MAX_ID)
    : null;

/** A receipt as it came off the wire, or null when it is not one. */
export function cleanReceipt(raw: unknown): Receipt | null {
  if (typeof raw !== "object" || raw === null) return null;
  const got = ids((raw as Record<string, unknown>).got);
  const seen = ids((raw as Record<string, unknown>).seen);
  return got && seen ? { got, seen } : null;
}

/** What this page has received and seen, and has not said yet. */
export class ReceiptsOwed {
  private readonly talks = new Map<string, { got: Set<string>; seen: Set<string> }>();

  owe(talk: string, id: string, seen: boolean): void {
    const owed = this.talks.get(talk) ?? { got: new Set(), seen: new Set() };
    this.talks.set(talk, owed);
    if (seen) {
      owed.got.delete(id);
      owed.seen.add(id);
    } else if (!owed.seen.has(id)) owed.got.add(id);
  }

  get empty(): boolean {
    return this.talks.size === 0;
  }

  /** The next frame's worth, of one conversation; the others have their turn after it. */
  next(): { talk: string; receipt: Receipt } | null {
    const first = this.talks.entries().next();
    if (first.done) return null;
    const [talk, owed] = first.value;
    const take = (from: Set<string>): string[] => {
      const some = [...from].slice(0, RECEIPT_IDS);
      for (const id of some) from.delete(id);
      return some;
    };
    const receipt = { got: take(owed.got), seen: take(owed.seen) };
    this.talks.delete(talk);
    // To the back, with what is left: the newest key of a Map is its last.
    if (owed.got.size + owed.seen.size > 0) this.talks.set(talk, owed);
    return { talk, receipt };
  }
}

interface Followed {
  talk: string;
  waiting: boolean;
  /** Sent while the room was still answering: whoever answers was here for it. */
  meeting: boolean;
  to: Map<string, Listener>;
  got: Set<string>;
  seen: Set<string>;
}

/** Her own messages, and what the others have said of them. */
export class Deliveries {
  private readonly messages = new Map<string, Followed>();

  /** She said `id` in `talk`, to those here — or, with null, to nobody yet: it waits. */
  said(talk: string, id: string, to: readonly Listener[] | null): void {
    this.messages.set(id, {
      talk,
      waiting: to === null,
      meeting: false,
      to: new Map((to ?? []).map((person) => [person.id, person])),
      got: new Set(),
      seen: new Set(),
    });
    const [oldest] = this.messages.keys();
    if (this.messages.size > MAX_FOLLOWED && oldest !== undefined) this.messages.delete(oldest);
  }

  /** What waited has gone, the link being only just up: to those here, and those yet met. */
  sent(id: string, to: readonly Listener[]): void {
    const message = this.messages.get(id);
    if (!message) return;
    message.waiting = false;
    message.meeting = true;
    for (const person of to) message.to.set(person.id, person);
  }

  /** These are here. For what was sent while the room was answering, they were then too. */
  meet(people: readonly Listener[]): void {
    for (const message of this.messages.values()) {
      if (message.meeting) for (const person of people) message.to.set(person.id, person);
    }
  }

  /** `id` has only just joined: a message said before is told to them, and not sent. */
  newcomer(id: string): void {
    for (const message of this.messages.values()) {
      if (message.meeting && !message.got.has(id)) message.to.delete(id);
    }
  }

  /** The room has had its time to answer: whoever is met from here on came later. */
  settled(): void {
    for (const message of this.messages.values()) message.meeting = false;
  }

  /**
   * `from` says what they have of `talk`. Only of messages of hers, in that conversation,
   * that were sent to them: an id that is not one of those is nothing. Whether it was news.
   */
  heard(talk: string, from: string, { got, seen }: Receipt): boolean {
    let news = false;
    const note = (id: string, of: "got" | "seen"): void => {
      const message = this.messages.get(id);
      if (!message || message.talk !== talk || !message.to.has(from)) return;
      if (message[of].has(from)) return;
      message[of].add(from);
      news = true;
    };
    for (const id of got) note(id, "got");
    for (const id of seen) note(id, "seen");
    return news;
  }

  /**
   * Every message's delivery, with `here` in the room. `settled` is false while the link is
   * down or only just back: nobody missing then is known to have left.
   */
  all(here: readonly Listener[], settled: boolean): Record<string, Delivery> {
    const now = new Map(here.map((person) => [person.id, person]));
    return Object.fromEntries(
      [...this.messages].map(([id, message]) => [id, deliveryOf(message, now, settled)]),
    );
  }
}

function deliveryOf(
  message: Followed,
  here: ReadonlyMap<string, Listener>,
  settled: boolean,
): Delivery {
  const delivery: Delivery = {
    stage: "sent",
    total: 0,
    seen: [],
    got: [],
    missing: [],
    silent: [],
    later: [...here.keys()].some((id) => !message.to.has(id)),
  };
  for (const [id, then] of message.to) {
    const { name, tells } = here.get(id) ?? then;
    if (message.seen.has(id)) delivery.seen.push(name);
    else if (message.got.has(id)) delivery.got.push(name);
    else if (settled && !here.has(id)) continue;
    else if (tells === false) delivery.silent.push(name);
    else delivery.missing.push(name);
    delivery.total += 1;
  }
  if (message.waiting) delivery.stage = "waiting";
  else if (delivery.seen.length > 0) delivery.stage = "seen";
  else if (delivery.got.length > 0) delivery.stage = "received";
  return delivery;
}
