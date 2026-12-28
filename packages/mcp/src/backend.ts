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
  "This bridge was started without a pairing code. In Hydrawn, open the main menu → " +
  '"Connect your AI…", copy the command it shows for this AI client, run it, and restart ' +
  "the client.";

export const BAD_CODE =
  "The pairing code this bridge was started with is not a valid one. In Hydrawn, open " +
  'the main menu → "Connect your AI…", copy the command again, run it, and restart this ' +
  "AI client.";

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

export function backendFor(code: string | undefined, runtime: Runtime): Made {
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
    if (error instanceof LinkCodeError) return stuck(BAD_CODE);
    throw error;
  }
  if (!runtime.hasSocket) return stuck(OLD_NODE);

  const link = new BridgeLink({ pairing, who, open: runtime.open, timers: runtime.timers });
  return { backend: { call: (tool, args) => link.call(tool, args) }, link, who, named };
}
