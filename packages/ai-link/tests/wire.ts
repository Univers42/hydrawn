/**
 * A relay and its sockets, in one process: the real state machine
 * (`packages/relay/src/relay.ts`) with fake sockets on it and a clock the test turns. So
 * what a test sees of delivery — every frame handed back to its sender, `gone` on a close,
 * the payload cap — is the relay's own, not a stub's idea of it.
 */
import { Relay, type Outbound } from "../../relay/src/relay.ts";
import type { SocketLike, Timers } from "../src/socket.ts";

export class FakeSocket implements SocketLike {
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  /** Every frame this socket's owner sent, as text. */
  readonly sent: string[] = [];
  closed = false;
  readonly id: string;
  private readonly wire: Wire;

  constructor(wire: Wire, id: string) {
    this.wire = wire;
    this.id = id;
  }

  send(data: string): void {
    if (this.closed) throw new Error("send on a closed socket");
    this.sent.push(data);
    this.wire.fromClient(this, data);
  }

  close(): void {
    this.wire.drop(this);
  }
}

export class Wire {
  readonly relay = new Relay();
  readonly sockets: FakeSocket[] = [];
  /** Every publish that reached the relay, parsed, in order. */
  readonly published: { from: string; frame: Record<string, unknown> }[] = [];
  private queue: (() => void)[] = [];
  private pumping = false;

  /** What an end is given to open its socket with. */
  readonly open = (_url: string): SocketLike => {
    const socket = new FakeSocket(this, this.relay.open().id);
    this.sockets.push(socket);
    this.later(() => socket.onopen?.());
    return socket;
  };

  get live(): FakeSocket[] {
    return this.sockets.filter((socket) => !socket.closed);
  }

  fromClient(socket: FakeSocket, data: string): void {
    this.later(() => {
      if (socket.closed) return;
      try {
        const frame = JSON.parse(data) as Record<string, unknown>;
        if (frame.type === "PUBLISH") this.published.push({ from: socket.id, frame });
      } catch {
        // Not JSON: the relay drops it too.
      }
      this.deliver(this.relay.receive(socket.id, data));
    });
  }

  /** Closes a socket as the network would: its owner is told, and so are its peers. */
  drop(socket: FakeSocket): void {
    if (socket.closed) return;
    socket.closed = true;
    const out = this.relay.close(socket.id);
    this.later(() => {
      socket.onclose?.();
      this.deliver(out);
    });
  }

  /** A stranger on the relay: authenticated, subscribed to everything. */
  stranger(): FakeSocket {
    const socket = this.open("wss://relay.example/ws") as FakeSocket;
    socket.send(JSON.stringify({ type: "AUTH", token: "x" }));
    socket.send(JSON.stringify({ type: "SUBSCRIBE", sub_id: "all", topic: "**" }));
    return socket;
  }

  private deliver(out: Outbound[]): void {
    for (const { to, frame } of out) {
      const socket = this.sockets.find((candidate) => candidate.id === to);
      if (socket && !socket.closed) socket.onmessage?.({ data: frame });
    }
  }

  private later(step: () => void): void {
    this.queue.push(step);
    if (this.pumping) return;
    this.pumping = true;
    queueMicrotask(() => {
      this.pumping = false;
      const steps = this.queue;
      this.queue = [];
      for (const run of steps) run();
    });
  }
}

/** A clock that moves only when the test moves it. */
export class Clock implements Timers {
  private at = 0;
  private next = 1;
  private readonly pending = new Map<number, { due: number; run: () => void }>();

  now(): number {
    return this.at;
  }

  set(run: () => void, ms: number): unknown {
    const handle = this.next;
    this.next += 1;
    this.pending.set(handle, { due: this.at + ms, run });
    return handle;
  }

  clear(handle: unknown): void {
    this.pending.delete(handle as number);
  }

  /** Moves the clock on, running what falls due in order — what those schedule included. */
  advance(ms: number): void {
    const end = this.at + ms;
    for (;;) {
      const due = [...this.pending.entries()]
        .filter(([, timer]) => timer.due <= end)
        .sort((a, b) => a[1].due - b[1].due)[0];
      if (!due) break;
      this.pending.delete(due[0]);
      this.at = Math.max(this.at, due[1].due);
      due[1].run();
    }
    this.at = end;
  }
}

/** Waits, on the real clock, for something sealing and delivery will make true. */
export async function until(what: string, condition: () => boolean, ms = 3_000): Promise<void> {
  const start = Date.now();
  while (!condition()) {
    if (Date.now() - start > ms) throw new Error(`still waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
}

/** Lets everything in flight land: several turns of the real clock with nothing new sent. */
export async function settled(wire: Wire): Promise<void> {
  let seen = -1;
  let quiet = 0;
  while (quiet < 6) {
    await new Promise((resolve) => setTimeout(resolve, 3));
    const count = wire.sockets.reduce((sum, socket) => sum + socket.sent.length, 0);
    quiet = count === seen ? quiet + 1 : 0;
    seen = count;
  }
}

/**
 * Moves the clock on in steps, letting what each step set off land before the next. One
 * jump would run a minute's pings back to back with no answer between them, which no
 * network does.
 */
export async function pass(wire: Wire, clock: Clock, ms: number, step = 5_000): Promise<void> {
  await settled(wire);
  for (let gone = 0; gone < ms; gone += step) {
    clock.advance(Math.min(step, ms - gone));
    await settled(wire);
  }
}
