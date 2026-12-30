/**
 * The phone's end of the remote (`docs/reference/remote.md`).
 *
 * The phone speaks first, always, and repeats itself until it is answered: the big screen
 * waits for nothing. Every question it asks has a number and every answer names the last
 * one dealt with, so it knows what is outstanding; one rule heals whatever went wrong, a
 * frame lost or a socket dead: not answered in four seconds, start a new session.
 *
 * It decides nothing about the show. The slide it shows is the last the big screen said.
 */
import {
  Assembler,
  BridgeSession,
  RelayChannel,
  fromBase64Url,
  fromUtf8,
  systemSocket,
  systemTimers,
  toBase64Url,
  toParts,
  utf8,
  type Bytes,
  type OpenSocket,
  type Timers,
} from "@hydrawn/ai-link/transport";
import { channelId, newKeys, pairKey, pairing } from "./remoteCode.ts";
import {
  AWAKE_MS,
  BUTTONS_OFF_MS,
  HELLO_GAPS_MS,
  HELLO_SLOW_AFTER_MS,
  HELLO_SLOW_MS,
  HERE_EVERY_MS,
  NEW_SESSION_MS,
  NOBODY_MS,
  NOT_ANSWERING_MS,
  REDIAL_MS,
  REMOTE_PROTO,
  SILENCE_MS,
  type ShowState,
} from "./remoteRules.ts";
import {
  readCarried,
  readScreenMessage,
  type At,
  type BlankScreen,
  type OverWhy,
  type PhoneMessage,
  type RemoteAct,
  type ScreenMessage,
} from "./remoteWire.ts";

export type PhoneState =
  | { at: "connecting" }
  /** Nobody answers. `known`: this phone was the remote, so its big screen went. */
  | { at: "nobody"; known: boolean }
  | { at: "number"; digits: string }
  | {
      at: "remote";
      show: ShowState;
      index: number;
      count: number;
      blank: BlankScreen | null;
      note: string;
      /** By this phone's clock: when the show began, and until when it stays the remote. */
      startedAt: number;
      until: number;
      /** Answered lately; not answered; not answered for ten seconds. */
      link: "on" | "lost" | "gone";
      /** The buttons may be pressed. */
      ready: boolean;
      /** The screen is worth keeping on: there was a show, and somebody answers. */
      awake: boolean;
      /** The last press came too late; or every one of the last few did. */
      late: "late" | "slow" | null;
    }
  | { at: "over"; why: Ended };

/** `unused`: closed before this phone was the remote, so nothing was disconnected. */
export type Ended = OverWhy | "silent" | "unused";

export interface RemotePhoneOptions {
  relay: string;
  /** The big screen's public key, out of the code. */
  screen: string;
  /** The tab's own, or null where the browser keeps nothing. */
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null;
  /** Whether the page is in front. Out of sight it asks nothing. */
  visible(): boolean;
  onState(state: PhoneState): void;
  /** The big screen moved, or answered a press without moving. */
  onBuzz(what: "moved" | "stayed"): void;
  open?: OpenSocket;
  timers?: Timers;
}

/** Where a tab keeps its place, for a reload to find. */
export const PHONE_KEY = "hydrawn:remote";
const TICK_MS = 250;

/** What a reload comes back with. */
interface Place {
  screen: string;
  phone: string;
  key: string;
  /** It had been chosen. */
  chosen: boolean;
}

function readPlace(text: string | null, screen: string): (Place & { bytes: Bytes }) | null {
  if (!text) return null;
  try {
    const place = JSON.parse(text) as Partial<Place>;
    if (place.screen !== screen || typeof place.phone !== "string") return null;
    const bytes = typeof place.key === "string" ? fromBase64Url(place.key) : null;
    if (bytes?.length !== 32) return null;
    return { screen, phone: place.phone, key: place.key!, chosen: place.chosen === true, bytes };
  } catch {
    return null;
  }
}

/** The one thing asked and not answered yet. */
interface Asked {
  n: number;
  when: number;
  press: boolean;
}

export class RemotePhone {
  private readonly options: RemotePhoneOptions;
  private readonly timers: Timers;
  /** What this end says it speaks. */
  readonly proto: number = REMOTE_PROTO;
  private place: Place | null = null;
  private session: BridgeSession | null = null;
  private channel: RelayChannel | null = null;
  private assembler = new Assembler();
  private inbox: Promise<void> = Promise.resolve();
  private outbox: Promise<void> = Promise.resolve();
  private nextMessage = 0;
  private stopped = false;
  private over: Ended | null = null;

  /** The session asked for, counted: what was queued in an earlier one is not sent. */
  private epoch = 0;
  private established = false;
  private asked: Asked[] = [];
  private n = 0;
  private hereAt = 0;

  private hellos = 0;
  /** When the hellos now unanswered began, and when the next is due. */
  private hellosFrom: number | null = null;
  private helloDue = 0;

  /** Since when nothing asked has been answered; null while all is. */
  private silentFrom: number | null = null;
  /** The last frame of any kind off the relay, this end's own handed back among them. */
  private frameAt = 0;

  private digits: string | null = null;
  private seen: { at: At; when: number } | null = null;
  /** `seen` is of this session, and since the page was last in front. */
  private fresh = false;
  private note = "";
  private lates = 0;
  /** A show has been on since this phone was chosen. */
  private showed = false;
  private tick: unknown = null;
  private said = "";

  constructor(options: RemotePhoneOptions) {
    this.options = options;
    this.timers = options.timers ?? systemTimers;
  }

  async start(): Promise<void> {
    const { relay, screen } = this.options;
    const id = await channelId(screen);
    const kept = readPlace(this.kept(), screen);
    let key: Bytes;
    if (kept) {
      key = kept.bytes;
      this.place = { screen, phone: kept.phone, key: kept.key, chosen: kept.chosen };
    } else {
      // The private key is used here once, and goes with this function: the pair's stays.
      const keys = await newKeys();
      key = await pairKey(keys.privateKey, screen, { screen, phone: keys.point });
      this.place = { screen, phone: keys.point, key: toBase64Url(key), chosen: false };
    }
    if (this.stopped) return;
    this.keep();
    this.session = new BridgeSession(pairing(relay, id, key));
    this.frameAt = this.timers.now();
    this.channel = new RelayChannel({
      pairing: pairing(relay, id, key),
      open: this.options.open ?? systemSocket,
      timers: this.timers,
      onPayload: (payload) => {
        this.frameAt = this.timers.now();
        this.inbox = this.inbox.then(() => this.read(payload)).catch(() => {});
      },
      onState: (state) => this.onChannel(state),
      // Somebody left, and the relay does not say who: asked now, not in five seconds.
      onGone: () => {
        if (this.timers.now() - this.hereAt >= 1_000) this.here();
      },
    });
    this.channel.connect();
    this.look();
  }

  /** The page is going, or another code was opened in it. Its place is kept. */
  stop(): void {
    this.stopped = true;
    this.timers.clear(this.tick);
    this.tick = null;
    this.channel?.close();
    this.channel = null;
  }

  /** Whether a press goes out now. One that does not is never sent later. */
  get ready(): boolean {
    return this.link === "on" && this.seen?.at.show === "on";
  }

  press(act: RemoteAct): void {
    const { seen } = this;
    if (!this.ready || !seen) return;
    const since = this.timers.now() - seen.when;
    this.ask((n) => ({ t: "do", n, seen: seen.at.s, since, act }));
    this.tell();
  }

  /** The page is in front again: what it shows may be old, so it asks before it is used. */
  front(): void {
    if (this.over || this.stopped) return;
    this.fresh = false;
    if (this.silentFrom !== null) this.silentFrom = this.timers.now();
    if (this.established) this.here();
    else this.hello();
    this.tell();
  }

  private get link(): "on" | "lost" | "gone" {
    const silent = this.silentFrom === null ? 0 : this.timers.now() - this.silentFrom;
    if (silent >= NOT_ANSWERING_MS) return "gone";
    return this.fresh && this.established && silent < BUTTONS_OFF_MS ? "on" : "lost";
  }

  private onChannel(state: "connecting" | "ready" | "closed"): void {
    if (this.stopped || this.over) return;
    if (state === "ready") {
      this.hellos = 0;
      this.hello();
    } else {
      // Frames in flight when the socket dropped are gone, and a session cannot lose one.
      this.endSession();
      if (this.seen) this.silentFrom ??= this.timers.now();
    }
    this.tell();
  }

  private endSession(): void {
    this.epoch += 1;
    this.established = false;
    this.fresh = false;
    this.asked = [];
    this.session?.end();
  }

  /** Asks for a session: the first frame of a pairing, and of every reconnection. */
  private hello(): void {
    const { session, channel, place } = this;
    if (!session || !channel?.ready || !place) return;
    this.endSession();
    const now = this.timers.now();
    const mine = this.epoch;
    this.hellosFrom ??= now;
    this.silentFrom ??= now;
    const gap = HELLO_GAPS_MS[Math.min(this.hellos, HELLO_GAPS_MS.length - 1)]!;
    this.helloDue = now + (now - this.hellosFrom >= HELLO_SLOW_AFTER_MS ? HELLO_SLOW_MS : gap);
    this.hellos += 1;
    this.outbox = this.outbox
      .then(async () => {
        if (mine !== this.epoch) return;
        const who = { inst: place.phone.slice(0, 16), client: "remote", proto: this.proto };
        this.publish(await session.hello(who));
      })
      .catch(() => {});
  }

  private here(): void {
    this.ask((n) => ({ t: "here", n }));
  }

  private ask(make: (n: number) => PhoneMessage): void {
    const { session } = this;
    if (!session || !this.established || !this.channel?.ready) return;
    const now = this.timers.now();
    this.n += 1;
    const message = make(this.n);
    this.asked.push({ n: this.n, when: now, press: message.t === "do" });
    this.silentFrom ??= now;
    // A press is answered with where the show is, as a `here` is.
    this.hereAt = now;
    const mine = this.epoch;
    const m = this.nextMessage;
    this.nextMessage += 1;
    this.outbox = this.outbox
      .then(async () => {
        for (const part of toParts(m, message)) {
          if (mine !== this.epoch) return;
          this.publish(await session.seal(utf8(JSON.stringify(part))));
        }
      })
      .catch(() => {});
  }

  private publish(frame: unknown): void {
    this.channel?.publish({ v: 1, p: this.place?.phone, f: frame });
  }

  private async read(payload: unknown): Promise<void> {
    const { session } = this;
    const frame = readCarried(payload);
    if (!session || !frame || frame.p !== this.place?.phone || this.over) return;
    const heard = await session.receive(frame.f);
    if (!heard || this.stopped || this.over) return;
    if (heard.kind === "ready") {
      this.established = true;
      this.assembler = new Assembler();
      this.n = 0;
      this.here();
      return;
    }
    let message: ScreenMessage | null;
    try {
      const whole = this.assembler.push(JSON.parse(fromUtf8(heard.bytes)));
      if (whole === undefined) return;
      message = readScreenMessage(whole);
    } catch {
      return;
    }
    if (message) this.handle(message);
    this.tell();
  }

  private handle(message: ScreenMessage): void {
    if (message.t === "over") {
      this.finish(message.why);
      return;
    }
    this.hellos = 0;
    this.hellosFrom = null;
    if (message.t === "note") {
      this.note = message.text;
      return;
    }
    const pressed = this.asked.some((each) => each.press && each.n <= message.did);
    this.asked = this.asked.filter((each) => each.n > message.did);
    this.silentFrom = this.asked[0]?.when ?? null;
    if (message.t === "number") {
      this.digits = message.digits;
      return;
    }
    const before = this.seen?.at;
    this.seen = { at: message, when: this.timers.now() };
    this.fresh = true;
    this.showed ||= message.show === "on";
    if (pressed) this.lates = message.late ? this.lates + 1 : 0;
    this.buzz(before, message, pressed);
    if (this.place && !this.place.chosen) {
      this.place.chosen = true;
      this.keep();
    }
  }

  /** Felt without looking: what the big screen did, never what was asked of it. */
  private buzz(before: At | undefined, now: At, pressed: boolean): void {
    if (!before) return;
    const moved =
      before.index !== now.index || before.show !== now.show || before.blank !== now.blank;
    if (moved && (now.show === "on" || before.show === "on")) this.options.onBuzz("moved");
    else if (pressed) this.options.onBuzz("stayed");
  }

  private finish(why: OverWhy | "silent"): void {
    this.over = why === "closed" && !this.place?.chosen ? "unused" : why;
    try {
      this.options.storage?.removeItem(PHONE_KEY);
    } catch {
      // Nothing was kept, then.
    }
    this.timers.clear(this.tick);
    this.tick = null;
    this.channel?.close();
    this.channel = null;
    this.tell();
  }

  private look(): void {
    this.tick = this.timers.set(() => {
      this.tick = null;
      if (this.stopped || this.over) return;
      this.check();
      this.tell();
      if (!this.over) this.look();
    }, TICK_MS);
  }

  /** What is due by now, if the page is in front: out of sight it is left alone. */
  private check(): void {
    if (!this.options.visible()) return;
    const now = this.timers.now();
    const silent = this.silentFrom === null ? 0 : now - this.silentFrom;
    if (silent >= SILENCE_MS) {
      this.finish("silent");
      return;
    }
    // The relay hands every frame back to its sender: nothing at all, its own among them,
    // is a socket open in name only.
    if (this.channel?.ready && silent >= REDIAL_MS && now - this.frameAt >= REDIAL_MS) {
      this.frameAt = now;
      this.channel.close();
      this.channel.connect();
      return;
    }
    const oldest = this.asked[0];
    if (this.established) {
      if (oldest && now - oldest.when >= NEW_SESSION_MS) this.hello();
      else if (now - this.hereAt >= HERE_EVERY_MS) this.here();
    } else if (now >= this.helloDue) this.hello();
  }

  private state(): PhoneState {
    if (this.over) return { at: "over", why: this.over };
    const { seen } = this;
    if (seen) {
      const { show, index, count, blank, sinceMs, leftMs } = seen.at;
      return {
        at: "remote",
        show,
        index,
        count,
        blank,
        note: this.note,
        startedAt: seen.when - sinceMs,
        until: seen.when + leftMs,
        link: this.link,
        ready: this.ready,
        awake:
          this.showed &&
          (this.silentFrom === null || this.timers.now() - this.silentFrom < AWAKE_MS),
        late: this.lates === 0 ? null : this.lates === 1 ? "late" : "slow",
      };
    }
    if (this.hellosFrom !== null && this.timers.now() - this.hellosFrom >= NOBODY_MS) {
      return { at: "nobody", known: this.place?.chosen ?? false };
    }
    return this.digits === null ? { at: "connecting" } : { at: "number", digits: this.digits };
  }

  private tell(): void {
    if (this.stopped) return;
    const state = this.state();
    const said = JSON.stringify(state);
    if (said === this.said) return;
    this.said = said;
    this.options.onState(state);
  }

  private kept(): string | null {
    try {
      return this.options.storage?.getItem(PHONE_KEY) ?? null;
    } catch {
      return null;
    }
  }

  private keep(): void {
    try {
      this.options.storage?.setItem(PHONE_KEY, JSON.stringify(this.place));
    } catch {
      // A browser that keeps nothing: a reload asks for a new scan.
    }
  }
}
