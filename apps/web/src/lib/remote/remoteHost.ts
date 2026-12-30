/**
 * The big screen's end of the phone remote (`docs/reference/remote.md`).
 *
 * It holds at most two lines, each a channel on the relay: the one a code on the card is
 * answered on, and the one of the phone that was chosen. A code's line becomes the other
 * when its phone is chosen, and forgets the private key that let new phones in.
 *
 * It knows nothing of the drawing: `view` says where the show is, `run` does what a press
 * asks. Who may press is decided here, and whether the press came in time.
 */
import {
  Assembler,
  PageSession,
  RelayChannel,
  fromUtf8,
  systemSocket,
  systemTimers,
  toParts,
  utf8,
  type Bytes,
  type OpenSocket,
  type Timers,
} from "@hydrawn/ai-link/transport";
import { channelId, codeLink, newKeys, pairKey, pairing, type Keys } from "./remoteCode.ts";
import {
  AFTER_SHOW_MS,
  CODE_LIFE_MS,
  MAX_PHONES,
  NEW_PHONES_A_SECOND,
  PHONE_QUIET_MS,
  REMOTE_PROTO,
  SILENCE_MS,
  type ShowState,
} from "./remoteRules.ts";
import {
  readCarried,
  readPhoneMessage,
  tooLate,
  type BlankScreen,
  type OverWhy,
  type PhoneMessage,
  type RemoteAct,
  type ScreenMessage,
  type SentAt,
} from "./remoteWire.ts";

/** Where the show is, as the board has it now. */
export interface ShowView {
  show: ShowState;
  /** One per show, so a press made on an earlier one is known. */
  id: number;
  index: number;
  count: number;
  blank: BlankScreen | null;
  /** Since the show began. */
  sinceMs: number;
  /** What this slide's scene says: the notes. */
  note: string;
}

/** The code on the card, or what became of it. */
export type CodeState =
  | { at: "making" }
  | {
      at: "open";
      link: string;
      /** On the relay: a phone that scans is heard. */
      reached: boolean;
      /** The last number typed that no phone shows, and how many times one was. */
      wrong: { digits: string; times: number } | null;
      /** How many phones show a number, for the card to say. */
      waiting: number;
      /** As many phones as a code answers. */
      crowded: boolean;
    }
  | { at: "expired" }
  | { at: "chosen" };

export interface HostState {
  code: CodeState | null;
  /** The chosen phone: heard from lately, not heard from, or none. */
  phone: "here" | "quiet" | null;
}

export interface RemoteHostOptions {
  /** Where the app is served, for the link in the code. */
  origin: string;
  relay: string;
  view(): ShowView;
  run(act: RemoteAct): void;
  onState(state: HostState): void;
  open?: OpenSocket;
  timers?: Timers;
}

const TICK_MS = 1_000;
/** `at`s remembered in one session. A phone's is the last it read: a few behind at most. */
const KEPT_ATS = 200;

/** One phone that answered a code. */
class Caller {
  readonly point: string;
  readonly session: PageSession;
  readonly digits: string;
  assembler = new Assembler();
  /** Which session this is, counted: what was queued for an earlier one is not sent. */
  epoch = 0;
  did = 0;
  /** It was sent its number, which takes a session that proved itself: it can be chosen. */
  shown = false;
  /** What this session has been sent. */
  readonly sent = new Map<number, SentAt>();
  note: string | null = null;
  last = "";

  constructor(point: string, session: PageSession, digits: string) {
    this.point = point;
    this.session = session;
    this.digits = digits;
  }

  /** A session proved itself: nothing said in the one before counts. */
  adopted(): void {
    this.assembler = new Assembler();
    this.epoch += 1;
    this.did = 0;
    this.sent.clear();
    this.note = null;
    this.last = "";
  }
}

interface LineOptions {
  relay: string;
  id: Bytes;
  keys: Keys;
  open: OpenSocket;
  timers: Timers;
  view(): ShowView;
  run(act: RemoteAct): void;
  onChange(): void;
}

/** Every number a code can give out, in an order nobody can guess. */
function shuffledNumbers(): string[] {
  const numbers = Array.from({ length: 90 }, (_, at) => String(at + 10));
  const random = crypto.getRandomValues(new Uint32Array(numbers.length));
  for (let at = numbers.length - 1; at > 0; at -= 1) {
    // ponytail: a remainder of 32 bits leans to the low numbers by one part in 10^7.
    const other = random[at]! % (at + 1);
    [numbers[at], numbers[other]] = [numbers[other]!, numbers[at]!];
  }
  return numbers;
}

/** One channel: a code's, and then its chosen phone's. */
class Line {
  readonly openedAt: number;
  private readonly options: LineOptions;
  private readonly channel: RelayChannel;
  /** Null once a phone is chosen: no new phone can be answered without it. */
  private keys: Keys | null;
  private readonly screen: string;
  private readonly callers = new Map<string, Caller>();
  private readonly numbers = shuffledNumbers();
  /** When the last few new phones were considered. */
  private recent: number[] = [];
  private chosen: Caller | null = null;
  private closed = false;
  private heardAt: number;
  private nextAt = 1;
  private nextMessage = 0;
  private inbox: Promise<void> = Promise.resolve();
  private outbox: Promise<void> = Promise.resolve();
  crowded = false;

  constructor(options: LineOptions) {
    this.options = options;
    this.keys = options.keys;
    this.screen = options.keys.point;
    this.openedAt = this.heardAt = options.timers.now();
    this.channel = new RelayChannel({
      pairing: pairing(options.relay, options.id, new Uint8Array(0)),
      open: options.open,
      timers: options.timers,
      onPayload: (payload) => {
        this.inbox = this.inbox.then(() => this.read(payload)).catch(() => {});
      },
      onState: (state) => {
        // What was in flight when the socket dropped is gone, and a session cannot lose a
        // frame: each phone is answered from its next hello.
        if (state === "connecting") this.callers.forEach((caller) => caller.session.end());
        this.options.onChange();
      },
    });
  }

  start(): void {
    this.channel.connect();
  }

  get reached(): boolean {
    return this.channel.ready;
  }

  /** How many phones show a number. */
  get waiting(): number {
    return [...this.callers.values()].filter((each) => each.shown).length;
  }

  /** How long the chosen phone has said nothing. */
  silence(): number {
    return this.options.timers.now() - this.heardAt;
  }

  /** The phone that shows `digits` is the remote, and the only one. False: none does. */
  choose(digits: string): boolean {
    if (!this.keys) return false;
    const caller = [...this.callers.values()].find((each) => each.shown && each.digits === digits);
    if (!caller) return false;
    this.keys = null;
    this.chosen = caller;
    this.heardAt = this.options.timers.now();
    this.show(false);
    for (const other of this.callers.values()) {
      if (other !== caller) this.send(other, { t: "over", why: "taken" });
    }
    return true;
  }

  /** The show moved: the phone is told, if there is anything to tell. */
  changed(): void {
    if (this.chosen) this.show(false, true);
  }

  /** Tells whoever is there why, then lets go of the channel. */
  end(why: OverWhy): void {
    if (this.closed) return;
    const told = this.chosen ? [this.chosen] : [...this.callers.values()];
    for (const caller of told) this.send(caller, { t: "over", why });
    this.closed = true;
    this.keys = null;
    void this.outbox.then(() => this.channel.close());
  }

  private async read(payload: unknown): Promise<void> {
    if (this.closed) return;
    const frame = readCarried(payload);
    if (!frame) return;
    const caller = this.callers.get(frame.p);
    if (!caller) {
      await this.admit(frame.p, frame.f);
      return;
    }
    const heard = await caller.session.receive(frame.f, this.options.timers.now());
    if (!heard || this.closed) return;
    if (heard.kind === "hello") {
      this.publish(caller, heard.reply);
      return;
    }
    if (heard.adopted) caller.adopted();
    let message: PhoneMessage | null;
    try {
      const whole = caller.assembler.push(JSON.parse(fromUtf8(heard.bytes)));
      if (whole === undefined) return;
      message = readPhoneMessage(whole);
    } catch {
      // Not a part of a message: what comes after it starts clean.
      return;
    }
    if (message) this.handle(caller, message);
  }

  /** A phone not seen before: answered while the code is open, a few a second. */
  private async admit(point: string, hello: unknown): Promise<void> {
    const { keys } = this;
    if (!keys) return;
    const now = this.options.timers.now();
    if (this.callers.size >= MAX_PHONES) {
      if (!this.crowded) {
        this.crowded = true;
        this.options.onChange();
      }
      return;
    }
    this.recent = this.recent.filter((when) => now - when < 1_000);
    if (this.recent.length >= NEW_PHONES_A_SECOND) return;
    this.recent.push(now);
    const ends = { screen: this.screen, phone: point };
    const key = await pairKey(keys.privateKey, point, ends);
    const session = new PageSession(pairing(this.options.relay, this.options.id, key));
    const heard = await session.receive(hello, now);
    // A key copied off the relay with a hello that is not its own takes no number.
    if (heard?.kind !== "hello" || this.closed || !this.keys) return;
    const caller = new Caller(point, session, this.numbers[this.callers.size]!);
    this.callers.set(point, caller);
    this.publish(caller, heard.reply);
  }

  private handle(caller: Caller, message: PhoneMessage): void {
    caller.did = message.n;
    if (caller.session.peer?.proto !== REMOTE_PROTO) {
      this.send(caller, { t: "over", why: "update" });
      return;
    }
    if (caller !== this.chosen) {
      if (this.chosen) this.send(caller, { t: "over", why: "taken" });
      else {
        caller.shown = true;
        this.send(caller, { t: "number", did: caller.did, digits: caller.digits });
        this.options.onChange();
      }
      return;
    }
    const now = this.options.timers.now();
    this.heardAt = now;
    let late = false;
    if (message.t === "do") {
      const view = this.options.view();
      late = tooLate(message, caller.sent.get(message.seen), { when: now, show: view.id });
      if (!late && view.show === "on") this.options.run(message.act);
    }
    this.show(late);
    this.options.onChange();
  }

  /** Sends the chosen phone where the show is; with `ifNew`, only what it has not been told. */
  private show(late: boolean, ifNew = false): void {
    const caller = this.chosen;
    if (!caller) return;
    const { note, id, sinceMs, ...at } = this.options.view();
    const said = JSON.stringify([at, id, note]);
    if (ifNew && caller.last === said) return;
    caller.last = said;
    if (caller.note !== note) {
      caller.note = note;
      this.send(caller, { t: "note", text: note });
    }
    const s = this.nextAt;
    this.nextAt += 1;
    caller.sent.set(s, { when: this.options.timers.now(), show: id });
    caller.sent.delete(s - KEPT_ATS);
    const leftMs = at.show === "off" ? this.leftMs() : 0;
    this.send(caller, { t: "at", s, did: caller.did, late, ...at, sinceMs, leftMs });
  }

  /** Set by the host: how long the pairing has left with no show on. */
  leftMs: () => number = () => AFTER_SHOW_MS;

  private send(caller: Caller, message: ScreenMessage): void {
    const { epoch, session } = caller;
    const m = this.nextMessage;
    this.nextMessage += 1;
    this.outbox = this.outbox
      .then(async () => {
        for (const part of toParts(m, message)) {
          if (caller.epoch !== epoch) return;
          const sealed = await session.seal(utf8(JSON.stringify(part)));
          // No session yet, or none any more: the next hello brings it all again.
          if (!sealed) return;
          this.publish(caller, sealed);
        }
      })
      .catch(() => {});
  }

  private publish(caller: Caller, frame: unknown): void {
    this.channel.publish({ v: 1, p: caller.point, f: frame });
  }
}

export class RemoteHost {
  private readonly options: RemoteHostOptions;
  private readonly timers: Timers;
  /** The line of the code on the card, and the chosen phone's. */
  private code: Line | null = null;
  private paired: Line | null = null;
  private link = "";
  private card: "making" | "open" | "expired" | "chosen" | null = null;
  private wrong: { digits: string; times: number } | null = null;
  /** Counts the codes asked for: one still being made when the card shuts is not opened. */
  private asked = 0;
  /** When the show ended, or null while one is on. */
  private endedAt: number | null = null;
  private tick: unknown = null;
  private said = "";

  constructor(options: RemoteHostOptions) {
    this.options = options;
    this.timers = options.timers ?? systemTimers;
  }

  /** A new code for the card, and an end to the one that was there. */
  async newCode(): Promise<void> {
    this.dropCode();
    this.card = "making";
    this.asked += 1;
    const mine = this.asked;
    this.tell();
    const keys = await newKeys();
    const id = await channelId(keys.point);
    if (mine !== this.asked) return;
    const line = new Line({
      relay: this.options.relay,
      id,
      keys,
      open: this.options.open ?? systemSocket,
      timers: this.timers,
      view: () => this.options.view(),
      run: (act) => this.options.run(act),
      onChange: () => this.tell(),
    });
    line.leftMs = () => this.leftMs();
    this.code = line;
    this.link = codeLink(this.options.origin, keys.point);
    this.card = "open";
    line.start();
    this.look();
    this.tell();
  }

  /** The card is shut, or its show is over: a code nobody used closes with it. */
  closeCode(): void {
    this.dropCode();
    this.tell();
  }

  /** The number read off the phone, typed. False: no phone shows it. */
  choose(digits: string): boolean {
    const line = this.code;
    if (!line) return false;
    if (!line.choose(digits)) {
      this.wrong = { digits, times: (this.wrong?.times ?? 0) + 1 };
      this.tell();
      return false;
    }
    const before = this.paired;
    this.paired = line;
    this.code = null;
    this.card = "chosen";
    this.wrong = null;
    before?.end("replaced");
    this.tell();
    return true;
  }

  /** Whatever the show is, it may have changed. */
  changed(): void {
    const { show } = this.options.view();
    // A video made after the show is not a show: it gives the pairing no more time.
    if (show === "on") this.endedAt = null;
    else if (show === "off" && this.endedAt === null) {
      this.endedAt = this.timers.now();
      this.dropCode();
    }
    this.paired?.changed();
    this.tell();
  }

  disconnect(): void {
    this.endPaired("closed");
    this.tell();
  }

  /** The board is left: both lines close, and whoever is on them is told. */
  dispose(): void {
    this.dropCode();
    this.endPaired("closed");
    this.timers.clear(this.tick);
    this.tick = null;
  }

  private leftMs(): number {
    if (this.endedAt === null) return AFTER_SHOW_MS;
    return Math.max(0, AFTER_SHOW_MS - (this.timers.now() - this.endedAt));
  }

  private dropCode(): void {
    this.asked += 1;
    this.code?.end("closed");
    this.code = null;
    this.card = null;
    this.wrong = null;
  }

  private endPaired(why: OverWhy): void {
    this.paired?.end(why);
    this.paired = null;
  }

  /** Once a second while there is a line: what time alone closes. */
  private look(): void {
    this.timers.clear(this.tick);
    this.tick = null;
    if (!this.code && !this.paired) return;
    this.tick = this.timers.set(() => {
      this.tick = null;
      const now = this.timers.now();
      if (this.code && now - this.code.openedAt >= CODE_LIFE_MS) {
        this.dropCode();
        this.card = "expired";
      }
      const over = this.endedAt !== null && this.leftMs() === 0;
      if (this.paired && (over || this.paired.silence() >= SILENCE_MS)) this.endPaired("ended");
      this.tell();
      this.look();
    }, TICK_MS);
  }

  private codeState(): CodeState | null {
    if (this.card !== "open") return this.card === null ? null : { at: this.card };
    return {
      at: "open",
      link: this.link,
      reached: this.code?.reached ?? false,
      wrong: this.wrong,
      waiting: this.code?.waiting ?? 0,
      crowded: this.code?.crowded ?? false,
    };
  }

  private tell(): void {
    const phone = this.paired ? (this.paired.silence() < PHONE_QUIET_MS ? "here" : "quiet") : null;
    const state: HostState = { code: this.codeState(), phone };
    const said = JSON.stringify(state);
    if (said === this.said) return;
    this.said = said;
    this.options.onState(state);
  }
}
