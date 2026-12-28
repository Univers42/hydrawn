/**
 * One end's socket on the relay: authenticated, subscribed to the pairing's own topic,
 * kept alive, and opened again when it drops.
 *
 * The frames are the part of engine/realtime's protocol the relay serves
 * (`packages/relay/src/relay.ts`): AUTH, SUBSCRIBE, PUBLISH, PING. The web client's own
 * builders (`apps/web/src/lib/realtime/realtimeProtocol.ts`) name a drawing's topic, so
 * these are written here, for a topic that is no drawing's.
 *
 * The socket and the clock are handed in: a browser tab and Node 22 each have a
 * `WebSocket`, and a test has neither.
 */
import { linkPattern, linkTopic, type Pairing } from "./code.ts";

/** As much of a `WebSocket` as this uses. */
export interface SocketLike {
  send(data: string): void;
  close(): void;
  onopen: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: (() => void) | null;
  onerror: (() => void) | null;
}

export type OpenSocket = (url: string) => SocketLike;

export interface Timers {
  /** Milliseconds, from a clock that only goes forward. */
  now(): number;
  set(run: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

/** The runtime's own clock and sockets. */
export const systemTimers: Timers = {
  now: () => Date.now(),
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export const systemSocket: OpenSocket = (url) => new WebSocket(url) as unknown as SocketLike;

export type ChannelState = "connecting" | "ready" | "closed";

/**
 * The ping, byte for byte what the relay answers without waking its object
 * (`setWebSocketAutoResponse`, `packages/relay/src/worker.ts`).
 */
export const PING = '{"type":"PING"}';

/** A relay accepts any token (`relay.ts`, "No-auth mode"); this one says who is asking. */
const AUTH = JSON.stringify({ type: "AUTH", token: "hydrawn-ai" });
const SUB_ID = "ai";
const EVENT_TYPE = "rpc";
/** How often the socket is pinged, and how long it may say nothing before it is given up. */
export const PING_MS = 30_000;
const FIRST_RETRY_MS = 500;
const MAX_RETRY_MS = 15_000;

export interface ChannelOptions {
  pairing: Pairing;
  open: OpenSocket;
  timers: Timers;
  /** A publish on the channel, this end's own included: the relay hands those back too. */
  onPayload(payload: unknown): void;
  onState(state: ChannelState): void;
  /** Another socket subscribed to the channel has closed (the relay's `gone`). */
  onGone?(): void;
}

export class RelayChannel {
  private readonly options: ChannelOptions;
  private socket: SocketLike | null = null;
  private state: ChannelState = "closed";
  private wanted = false;
  private heard = false;
  private retryMs = FIRST_RETRY_MS;
  private pingTimer: unknown = null;
  private retryTimer: unknown = null;

  constructor(options: ChannelOptions) {
    this.options = options;
  }

  get ready(): boolean {
    return this.state === "ready";
  }

  /** Opens the channel and keeps it open until `close`. */
  connect(): void {
    if (this.wanted) return;
    this.wanted = true;
    this.dial();
  }

  close(): void {
    this.wanted = false;
    this.drop();
    this.options.timers.clear(this.retryTimer);
    this.retryTimer = null;
    this.enter("closed");
  }

  /** False when there is no channel to publish on: the frame went nowhere. */
  publish(payload: unknown): boolean {
    if (this.state !== "ready" || !this.socket) return false;
    try {
      this.socket.send(
        JSON.stringify({
          type: "PUBLISH",
          topic: linkTopic(this.options.pairing),
          event_type: EVENT_TYPE,
          payload,
        }),
      );
      return true;
    } catch {
      return false;
    }
  }

  private enter(state: ChannelState): void {
    if (this.state === state) return;
    this.state = state;
    this.options.onState(state);
  }

  private dial(): void {
    this.enter("connecting");
    let socket: SocketLike;
    try {
      socket = this.options.open(this.options.pairing.relay);
    } catch {
      this.again();
      return;
    }
    this.socket = socket;
    this.heard = true;
    const mine = (): boolean => this.socket === socket;
    socket.onopen = () => {
      if (mine()) this.send(AUTH);
    };
    socket.onmessage = (event) => {
      if (mine()) this.read(event.data);
    };
    socket.onclose = socket.onerror = () => {
      if (!mine()) return;
      this.drop();
      this.again();
    };
    this.pingTimer = this.options.timers.set(() => this.ping(), PING_MS);
  }

  private send(frame: string): void {
    try {
      this.socket?.send(frame);
    } catch {
      // A socket that will not take a frame is one whose close is on its way.
    }
  }

  private read(data: unknown): void {
    this.heard = true;
    if (typeof data !== "string") return;
    let frame: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(data);
      if (!parsed || typeof parsed !== "object") return;
      frame = parsed as Record<string, unknown>;
    } catch {
      return;
    }
    switch (frame.type) {
      case "AUTH_OK":
        this.send(
          JSON.stringify({
            type: "SUBSCRIBE",
            sub_id: SUB_ID,
            topic: linkPattern(this.options.pairing),
          }),
        );
        return;
      case "SUBSCRIBED":
        if (frame.sub_id !== SUB_ID) return;
        this.retryMs = FIRST_RETRY_MS;
        this.enter("ready");
        return;
      case "EVENT": {
        const event = frame.event as { payload?: unknown } | null | undefined;
        if (event && typeof event === "object" && event.payload !== undefined) {
          this.options.onPayload(event.payload);
        }
        return;
      }
      case "gone":
        this.options.onGone?.();
        return;
      default:
    }
  }

  private ping(): void {
    if (!this.socket) return;
    if (!this.heard) {
      // Nothing since the last ping, its answer included: the socket is open in name only.
      this.drop();
      this.again();
      return;
    }
    this.heard = false;
    this.send(PING);
    this.pingTimer = this.options.timers.set(() => this.ping(), PING_MS);
  }

  /** Lets go of the socket there is, without a word to anyone. */
  private drop(): void {
    this.options.timers.clear(this.pingTimer);
    this.pingTimer = null;
    const socket = this.socket;
    this.socket = null;
    if (!socket) return;
    socket.onopen = socket.onmessage = socket.onclose = socket.onerror = null;
    try {
      socket.close();
    } catch {
      // Closed already.
    }
  }

  private again(): void {
    if (!this.wanted) return;
    this.enter("connecting");
    this.options.timers.clear(this.retryTimer);
    this.retryTimer = this.options.timers.set(() => {
      this.retryTimer = null;
      if (this.wanted && !this.socket) this.dial();
    }, this.retryMs);
    this.retryMs = Math.min(this.retryMs * 2, MAX_RETRY_MS);
  }
}
