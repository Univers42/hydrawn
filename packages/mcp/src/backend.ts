/**
 * Where the bridge's tool calls go: to a board through the link, or — when there can be
 * no link — to an answer that says why, in words the AI can pass on to its person.
 *
 * A bridge that cannot work still starts and still lists its tools. An MCP server that
 * exits at start-up shows in most clients as "failed" with nothing to read; one that
 * answers its first call with what to do gets the person to the fix.
 */
import {
  BridgeLink,
  LINK_PROTO,
  LinkCodeError,
  parseCode,
  refusal,
  toBase64Url,
  type OpenSocket,
  type Pairing,
  type Timers,
  type Who,
} from "@hydrawn/ai-link";
import type { Backend } from "./stdio.ts";

export interface Runtime {
  open: OpenSocket;
  timers: Timers;
  /** Whether this Node has a WebSocket of its own (22 and later). */
  hasSocket: boolean;
}

export const NO_CODE =
  "This bridge has no pairing code yet. In Hydrawn, open the main menu → " +
  '"Connect your AI…" and run the command it shows under "Pair this computer" in a ' +
  "terminal. Then ask again: there is nothing to restart.";

export const BAD_CODE =
  "The pairing code this bridge has is not a valid one. In Hydrawn, open the main menu → " +
  '"Connect your AI…" and run the command it shows under "Pair this computer" again.';

/**
 * [`BAD_CODE`] for a code given on the command line or in `HYDRAWN_LINK`: `pair` saves to
 * a file such a bridge never reads, so pairing again would change nothing.
 */
export const BAD_GIVEN_CODE =
  "The pairing code this bridge was started with is not a valid one. It was given in this " +
  "AI client's configuration — as an argument, or as HYDRAWN_LINK. Remove it there (the " +
  'bridge then uses the code "Pair this computer" saves) or replace it with a new one ' +
  'from Hydrawn\'s "Connect your AI…", and restart this AI client.';

/** Where a bridge's code comes from: the file `pair` writes, or its own configuration. */
export type CodeFrom = "saved" | "given";

export const OLD_NODE =
  "The Hydrawn bridge needs Node.js 22 or newer (this one has no WebSocket). Update " +
  "Node, then restart this AI client.";

export interface Made {
  backend: Backend;
  /** Null when there is nothing to connect with. */
  link: BridgeLink | null;
  who: Who;
  /** The client's own name for itself, once it has given one. */
  named(client: string): void;
}

/** A bridge whose pairing code can change under it: see [`pairedBackend`]. */
export interface Paired {
  backend: Backend;
  who: Who;
  /** The link in use now; null when there is nothing to connect with. */
  readonly link: BridgeLink | null;
  /** The client's own name for itself, once it has given one. */
  named(client: string): void;
  /** Looks for a board, with whatever code there is now. */
  start(): void;
  stop(): void;
}

/**
 * [`backendFor`], reading its code afresh at every call.
 *
 * The code is saved to a file by `pair` (`store.ts`), and an AI client starts its bridge
 * once and keeps it for as long as it runs. A bridge that read the file at start-up would
 * be deaf to both things a person does next: pairing for the first time after the client
 * was already open, and asking the board for a new code. So the file is read again before
 * each call — it is forty bytes — and when it says something else, the link made with
 * the old code is dropped and one made with the new.
 *
 * The client keeps the name it gave and the bridge its instance id across the change, so
 * the board's owner is asked "this AI again?" and not "a stranger?".
 */
export function pairedBackend(
  code: () => string | undefined,
  runtime: Runtime,
  from: CodeFrom = "saved",
): Paired {
  let read = code();
  let made = backendFor(read, runtime, from);
  let client: string | null = null;
  let started = false;
  const current = (): Made => {
    const now = code();
    if (now !== read) {
      made.link?.stop();
      const inst = made.who.inst;
      read = now;
      made = backendFor(read, runtime, from);
      made.who.inst = inst;
      if (client !== null) made.named(client);
      if (started) made.link?.start();
    }
    return made;
  };
  return {
    backend: { call: (tool, args) => current().backend.call(tool, args) },
    get who() {
      return made.who;
    },
    get link() {
      return made.link;
    },
    named(name) {
      client = name;
      made.named(name);
    },
    start() {
      started = true;
      current().link?.start();
    },
    stop() {
      started = false;
      made.link?.stop();
    },
  };
}

export function backendFor(
  code: string | undefined,
  runtime: Runtime,
  from: CodeFrom = "saved",
): Made {
  const who: Who = {
    // One per process: the page asks its owner once per bridge it has not seen.
    inst: toBase64Url(crypto.getRandomValues(new Uint8Array(12))),
    client: "An AI client",
    proto: LINK_PROTO,
  };
  const named = (client: string): void => {
    who.client = client;
  };
  const stuck = (why: string): Made => ({
    backend: { call: async () => refusal(why) },
    link: null,
    who,
    named,
  });

  if (!code?.trim()) return stuck(NO_CODE);
  let pairing: Pairing;
  try {
    pairing = parseCode(code);
  } catch (error) {
    if (error instanceof LinkCodeError) {
      return stuck(from === "given" ? BAD_GIVEN_CODE : BAD_CODE);
    }
    throw error;
  }
  if (!runtime.hasSocket) return stuck(OLD_NODE);

  const link = new BridgeLink({ pairing, who, open: runtime.open, timers: runtime.timers });
  return { backend: { call: (tool, args) => link.call(tool, args) }, link, who, named };
}
