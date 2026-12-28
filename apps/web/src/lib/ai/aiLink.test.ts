import { parseCode, type SocketLike, type ToolResult } from "@hydrawn/ai-link";
import { describe, expect, it } from "vitest";
import { AiLink, PAIRING_KEY, type AiLinkState } from "./aiLink.ts";

const RELAY = "wss://relay.example/ws";

class Store {
  readonly items = new Map<string, string>();
  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.items.set(key, value);
  }
  removeItem(key: string): void {
    this.items.delete(key);
  }
}

/** Sockets that open and then say nothing: enough to see when one is dialled and let go. */
function sockets() {
  const opened: { url: string; closed: boolean }[] = [];
  const open = (url: string): SocketLike => {
    const record = { url, closed: false };
    opened.push(record);
    return {
      send() {},
      close() {
        record.closed = true;
      },
      onopen: null,
      onmessage: null,
      onclose: null,
      onerror: null,
    };
  };
  return { opened, open };
}

const timers = { now: () => 0, set: () => 0, clear() {} };
const run = async (): Promise<ToolResult> => ({ ok: true, content: [] });

function link(storage: Store | null = new Store(), relay = RELAY) {
  const net = sockets();
  const states: AiLinkState[] = [];
  const made = new AiLink({
    relay,
    storage,
    run,
    onState: (state) => states.push(state),
    open: net.open,
    timers,
  });
  return { link: made, states, storage, ...net };
}

describe("the pairing", () => {
  it("is made once for this browser, and kept", () => {
    const store = new Store();
    const first = link(store).link.code;
    expect(parseCode(first).relay).toBe(RELAY);
    expect(store.getItem(PAIRING_KEY)).toBe(first);
    expect(link(store).link.code, "the next page finds it").toBe(first);
  });

  it("is made again when what was kept is no code, or is for another relay", () => {
    const store = new Store();
    store.setItem(PAIRING_KEY, "not a code");
    const fresh = link(store).link.code;
    expect(parseCode(fresh).relay).toBe(RELAY);

    const moved = link(store, "wss://other.example/ws").link.code;
    expect(moved).not.toBe(fresh);
    expect(parseCode(moved).relay).toBe("wss://other.example/ws");
  });

  it("works with nowhere to keep it", () => {
    const { link: made } = link(null);
    expect(parseCode(made.code).relay).toBe(RELAY);
  });

  it("works when the store refuses to be written", () => {
    const store = new Store();
    store.setItem = () => {
      throw new Error("QuotaExceededError");
    };
    expect(parseCode(link(store).link.code).relay).toBe(RELAY);
  });
});

describe("the link", () => {
  it("is off until it is turned on, and opens no socket before", () => {
    const { link: made, opened, states } = link();
    expect(made.state).toEqual({ status: "off" });
    expect(opened).toEqual([]);
    expect(states).toEqual([]);
  });

  it("dials the pairing's relay when turned on, and lets go when turned off", () => {
    const { link: made, opened, states } = link();
    made.turnOn();
    expect(opened).toEqual([{ url: RELAY, closed: false }]);
    expect(made.state).toEqual({ status: "connecting" });
    made.turnOn();
    expect(opened, "on is on: no second socket").toHaveLength(1);

    made.turnOff();
    expect(made.state).toEqual({ status: "off" });
    expect(states.map((state) => state.status)).toEqual(["connecting", "off"]);
  });

  it("takes a new code at once: the old one stops, and a link that was on comes back on it", () => {
    const { link: made, opened, storage } = link();
    const old = made.code;
    made.turnOn();
    const next = made.newCode();
    expect(next).not.toBe(old);
    expect(made.code).toBe(next);
    expect(storage?.getItem(PAIRING_KEY)).toBe(next);
    expect(opened, "dialled again, for the new channel").toHaveLength(2);
    expect(made.state.status).toBe("connecting");
  });

  it("stays off through a new code when it was off", () => {
    const { link: made, opened } = link();
    made.newCode();
    expect(opened).toEqual([]);
    expect(made.state).toEqual({ status: "off" });
  });
});
