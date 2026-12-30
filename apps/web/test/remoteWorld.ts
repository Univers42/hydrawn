/**
 * A big screen, its phones and a relay, in one process: the real `Relay`
 * (`packages/relay`) under the sockets and the clock of the AI link's own tests
 * (`packages/ai-link/tests/wire.ts`), and nothing between the two ends but that.
 */
import { Clock, Wire, pass, settled, until } from "../../../packages/ai-link/tests/wire.ts";
import { RemoteHost, type HostState, type ShowView } from "../src/lib/remote/remoteHost.ts";
import { RemotePhone, type PhoneState } from "../src/lib/remote/remotePhone.ts";
import { readCode } from "../src/lib/remote/remoteCode.ts";
import type { RemoteAct } from "../src/lib/remote/remoteWire.ts";

export { settled, until };

const RELAY = "wss://relay.example/ws";

/** A tab's `sessionStorage`. */
export class Tab {
  readonly kept = new Map<string, string>();
  getItem(key: string): string | null {
    return this.kept.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.kept.set(key, value);
  }
  removeItem(key: string): void {
    this.kept.delete(key);
  }
}

export interface TestPhone {
  phone: RemotePhone;
  tab: Tab;
  /** What it shows now. */
  now(): PhoneState;
  /** Every buzz it gave, in order. */
  buzzes: ("moved" | "stayed")[];
  /** Out of sight, or in front again. */
  see(visible: boolean): void;
}

/** What a frame on the relay is, by its envelope: who sent it and the session's own kind. */
export interface Seen {
  from: "phone" | "screen";
  kind: string;
  phone: string;
}

export class World {
  readonly wire = new Wire();
  readonly clock = new Clock();
  /** Slides, and the show as the big screen has it. */
  notes = ["one", "two", "three"];
  show: ShowView = {
    show: "on",
    id: 1,
    index: 0,
    count: 3,
    blank: null,
    sinceMs: 0,
    note: "one",
  };
  readonly ran: RemoteAct[] = [];
  state: HostState = { code: null, phone: null };
  readonly host: RemoteHost;
  /** Frames the network loses: each is asked for once it reaches the relay. */
  lose: (seen: Seen) => boolean = () => false;
  /** Frames the network keeps back, until `release`. */
  hold: (seen: Seen) => boolean = () => false;
  private held: { id: string; text: string }[] = [];
  readonly seen: Seen[] = [];

  constructor() {
    const { relay } = this.wire;
    const receive = relay.receive.bind(relay);
    relay.receive = (id, text) => {
      const frame = JSON.parse(text) as {
        type: string;
        payload?: { k: Seen["from"]; p: string; f: { k: string } };
      };
      if (frame.type !== "PUBLISH" || !frame.payload) return receive(id, text);
      const { k: from, p: phone, f } = frame.payload;
      const seen: Seen = { from, phone, kind: f?.k };
      this.seen.push(seen);
      if (this.hold(seen)) {
        this.held.push({ id, text });
        return [];
      }
      return this.lose(seen) ? [] : receive(id, text);
    };
    this.host = new RemoteHost({
      origin: "https://hydrawn.example",
      relay: RELAY,
      open: this.wire.open,
      timers: this.clock,
      view: () => ({ ...this.show, sinceMs: this.clock.now() }),
      run: (act) => this.run(act),
      onState: (state) => (this.state = state),
    });
  }

  /** What the board does with a press, near enough: `DrawSurface.svelte` › `runPresent`. */
  private run(act: RemoteAct): void {
    this.ran.push(act);
    if (act === "exit") this.end();
    else this.go(this.show.index + (act === "next" ? 1 : -1));
  }

  go(index: number): void {
    const at = Math.min(Math.max(index, 0), this.notes.length - 1);
    this.show = { ...this.show, index: at, note: this.notes[at]! };
    this.host.changed();
  }

  end(): void {
    this.show = { ...this.show, show: "off", index: 0, count: 0, note: "", blank: null };
    this.host.changed();
  }

  present(): void {
    const { id } = this.show;
    this.show = {
      ...this.show,
      show: "on",
      id: id + 1,
      index: 0,
      count: this.notes.length,
      note: this.notes[0]!,
    };
    this.host.changed();
  }

  /** Lets every held frame go, in the order they came. */
  release(): void {
    const held = this.held;
    this.held = [];
    this.hold = () => false;
    for (const { id, text } of held) {
      const socket = this.wire.sockets.find((each) => each.id === id);
      if (socket) this.wire.fromClient(socket, text);
    }
  }

  async code(): Promise<string> {
    await this.host.newCode();
    await settled(this.wire);
    const { code } = this.state;
    if (code?.at !== "open") throw new Error(`no code: ${JSON.stringify(code)}`);
    return code.link;
  }

  /** A phone opens the link: a new tab, or one that was there before (a reload). */
  scan(link: string, tab = new Tab()): TestPhone {
    const screen = readCode(new URL(link).hash);
    if (!screen) throw new Error("the link holds no code");
    let state: PhoneState = { at: "connecting" };
    let visible = true;
    const buzzes: TestPhone["buzzes"] = [];
    const phone = new RemotePhone({
      relay: RELAY,
      screen,
      storage: tab,
      open: this.wire.open,
      timers: this.clock,
      visible: () => visible,
      onState: (next) => (state = next),
      onBuzz: (what) => buzzes.push(what),
    });
    void phone.start();
    const see = (next: boolean): void => {
      visible = next;
      if (next) phone.front();
    };
    return { phone, tab, buzzes, see, now: () => state };
  }

  /** Lets time go by, everything in flight landing on the way. */
  async pass(ms: number, step = 500): Promise<void> {
    await pass(this.wire, this.clock, ms, step);
  }

  /** The number `phone` shows, once it does. */
  async digits(phone: TestPhone): Promise<string> {
    await until("the phone's number", () => phone.now().at === "number");
    const now = phone.now();
    return now.at === "number" ? now.digits : "";
  }

  /** A phone that has been chosen and shows the slide. */
  async paired(): Promise<TestPhone> {
    const phone = this.scan(await this.code());
    this.host.choose(await this.digits(phone));
    await until("the remote", () => phone.now().at === "remote");
    await settled(this.wire);
    return phone;
  }

  /** The sockets still open, by whose they are is not known: a count. */
  get open(): number {
    return this.wire.live.length;
  }
}

/** The slide a phone shows, and whether its buttons may be pressed. */
export function shown(phone: TestPhone): {
  slide: string;
  note: string;
  ready: boolean;
  link: string;
} {
  const now = phone.now();
  if (now.at !== "remote") return { slide: now.at, note: "", ready: false, link: "" };
  return {
    slide: `${now.index + 1}/${now.count}`,
    note: now.note,
    ready: now.ready,
    link: now.link,
  };
}
