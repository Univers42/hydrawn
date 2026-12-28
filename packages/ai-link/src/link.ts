/**
 * The two ends of the link: the page's, which serves tool calls on a board, and the
 * bridge's, which makes them for an AI. Each is a channel on the relay (`socket.ts`), a
 * session over it (`session.ts`) and messages in parts over that (`chunks.ts`).
 *
 * Sealing is asynchronous and a session's frames are numbered, so each end reads what
 * arrives strictly in order and seals what it sends strictly in order: one promise chain
 * each way.
 */
import { utf8, fromUtf8 } from "./bytes.ts";
import { Assembler, LinkChunkError, toParts } from "./chunks.ts";
import type { Pairing } from "./code.ts";
import {
  readBridgeMessage,
  readPageMessage,
  refusal,
  type BridgeMessage,
  type PageMessage,
  type StateReason,
  type ToolResult,
} from "./frames.ts";
import { BridgeSession, PageSession, type Envelope, type Who } from "./session.ts";
import { RelayChannel, type ChannelState, type OpenSocket, type Timers } from "./socket.ts";
import { LINK_PROTO } from "./tools.ts";

/** A sealed frame's message part, read; null for what is not one. */
function partOf(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(fromUtf8(bytes)) as unknown;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// The page
// ---------------------------------------------------------------------------

/**
 * What the page shows of its link: reaching the relay, on it with no AI yet, asking its
 * owner about one, or serving one.
 */
export type PageState =
  { status: "connecting" | "waiting" } | { status: "asking" | "connected"; client: string };

export interface PageLinkOptions {
  pairing: Pairing;
  open: OpenSocket;
  timers: Timers;
  /** Runs one tool on the board. May throw: the bridge is told the call failed. */
  run(tool: string, args: unknown): Promise<ToolResult>;
  onState(state: PageState): void;
}

export class PageLink {
  private readonly options: PageLinkOptions;
  private channel: RelayChannel | null = null;
  private session: PageSession;
  private assembler = new Assembler();
  /** The bridges this link's owner has said yes to, by the name each gave itself. */
  private readonly allowed = new Set<string>();
  /** Who the live session is with, and whether they may call. */
  private peer: Who | null = null;
  private serving = false;
  private shown: PageState | null = null;
  private nextMessage = 0;
  private inbox: Promise<void> = Promise.resolve();
  private outbox: Promise<void> = Promise.resolve();
  private calls: Promise<void> = Promise.resolve();

  constructor(options: PageLinkOptions) {
    this.options = options;
    this.session = new PageSession(options.pairing);
  }

  /** Turns the link on: the page goes onto the relay and answers a bridge that asks. */
  start(): void {
    if (this.channel) return;
    this.session = new PageSession(this.options.pairing);
    this.channel = new RelayChannel({
      pairing: this.options.pairing,
      open: this.options.open,
      timers: this.options.timers,
      onPayload: (payload) => this.queue(payload),
      onState: (state) => this.onChannel(state),
      onGone: () => {
        // Somebody left the channel. If it was the bridge, it will say so by not
        // answering; if it was not, its next frame puts this right.
        if (this.peer) this.show({ status: "waiting" });
      },
    });
    this.channel.connect();
  }

  /** Turns it off, and forgets who was allowed: the next link asks again. */
  stop(): void {
    const channel = this.channel;
    if (!channel) return;
    this.channel = null;
    this.send({ t: "bye" }, channel);
    void this.outbox.then(() => channel.close());
    this.allowed.clear();
    this.peer = null;
    this.serving = false;
    this.shown = null;
  }

  /** The owner's yes to the bridge now asking. */
  allow(): void {
    const peer = this.peer;
    if (!peer || this.serving || peer.proto !== LINK_PROTO) return;
    this.allowed.add(peer.inst);
    this.serving = true;
    this.send({ t: "state", allowed: true });
    this.show({ status: "connected", client: peer.client });
  }

  /** The owner's no. The bridge is told, and its session ended. */
  deny(): void {
    if (!this.peer) return;
    this.peer = null;
    this.serving = false;
    this.send({ t: "state", allowed: false, reason: "denied" });
    const session = this.session;
    void this.outbox.then(() => session.end());
    this.show({ status: "waiting" });
  }

  private show(state: PageState): void {
    const same =
      this.shown?.status === state.status &&
      ("client" in state ? state.client : "") ===
        (this.shown && "client" in this.shown ? this.shown.client : "");
    if (same) return;
    this.shown = state;
    this.options.onState(state);
  }

  private onChannel(state: ChannelState): void {
    if (!this.channel) return;
    if (state === "connecting") {
      // Frames in flight when the socket dropped are gone, and a session cannot lose one.
      this.session.end();
      this.peer = null;
      this.serving = false;
      this.show({ status: "connecting" });
    } else if (state === "ready") {
      this.show({ status: "waiting" });
    }
  }

  private queue(payload: unknown): void {
    const channel = this.channel;
    this.inbox = this.inbox
      .then(() => (channel && channel === this.channel ? this.read(payload, channel) : undefined))
      .catch(() => {});
  }

  private async read(payload: unknown, channel: RelayChannel): Promise<void> {
    const session = this.session;
    const heard = await session.receive(payload, this.options.timers.now());
    if (!heard || channel !== this.channel || session !== this.session) return;
    if (heard.kind === "hello") {
      channel.publish(heard.reply);
      return;
    }
    if (heard.adopted) this.adopt(session.peer);
    let message: unknown;
    try {
      message = this.assembler.push(partOf(heard.bytes));
    } catch (error) {
      if (error instanceof LinkChunkError) return;
      throw error;
    }
    if (message === undefined) return;
    const read = readBridgeMessage(message);
    if (read) this.handle(read);
  }

  /** A bridge has proved a new session: who is it, and may it call? */
  private adopt(peer: Who | null): void {
    this.assembler = new Assembler();
    this.peer = peer;
    this.serving = false;
    if (!peer) return;
    if (peer.proto !== LINK_PROTO) {
      this.send({ t: "state", allowed: false, reason: "update" });
      this.show({ status: "waiting" });
    } else if (this.allowed.has(peer.inst)) {
      this.serving = true;
      this.send({ t: "state", allowed: true });
      this.show({ status: "connected", client: peer.client });
    } else {
      this.send({ t: "state", allowed: false, reason: "ask" });
      this.show({ status: "asking", client: peer.client });
    }
  }

  private handle(message: BridgeMessage): void {
    const peer = this.peer;
    if (!peer) return;
    // A frame from the bridge after the relay said someone left: it was not the bridge.
    if (this.serving) this.show({ status: "connected", client: peer.client });
    if (message.t === "bye") {
      this.session.end();
      this.peer = null;
      this.serving = false;
      this.show({ status: "waiting" });
      return;
    }
    if (message.t !== "call") return;
    const { id, tool, args } = message;
    if (!this.serving) {
      this.send({ t: "result", id, result: refusal("this board's owner has not allowed it yet") });
      return;
    }
    const session = this.session;
    this.calls = this.calls.then(async () => {
      let result: ToolResult;
      try {
        result = await this.options.run(tool, args);
      } catch (error) {
        const why = error instanceof Error ? error.message : "it failed";
        result = refusal(`the board could not do that: ${why}`);
      }
      if (session === this.session && this.serving) this.send({ t: "result", id, result });
    });
  }

  private send(message: PageMessage, channel: RelayChannel | null = this.channel): void {
    const session = this.session;
    const m = this.nextMessage;
    this.nextMessage += 1;
    this.outbox = this.outbox
      .then(async () => {
        if (!channel) return;
        for (const part of toParts(m, message)) {
          const sealed = await session.seal(utf8(JSON.stringify(part)));
          if (!sealed) return;
          channel.publish(sealed);
        }
      })
      .catch(() => {});
  }
}

// ---------------------------------------------------------------------------
// The bridge
// ---------------------------------------------------------------------------

/** How long a call waits for a page to answer at all before saying nobody is there. */
export const CONNECT_MS = 8_000;
/** How long it waits for the board's owner to press Allow. */
export const ALLOW_MS = 45_000;
/** How long a call the page accepted may take. */
export const CALL_MS = 50_000;
/** How long the bridge keeps its socket with nothing to say. */
export const IDLE_MS = 5 * 60_000;
/** How often an unanswered question is asked again, while a call is waiting on it. */
const HELLO_AGAIN_MS = 3_000;
/** How many times it is asked with nothing waiting: at start, in case a page is there. */
const HELLOS_UNASKED = 2;

export const NOBODY =
  "No Hydrawn board is listening. In the browser, open the drawing, then the main menu → " +
  '"Connect your AI…", and turn the link on. Then try again.';
export const NOT_ALLOWED_YET =
  'The board is asking its owner. They need to press "Allow" in Hydrawn\'s "Connect your ' +
  'AI" dialog; then try again.';
export const DECLINED = "The board's owner declined this connection. Ask them before trying again.";
export const UPDATE =
  "This bridge is older than the Hydrawn page it reached. Download it again with the " +
  'command in the page\'s "Connect your AI" dialog, then restart this AI client.';
export const NO_ANSWER =
  "The board did not answer in time. Check that its tab is still open, then try again.";

export interface BridgeLinkOptions {
  pairing: Pairing;
  who: Who;
  open: OpenSocket;
  timers: Timers;
}

/** Where the bridge stands with the page. `null` until the page has said. */
type Standing = { allowed: true } | { allowed: false; reason: StateReason | undefined } | null;

export class BridgeLink {
  private readonly options: BridgeLinkOptions;
  private readonly session: BridgeSession;
  private readonly channel: RelayChannel;
  private assembler = new Assembler();
  private standing: Standing = null;
  private started = false;
  /** Calls in flight, by id: what to hand the answer to. */
  private readonly pending = new Map<string, (result: ToolResult) => void>();
  /** Calls waiting for the page to say they may be made. */
  private gates: (() => void)[] = [];
  private nextMessage = 0;
  private nextCall = 0;
  private hellos = 0;
  private helloTimer: unknown = null;
  private idleTimer: unknown = null;
  private inbox: Promise<void> = Promise.resolve();
  private outbox: Promise<void> = Promise.resolve();

  constructor(options: BridgeLinkOptions) {
    this.options = options;
    this.session = new BridgeSession(options.pairing);
    this.channel = new RelayChannel({
      pairing: options.pairing,
      open: options.open,
      timers: options.timers,
      onPayload: (payload) => {
        this.inbox = this.inbox.then(() => this.read(payload)).catch(() => {});
      },
      onState: (state) => this.onChannel(state),
    });
  }

  /** Goes onto the relay and asks for the page, in case it is there. */
  start(): void {
    if (this.started) return;
    this.started = true;
    this.hellos = 0;
    this.channel.connect();
    this.rest();
  }

  /** Says goodbye and leaves the relay. A later `call` comes back by itself. */
  stop(): void {
    if (!this.started) return;
    this.started = false;
    this.options.timers.clear(this.idleTimer);
    this.options.timers.clear(this.helloTimer);
    if (this.session.established) this.send({ t: "bye" });
    void this.outbox.then(() => {
      if (!this.started) this.channel.close();
    });
    this.forget();
  }

  /**
   * One tool call on the board. Always answers: a refusal that says what to do, when no
   * board is listening, its owner has not said yes, or it does not answer.
   */
  async call(tool: string, args: unknown): Promise<ToolResult> {
    this.start();
    this.options.timers.clear(this.idleTimer);
    const refused = await this.gate();
    if (refused) {
      // A no is for the asking it answered: the next call asks the owner afresh.
      if (refused === DECLINED) this.forget();
      this.rest();
      return refusal(refused);
    }
    const id = `c${this.nextCall}`;
    this.nextCall += 1;
    const result = await new Promise<ToolResult>((resolve) => {
      const timer = this.options.timers.set(() => {
        this.pending.delete(id);
        resolve(refusal(NO_ANSWER));
      }, CALL_MS);
      this.pending.set(id, (answer) => {
        this.options.timers.clear(timer);
        this.pending.delete(id);
        resolve(answer);
      });
      this.send({ t: "call", id, tool, args });
    });
    this.rest();
    return result;
  }

  /** Waits until the page says this bridge may call. Null when it may; else why not. */
  private gate(): Promise<string | null> {
    const verdict = (): string | null | undefined => {
      const standing = this.standing;
      if (!standing) return undefined;
      if (standing.allowed) return null;
      if (standing.reason === "ask") return undefined;
      return standing.reason === "update" ? UPDATE : DECLINED;
    };
    const now = verdict();
    if (now !== undefined) return Promise.resolve(now);
    // One question at a time: the page answers one a second, and a second one asked
    // before the first is answered makes that answer no good.
    if (!this.session.established && this.helloTimer === null) this.ask();
    return new Promise((resolve) => {
      const { timers } = this.options;
      let allowTimer: unknown = null;
      const done = (answer: string | null): void => {
        timers.clear(connectTimer);
        timers.clear(allowTimer);
        this.gates = this.gates.filter((gate) => gate !== check);
        resolve(answer);
      };
      const check = (): void => {
        const answer = verdict();
        if (answer !== undefined) done(answer);
      };
      const connectTimer = timers.set(() => {
        // Nobody answered at all. If the page did and is asking its owner, give them time.
        if (this.standing && !this.standing.allowed && this.standing.reason === "ask") {
          allowTimer = timers.set(() => done(NOT_ALLOWED_YET), ALLOW_MS - CONNECT_MS);
        } else {
          done(NOBODY);
        }
      }, CONNECT_MS);
      this.gates.push(check);
    });
  }

  private onChannel(state: ChannelState): void {
    if (state === "ready") {
      if (this.started) this.ask();
      return;
    }
    // The socket dropped, or was closed: frames in flight are gone, and a session cannot
    // lose one. Whatever comes next starts with a new question.
    this.forget();
  }

  /** Ends the session and fails what was waiting on it. */
  private forget(): void {
    this.session.end();
    this.standing = null;
    this.assembler = new Assembler();
    for (const answer of [...this.pending.values()]) answer(refusal(NO_ANSWER));
  }

  /** Asks the page for a session, and again while a call is waiting on the answer. */
  private ask(): void {
    this.options.timers.clear(this.helloTimer);
    this.helloTimer = null;
    if (!this.started || !this.channel.ready) return;
    this.hellos += 1;
    this.outbox = this.outbox
      .then(async () => {
        this.standing = null;
        const hello = await this.session.hello(this.options.who);
        this.channel.publish(hello);
      })
      .catch(() => {});
    this.helloTimer = this.options.timers.set(() => {
      this.helloTimer = null;
      if (this.session.established) return;
      if (this.gates.length > 0 || this.hellos <= HELLOS_UNASKED) this.ask();
    }, HELLO_AGAIN_MS);
  }

  private async read(payload: unknown): Promise<void> {
    const heard = await this.session.receive(payload);
    if (!heard) return;
    if (heard.kind === "ready") {
      // Answered: nothing left to ask again, and the next question may be asked at once.
      this.options.timers.clear(this.helloTimer);
      this.helloTimer = null;
      this.assembler = new Assembler();
      this.send({ t: "open" });
      return;
    }
    let message: unknown;
    try {
      message = this.assembler.push(partOf(heard.bytes));
    } catch (error) {
      if (error instanceof LinkChunkError) return;
      throw error;
    }
    if (message === undefined) return;
    const read = readPageMessage(message);
    if (!read) return;
    if (read.t === "state") {
      this.standing = read.allowed ? { allowed: true } : { allowed: false, reason: read.reason };
      if (!read.allowed && read.reason !== "ask") {
        const why = read.reason === "update" ? UPDATE : DECLINED;
        for (const answer of [...this.pending.values()]) answer(refusal(why));
      }
      for (const gate of [...this.gates]) gate();
    } else if (read.t === "result") {
      this.pending.get(read.id)?.(read.result);
    } else {
      // The page turned its link off.
      this.forget();
      for (const gate of [...this.gates]) gate();
    }
  }

  private send(message: BridgeMessage): void {
    const m = this.nextMessage;
    this.nextMessage += 1;
    this.outbox = this.outbox
      .then(async () => {
        for (const part of toParts(m, message)) {
          let sealed: Envelope;
          try {
            sealed = await this.session.seal(utf8(JSON.stringify(part)));
          } catch {
            return;
          }
          this.channel.publish(sealed);
        }
      })
      .catch(() => {});
  }

  /** Starts the clock on leaving the relay: an idle AI client costs it nothing. */
  private rest(): void {
    const { timers } = this.options;
    timers.clear(this.idleTimer);
    this.idleTimer = timers.set(() => {
      if (this.pending.size > 0 || this.gates.length > 0) {
        this.rest();
        return;
      }
      this.stop();
    }, IDLE_MS);
  }
}
